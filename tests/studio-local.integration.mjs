import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { ObjectId } from "mongodb";
import { getAuth } from "../src/modules/identity/auth.ts";
import { mongo } from "../src/infrastructure/mongo/connection.ts";
import { meta } from "../src/modules/identity/workspace.ts";
import { approvedScript } from "../src/narration/gemini.mjs";
import { verifyIdeaNavigation, verifyStoryboardNavigation } from "./studio-navigation.browser.mjs";

const base = process.env.BETTER_AUTH_URL;
assert.ok(/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base ?? ""));
assert.equal(process.env.MONGODB_DB, "openflow_local");
assert.match(process.env.MONGODB_URI ?? "", /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=openflow_local$/);
const email = `qa-${randomUUID().slice(0, 8)}@openflow.test`;
const password = randomBytes(22).toString("base64url");
let cookie = "";
const call = (path, options = {}) => {
  const { method = "GET", body, revision, key, authenticated = true, range, redirect } = options;
  const headers = new Headers({ Origin: base });
  if (authenticated && cookie) headers.set("Cookie", cookie);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (revision !== undefined) headers.set("If-Match", `"${revision}"`);
  if (key) headers.set("Idempotency-Key", key);
  if (range) headers.set("Range", range);
  return fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect, signal: AbortSignal.timeout(45000) });
};
async function json(path, status, options) {
  const result = await call(path, options);
  assert.equal(result.status, status, path);
  const payload = await result.json();
  return payload.data ?? payload;
}
async function mail(subject, recipient = email) {
  const path = "runs/local-mail";
  for (const name of (await readdir(path)).sort().reverse()) {
    const body = await readFile(`${path}/${name}`, "utf8");
    if (body.startsWith(`To: ${recipient}\nSubject: ${subject}\n`)) return new URL(body.trim().split("\n").at(-1));
  }
  assert.fail("Expected message in private local inbox.");
}
const post = (body, key = randomUUID()) => ({ method: "POST", body, key });

try {
  const auth = await getAuth();
  const db = await mongo.db();
  const { user } = await auth.api.createUser({ body: { email, name: "Local QA", password: randomBytes(32).toString("base64url") } });
  await db.collection("userAccess").insertOne({ userId: user.id, status: "approved", platformRole: "user", ...meta() });
  await auth.api.sendVerificationEmail({ body: { email, callbackURL: "/access" } });
  const verify = await mail("Verify your OpenFlow email");
  assert.equal((await call(verify.pathname + verify.search, { redirect: "manual" })).status, 302);
  await json("/api/auth/request-password-reset", 200, post({ email, redirectTo: base + "/access?mode=reset" }));
  const reset = await mail("Reset your OpenFlow password");
  const resetResponse = await call(reset.pathname + reset.search, { redirect: "manual" });
  assert.equal(resetResponse.status, 302);
  const token = new URL(resetResponse.headers.get("Location"), base).searchParams.get("token");
  assert.ok(token);
  await json("/api/auth/reset-password", 200, post({ token, newPassword: password }));
  const reusedReset = await call("/api/auth/reset-password", post({ token, newPassword: password }));
  assert.equal(reusedReset.status, 400);
  await json("/api/auth/sign-up/email", 404, post({ email, password, name: "Local QA" }));
  const selfSignup = { email: `signup-${randomUUID().slice(0, 8)}@openflow.test`, password, name: "New local creator" };
  if (process.env.OPENFLOW_LOCAL_SIGNUP === "1") {
    const foreign = await fetch(base + "/api/auth/local-signup", {
      method: "POST", headers: { Origin: "https://example.invalid", "Content-Type": "application/json" }, body: JSON.stringify(selfSignup),
    });
    assert.equal(foreign.status, 403);
    await json("/api/auth/local-signup", 422, post({ ...selfSignup, localSignup: false }));
    await json("/api/auth/local-signup", 201, post(selfSignup));
    await json("/api/auth/local-signup", 201, post({ ...selfSignup, password: randomBytes(22).toString("base64url") }));
    const beforeVerification = await call("/api/auth/sign-in/email", post(selfSignup));
    assert.equal(beforeVerification.status, 403);
    assert.equal((await beforeVerification.json()).code, "EMAIL_NOT_VERIFIED");
    assert.equal(beforeVerification.headers.getSetCookie().length, 0);
    const signupVerify = await mail("Verify your OpenFlow email", selfSignup.email);
    const verified = await call(signupVerify.pathname + signupVerify.search, { redirect: "manual" });
    assert.equal(verified.status, 302);
    assert.equal(new URL(verified.headers.get("Location"), base).searchParams.get("verified"), "1");
    const signedUp = await call("/api/auth/sign-in/email", post(selfSignup));
    assert.equal(signedUp.status, 200);
    cookie = signedUp.headers.getSetCookie().map(value => value.split(";", 1)[0]).join("; ");
    const localMe = await json("/api/v1/me", 200);
    assert.equal(localMe.email, selfSignup.email);
    assert.equal(localMe.workspaces.length, 1);
    const stored = await (await auth.$context).internalAdapter.findUserByEmail(selfSignup.email);
    assert.equal(stored.user.emailVerified, true);
    const onboarding = await call("/studio", { redirect: "manual" });
    assert.equal(onboarding.status, 307);
    assert.equal(onboarding.headers.get("Location"), "/studio/settings?onboarding=1");
    assert.match(await (await call("/studio/settings")).text(), /Set up your studio/);
    await json("/api/auth/sign-out", 200, post({}));
    cookie = "";
  } else {
    await json("/api/auth/local-signup", 404, post(selfSignup));
  }

  assert.equal((await call("/", { authenticated: false })).status, 200);
  const invalidVerification = await call("/api/auth/verify-email?token=invalid-test-token", { redirect: "manual" });
  assert.equal(invalidVerification.status, 302);
  const invalidDestination = new URL(invalidVerification.headers.get("Location"), base);
  assert.equal(invalidDestination.pathname, "/access");
  assert.equal(invalidDestination.searchParams.get("mode"), "verify");
  assert.equal(invalidDestination.searchParams.get("error"), "INVALID_TOKEN");
  const example = await call("/examples/editorial", { range: "bytes=0-127" });
  assert.equal(example.status, 206);
  assert.equal((await example.arrayBuffer()).byteLength, 128);
  assert.equal((await call("/examples/narrated", { authenticated: false, range: "bytes=0-127" })).status, 206);
  assert.equal((await call("/studio", { authenticated: false, redirect: "manual" })).status, 307);
  await json("/api/v1/workspaces", 401, { authenticated: false });
  const login = await call("/api/auth/sign-in/email", post({ email, password }));
  assert.equal(login.status, 200);
  cookie = login.headers.getSetCookie().map(value => value.split(";", 1)[0]).join("; ");
  assert.ok(cookie);
  const narrated = await call("/examples/narrated", { range: "bytes=0-127" });
  assert.equal(narrated.status, 206);
  assert.equal((await narrated.arrayBuffer()).byteLength, 128);
  const me = await json("/api/v1/me", 200);
  const [workspace] = me.workspaces;
  const root = `/api/v1/workspaces/${workspace.id}`;
  await json("/api/v1/me/preferences", 200, { method: "PATCH", revision: me.preferences.revision,
    body: { timezone: "Asia/Kolkata", uiPreferences: { onboarded: true } } });
  const settings = { ...workspace.defaults };
  await json(root, 200, { method: "PATCH", revision: workspace.revision, body: { name: "QA workspace", timezone: "Asia/Kolkata", defaults: settings } });
  assert.equal((await call("/studio")).status, 200);
  assert.equal((await call(root + "/voice-samples/female")).headers.get("Content-Type"), "audio/wav");
  const useCache = process.argv.includes("--render-cached");
  const needsCachedScript = useCache || process.argv.includes("--review-fixes");
  const original = post(needsCachedScript ? { title: "How interest compounds", brief: "Verify real motion and caption timing against the approved interest narration." }
    : { title: "How to make time for a daily walk", brief: "Three practical suggestions for a short daily walk." });
  const project = await json(root + "/projects", 201, original);
  const dashboard = await json(root + "/dashboard", 200);
  assert.equal(dashboard.counts.draft, 1);
  assert.equal(dashboard.recentProjects[0].id, project.id);
  assert.deepEqual(dashboard.activeJobs, []);
  const replay = await json(root + "/projects", 201, original);
  assert.equal(project.id, replay.id);
  await json(root + "/projects", 409, { ...original, body: { ...original.body, title: "Other title" } });
  const listing = await json(root + "/projects?q=How", 200);
  assert.equal(listing[0].id, project.id);
  const badLibraryLink = await call("/studio/videos?status=outdated", { redirect: "manual" });
  assert.equal(badLibraryLink.status, 307);
  assert.equal(badLibraryLink.headers.get("Location"), "/studio/videos");
  const path = root + "/projects/" + project.id;
  const narration = [
    "A short walk can fit into a busy day. Start by choosing a time you already know well. You might walk after breakfast, after lunch, or after you get home. Pick a time that feels easy to remember, and keep your shoes by the door.",
    "Next, choose a route that is easy to follow. Try walking around your block or taking a path through a nearby park. Look for a place where you feel comfortable. If the weather is poor, you can walk indoors instead.",
    "Keep the plan simple. A walk does not need to be long to count as time outdoors. If you miss a day, start again when you can. The goal is to make room for a small break that fits your life.",
  ];
  const headings = needsCachedScript ? ["How interest compounds", "Interest grows your balance", "Small gains add up"] : ["Pick a time", "Find an easy route", "Keep it simple"];
  const content = { schemaVersion: 1, title: project.title, locale: "en-IN", durationSec: 60, aspectRatio: "9:16", themeKey: "editorial",
    voice: { key: settings.voiceKey, settingsHash: "0".repeat(64) }, scenes: narration.map((script, index) => ({
      sceneId: "scene-" + (index + 1), narration: needsCachedScript ? approvedScript : script, estimatedDurationMs: 20000,
      component: index === 0 ? "TitleScene" : useCache && index === 1 ? "ChartScene" : "StatementScene", componentVersion: 1,
      props: { heading: headings[index], onScreenText: headings[index], values: useCache && index === 1 ? [100, 110, 121] : [] },
    })),
  };
  const draft = await json(path + "/storyboard/draft", 200, { method: "PATCH", revision: project.draftRevision, body: { content } });
  await json(path + "/storyboard/draft", 409, { method: "PATCH", revision: project.draftRevision, body: { content } });
  const snapshot = await json(path + "/storyboard/versions", 201, post({ draftRevision: draft.revision }));
  const approval = await json(path + `/storyboard/versions/${snapshot.id}/approve`, 201, post({ expectedContentEpoch: snapshot.contentEpoch, decision: "approved" }));
  assert.equal(approval.targetHash, snapshot.contentHash);
  assert.equal((await json(path + "/storyboard/versions", 201, post({ draftRevision: draft.revision }))).id, snapshot.id);
  assert.equal((await json(path + "/storyboard/versions", 200)).length, 1);
  await json(path + `/storyboard/versions/${snapshot.id}/approve/extra`, 404, post({ expectedContentEpoch: snapshot.contentEpoch, decision: "approved" }));
  const copied = await json(path + "/duplicate", 201, post({ title: "Independent copy" }));
  assert.notEqual(copied.id, project.id);
  assert.equal(copied.currentStoryboardVersionId, undefined);
  const copiedPath = root + "/projects/" + copied.id;
  const workspaceId = new ObjectId(workspace.id);
  const copiedId = new ObjectId(copied.id);
  const posts = db.collection("publishRecords");
  const scheduledAt = new Date(Date.now() + 600_000);
  const scheduled = await posts.insertOne({ workspaceId, projectId: copiedId, scheduledAt, status: "scheduled", revision: 1 });
  const archived = await json(copiedPath + "/archive", 200, { ...post({}), revision: copied.revision });
  assert.equal(archived.status, "archived");
  const restored = await json(copiedPath + "/restore", 200, { ...post({}), revision: archived.revision });
  assert.equal(restored.status, "draft");
  const archivedPost = await posts.findOne({ _id: scheduled.insertedId });
  assert.equal(archivedPost.status, "held");
  assert.equal(archivedPost.revision, 2);
  assert.deepEqual(archivedPost.scheduledAt, scheduledAt);
  const affectedPost = await posts.insertOne({ workspaceId, projectId: copiedId, scheduledAt, status: "ready", revision: 1 });
  const renamed = await json(copiedPath, 200, { method: "PATCH", revision: restored.revision, body: { title: "Renamed independent copy" } });
  assert.equal((await posts.findOne({ _id: affectedPost.insertedId })).status, "ready");
  await json(copiedPath, 200, { method: "PATCH", revision: renamed.revision, body: { brief: "A material change to the copied project." } });
  assert.equal((await posts.findOne({ _id: affectedPost.insertedId })).status, "held");
  const copiedDraft = await json(copiedPath + "/storyboard/draft", 200);
  const copiedSnapshot = await json(copiedPath + "/storyboard/versions", 201, post({ draftRevision: copiedDraft.revision }));
  assert.equal((await json(copiedPath + "/storyboard/versions", 200))[0].id, copiedSnapshot.id);
  assert.equal((await json(copiedPath + "/storyboard/versions/" + copiedSnapshot.id, 200)).contentHash, copiedSnapshot.contentHash);
  const restoredDraft = await json(copiedPath + "/storyboard/versions/" + copiedSnapshot.id + "/restore", 200,
    { ...post({}), revision: copiedDraft.revision });
  assert.equal(restoredDraft.revision, copiedDraft.revision + 1);
  assert.equal(restoredDraft.baseVersionId, copiedSnapshot.id);
  const currentCopied = await json(copiedPath, 200);
  const deleteRequest = { method: "DELETE", body: { confirmation: true }, revision: currentCopied.revision, key: randomUUID() };
  await json(copiedPath, 401, { ...deleteRequest, authenticated: false });
  await json(root + "/projects/" + new ObjectId(), 404, deleteRequest);
  await json(copiedPath, 422, { ...deleteRequest, body: {} });
  assert.equal((await json(copiedPath, 403, deleteRequest)).error.code, "FEATURE_NOT_AVAILABLE");
  const fixture = { workspaceId, projectId: copiedId, actorId: user.id, attempt: 0, revision: 1,
    cancelRequested: false, queuedAt: new Date(), updatedAt: new Date() };
  const jobs = db.collection("jobs");
  const held = new ObjectId();
  await jobs.insertOne({ ...fixture, _id: held, kind: "video", status: "held", reasonCode: "PROVIDER_CHARGE_UNCERTAIN" });
  assert.equal((await json(copiedPath, 403, deleteRequest)).error.code, "FEATURE_NOT_AVAILABLE");
  assert.deepEqual(await json(copiedPath, 200), currentCopied);
  assert.equal(await db.collection("deletionJournal").countDocuments({ workspaceId, targetId: copiedId }), 0);
  assert.equal(await db.collection("requestBindings").countDocuments({ scopeKey: `${workspaceId}/${copiedId}`, operation: "project.delete" }), 0);
  assert.equal(await jobs.countDocuments({ workspaceId, projectId: copiedId }), 1);
  const preserved = await jobs.findOne({ _id: held });
  assert.equal(preserved.status, "held");
  assert.equal(preserved.reasonCode, "PROVIDER_CHARGE_UNCERTAIN");
  const hiddenPost = await posts.insertOne({ workspaceId, projectId: copiedId, scheduledAt, status: "scheduled", revision: 1,
    metadata: { caption: "Private fixture caption" } });
  try {
    await db.collection("projects").updateOne({ _id: copiedId }, { $set: { deletedAt: new Date() } });
    await json(root + "/jobs/" + held, 404);
    const current = await json(root + "/dashboard", 200);
    assert.ok(!current.activeJobs.some(job => job.id === held.toHexString()));
    assert.equal(current.counts.scheduled, 0);
    assert.deepEqual(current.upcomingPosts, []);
    const calendar = await call("/studio/calendar");
    assert.equal(calendar.status, 200);
    assert.doesNotMatch(await calendar.text(), /Private fixture caption/);
  } finally {
    await db.collection("projects").updateOne({ _id: copiedId }, { $unset: { deletedAt: "" } });
    await posts.deleteOne({ _id: hiddenPost.insertedId });
  }
  await json("/api/v1/workspaces/" + "1234567890abcdef12345678" + "/projects/" + project.id, 404);
  assert.equal((await call(`/studio/project/${project.id}/storyboard`)).status, 200);
  assert.equal((await call(`/studio/project/${project.id}/generate`)).status, 200);
  console.log("Local account verification, password recovery, session, onboarding, private project and storyboard checks passed.");

  if (process.argv.includes("--review-fixes")) {
    const uncached = structuredClone(content);
    uncached.scenes[0].narration = narration[0];
    const uncachedDraft = await json(copiedPath + "/storyboard/draft", 200,
      { method: "PATCH", revision: restoredDraft.revision, body: { content: uncached } });
    const uncachedVersion = await json(copiedPath + "/storyboard/versions", 201, post({ draftRevision: uncachedDraft.revision }));
    await json(copiedPath + `/storyboard/versions/${uncachedVersion.id}/approve`, 201,
      post({ expectedContentEpoch: uncachedVersion.contentEpoch, decision: "approved" }));
    const gated = await json(copiedPath + "/generate", 403,
      post({ storyboardVersionId: uncachedVersion.id, expectedContentEpoch: uncachedVersion.contentEpoch }));
    assert.equal(gated.error.code, "FEATURE_NOT_AVAILABLE");
    assert.equal(await jobs.countDocuments({ workspaceId, projectId: copiedId }), 1, "No new job for noncached narration");
    assert.equal(await db.collection("usageCounters").countDocuments({}), 0);

    const legacyDelete = new ObjectId();
    await jobs.insertOne({ ...fixture, _id: legacyDelete, kind: "project_delete", status: "queued" });
    const deleteStatus = root + "/jobs/" + legacyDelete;
    const deleteJob = await json(deleteStatus, 200);
    assert.equal(deleteJob.kind, "delete");
    assert.deepEqual(deleteJob.allowedActions, []);
    await json(deleteStatus + "/cancel", 404, { ...post({}), revision: 1 });
    const membership = { workspaceId, userId: user.id };
    await db.collection("memberships").updateOne(membership, { $set: { role: "editor" } });
    try {
      assert.equal((await json(copiedPath, 403, deleteRequest)).error.code, "FORBIDDEN");
      await json(deleteStatus, 403);
      await json(deleteStatus + "/cancel", 404, { ...post({}), revision: 1 });
    } finally {
      await db.collection("memberships").updateOne(membership, { $set: { role: "owner" } });
    }
    assert.equal((await jobs.findOne({ _id: legacyDelete })).status, "queued");
    assert.ok(!(await json(root + "/dashboard", 200)).activeJobs.some(job => job.id === legacyDelete.toHexString()));
    const generate = { storyboardVersionId: snapshot.id, expectedContentEpoch: snapshot.contentEpoch };
    const simultaneous = await Promise.all([call(path + "/generate", post(generate)), call(path + "/generate", post(generate))]);
    assert.deepEqual(simultaneous.map(response => response.status).sort(), [202, 409]);
    const first = (await simultaneous.find(response => response.status === 202).json()).data;
    assert.equal(first.status, "queued", "A queued deletion must not block cache-only generation admission");
    assert.equal(await jobs.countDocuments({ workspaceId, projectId: new ObjectId(project.id), kind: "video" }), 1);
    await db.collection("memberships").updateOne(membership, { $set: { role: "editor" } });
    try {
      assert.deepEqual((await json(first.statusUrl, 200)).allowedActions, ["cancel"]);
      await jobs.updateOne({ _id: new ObjectId(first.id) }, { $set: { actorId: "different-editor" } });
      assert.deepEqual((await json(first.statusUrl, 200)).allowedActions, []);
      await json(first.statusUrl + "/cancel", 403, { ...post({}), revision: first.revision });
    } finally {
      await db.collection("memberships").updateOne(membership, { $set: { role: "owner" } });
    }
    const cancelRequest = { ...post({}), revision: first.revision };
    const cancelled = await json(first.statusUrl + "/cancel", 200, cancelRequest);
    assert.equal(cancelled.status, "cancelled");
    assert.deepEqual(await json(first.statusUrl + "/cancel", 200, cancelRequest), cancelled);
    assert.equal((await json(first.statusUrl + "/cancel", 409, { ...cancelRequest, revision: cancelled.revision })).error.code, "IDEMPOTENCY_KEY_REUSED");

    const uncertain = await json(path + "/generate", 202, post({ storyboardVersionId: snapshot.id, expectedContentEpoch: snapshot.contentEpoch }));
    const uncertainPermit = await db.collection("usageCounters").insertOne({ jobId: new ObjectId(uncertain.id),
      actual: 1, reserved: 1, limit: 1, periodKey: "one-free-local-qa-video" });
    const cancelledUncertain = await json(uncertain.statusUrl + "/cancel", 200, { ...post({}), revision: uncertain.revision });
    assert.equal(cancelledUncertain.status, "held");
    assert.equal(cancelledUncertain.reasonCode, "PROVIDER_CHARGE_UNCERTAIN");
    assert.deepEqual(cancelledUncertain.allowedActions, []);
    assert.equal((await db.collection("usageCounters").findOne({ _id: uncertainPermit.insertedId })).actual, 1);
    const heldProject = await json(path, 200);
    await json(path + "/archive", 409, { ...post({}), revision: heldProject.revision });
    // Remove synthetic evidence before the independent archive workflow.
    await db.collection("usageCounters").deleteOne({ _id: uncertainPermit.insertedId });
    await jobs.deleteOne({ _id: new ObjectId(uncertain.id) });

    const retryable = await json(path + "/generate", 202, post({ storyboardVersionId: snapshot.id, expectedContentEpoch: snapshot.contentEpoch }));
    assert.equal(retryable.completedScenes, 0);
    assert.equal(retryable.totalScenes, 3);
    const retryId = new ObjectId(retryable.id);
    // Settle an isolated cached job as failed without involving a provider or render process.
    await jobs.updateOne({ _id: retryId }, { $set: { status: "failed", narrationMode: "cache", retryable: true, attempt: 1 }, $inc: { revision: 1 } });
    await db.collection("projects").updateOne({ _id: new ObjectId(project.id), activeGenerationJobId: retryId },
      { $set: { status: "storyboard_ready" }, $unset: { activeGenerationJobId: "" }, $inc: { revision: 1 } });
    const failed = await json(retryable.statusUrl, 200);
    assert.deepEqual(failed.allowedActions, ["retry"]);
    const retryRequest = { ...post({}), revision: failed.revision };
    const armed = await db.collection("usageCounters").insertOne({ jobId: retryId, actual: 1, reserved: 1, limit: 1, periodKey: "one-free-local-qa-video" });
    await json(retryable.statusUrl + "/retry", 409, retryRequest);
    assert.equal((await db.collection("usageCounters").findOne({ _id: armed.insertedId })).actual, 1);
    await db.collection("usageCounters").deleteOne({ _id: armed.insertedId });
    const deletion = await db.collection("deletionJournal").insertOne({ workspaceId, targetType: "project", targetId: new ObjectId(project.id), state: "pending_purge" });
    await json(retryable.statusUrl + "/retry", 409, retryRequest);
    await json(path + "/generate", 409, post({ storyboardVersionId: snapshot.id, expectedContentEpoch: snapshot.contentEpoch }));
    await db.collection("deletionJournal").deleteOne({ _id: deletion.insertedId });
    const retried = await json(retryable.statusUrl + "/retry", 202, retryRequest);
    assert.equal(retried.id, retryable.id);
    assert.equal(retried.status, "claimable");
    assert.deepEqual(await json(retryable.statusUrl + "/retry", 202, retryRequest), retried);
    await json(retryable.statusUrl + "/cancel", 200, { ...post({}), revision: retried.revision });

    const inProgress = await json(path + "/generate", 202, post({ storyboardVersionId: snapshot.id, expectedContentEpoch: snapshot.contentEpoch }));
    const runningId = new ObjectId(inProgress.id);
    await jobs.updateOne({ _id: runningId }, { $set: { status: "running", attempt: 1, stage: "alignment", completedScenes: 1 } });
    const stopRequest = { ...post({}), revision: inProgress.revision };
    const stopping = await json(inProgress.statusUrl + "/cancel", 202, stopRequest);
    assert.equal(stopping.cancelRequested, true);
    assert.deepEqual(stopping.allowedActions, []);
    assert.equal(stopping.completedScenes, 1);
    assert.deepEqual(await json(inProgress.statusUrl + "/cancel", 202, stopRequest), stopping);
    await jobs.updateOne({ _id: runningId }, { $set: { status: "cancelled" } });
    await db.collection("projects").updateOne({ _id: new ObjectId(project.id), activeGenerationJobId: runningId },
      { $set: { status: "storyboard_ready" }, $unset: { activeGenerationJobId: "" } });

    const generation = `/studio/project/${project.id}/generate`;
    const oldJob = new ObjectId();
    const now = new Date();
    await db.collection("jobs").insertOne({ _id: oldJob, resultId: oldJob, projectId: new ObjectId(project.id),
      workspaceId: new ObjectId(workspace.id), kind: "video", storyboardVersionId: new ObjectId(snapshot.id),
      contentEpoch: snapshot.contentEpoch, status: "succeeded", attempt: 1, revision: 2, queuedAt: now, updatedAt: now });
    await db.collection("videoVersions").insertMany([
      { _id: oldJob, projectId: new ObjectId(project.id), workspaceId, kind: "video", createdAt: now },
      { workspaceId: new ObjectId(), projectId: new ObjectId(), kind: "video", createdAt: now },
    ]);
    assert.equal((await json(root + "/dashboard", 200)).usage.rendersUsed, 1);
    let page = await (await call(generation)).text();
    assert.ok(page.includes(`/publish?version=${oldJob}`), "Review links directly to the completed version");
    assert.doesNotMatch(page, /<button[^>]*>Generate video<\/button>/);

    content.scenes[0].props.heading = "A new title reveal";
    const queuedPost = await posts.insertOne({ workspaceId, projectId: new ObjectId(project.id), scheduledAt, status: "ready", revision: 1 });
    const changed = await json(path + "/storyboard/draft", 200, { method: "PATCH", revision: draft.revision, body: { content } });
    const heldPost = await posts.findOne({ _id: queuedPost.insertedId });
    assert.equal(heldPost.status, "held");
    assert.deepEqual(heldPost.scheduledAt, scheduledAt);
    const next = await json(path + "/storyboard/versions", 201, post({ draftRevision: changed.revision }));
    await json(path + `/storyboard/versions/${next.id}/approve`, 201, post({ expectedContentEpoch: next.contentEpoch, decision: "approved" }));
    page = await (await call(generation)).text();
    assert.match(page, /<button[^>]*>Generate video<\/button>/);
    assert.ok(!page.includes(`/publish?version=${oldJob}`), "A prior job must not be shown for the new approval");
    console.log("Generation shows the exact approved storyboard's job and allows a new approved version to generate.");
    if (process.env.OPENFLOW_TEST_CHROMIUM) {
      await verifyStoryboardNavigation(process.env.OPENFLOW_TEST_CHROMIUM, base, cookie, project.id, () => json(path + "/storyboard/draft", 200));
      await verifyIdeaNavigation(process.env.OPENFLOW_TEST_CHROMIUM, base, cookie, project.id, () => json(path, 200));
    }
  }

  if (useCache || process.argv.includes("--render")) {
    const payload = post({ storyboardVersionId: snapshot.id, expectedContentEpoch: snapshot.contentEpoch });
    const first = await json(path + "/generate", 202, payload);
    assert.equal((await json(path + "/generate", 202, payload)).id, first.id);
    assert.equal((await call(first.statusUrl, { authenticated: false })).status, 401);
    let job;
    let stage = "";
    let expired = false;
    for (let attempt = 0; attempt < 220; attempt++) {
      job = await json(first.statusUrl, 200);
      if (job.stage !== stage) { stage = job.stage; if (stage) console.log("Render stage:", stage); }
      if (useCache && process.argv.includes("--expire-render-lease") && !expired && stage === "rendering") {
        const result = await jobs.updateOne({ _id: new ObjectId(first.id), status: "running", attempt: 1, "checkpoint.attempt": 1 },
          { $set: { leaseExpiresAt: new Date(0) } });
        expired = result.matchedCount === 1;
      }
      if (!["queued", "claimable", "recovering", "running"].includes(job.status)) break;
      await delay(2500);
    }
    assert.equal(job.status, "succeeded", job.reasonCode ?? "Expected validated output");
    assert.equal(job.progressPct, 100);
    if (useCache && process.argv.includes("--expire-render-lease")) {
      const recovered = await jobs.findOne({ _id: new ObjectId(first.id) });
      assert.equal(expired, true);
      assert.equal(recovered.attempt, 2);
      assert.equal(recovered.recoveries, 1);
      assert.equal(recovered.checkpoint.attempt, 1, "Recovery reused the original verified checkpoint");
      console.log("Expired render lease recovered under a new attempt using its verified checkpoint.");
    }
    const videoPath = path + "/videos/" + job.result.videoVersionId;
    const video = await json(videoPath, 200);
    assert.ok(Math.abs(video.durationMs - 60000) < 100);
    const report = await json(videoPath + "/quality", 200);
    const response = await call(videoPath + "/media", { range: "bytes=0-127" });
    assert.equal(response.status, 206);
    assert.equal((await response.arrayBuffer()).byteLength, 128);
    assert.equal((await call(videoPath + "/media", { authenticated: false })).status, 401);
    await json(videoPath + "/approve", 409, post({ expectedContentEpoch: video.contentEpoch, expectedVideoHash: video.sha256,
      expectedQaRevision: report.qaRevision, qualityReportId: report.id, qualityReportHash: report.hash, acknowledgedWarningIds: [], decision: "approved" }));
    assert.equal((await call(`/studio/project/${project.id}/publish`)).status, 200);
    console.log("Full video render, technical quality checks, protected range playback and the final approval gate passed.");
  }
  await json("/api/auth/sign-out", 200, post({}));
  await json("/api/v1/me", 401);
} finally {
  await mongo.close();
}
