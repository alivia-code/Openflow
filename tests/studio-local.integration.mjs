import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { ObjectId } from "mongodb";
import { getAuth } from "../src/modules/identity/auth.ts";
import { mongo } from "../src/infrastructure/mongo/connection.ts";
import { meta } from "../src/modules/identity/workspace.ts";
import { approvedScript } from "../src/narration/gemini.mjs";
import { verifyStoryboardNavigation } from "./studio-navigation.browser.mjs";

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
  const copied = await json(path + "/duplicate", 201, post({ title: "Independent copy" }));
  assert.notEqual(copied.id, project.id);
  assert.equal(copied.currentStoryboardVersionId, undefined);
  const copiedPath = root + "/projects/" + copied.id;
  const archived = await json(copiedPath + "/archive", 200, { ...post({}), revision: copied.revision });
  assert.equal(archived.status, "archived");
  const restored = await json(copiedPath + "/restore", 200, { ...post({}), revision: archived.revision });
  assert.equal(restored.status, "draft");
  const copiedDraft = await json(copiedPath + "/storyboard/draft", 200);
  const copiedSnapshot = await json(copiedPath + "/storyboard/versions", 201, post({ draftRevision: copiedDraft.revision }));
  assert.equal((await json(copiedPath + "/storyboard/versions", 200))[0].id, copiedSnapshot.id);
  assert.equal((await json(copiedPath + "/storyboard/versions/" + copiedSnapshot.id, 200)).contentHash, copiedSnapshot.contentHash);
  const restoredDraft = await json(copiedPath + "/storyboard/versions/" + copiedSnapshot.id + "/restore", 200,
    { ...post({}), revision: copiedDraft.revision });
  assert.equal(restoredDraft.revision, copiedDraft.revision + 1);
  assert.equal(restoredDraft.baseVersionId, copiedSnapshot.id);
  await json("/api/v1/workspaces/" + "1234567890abcdef12345678" + "/projects/" + project.id, 404);
  assert.equal((await call(`/studio/project/${project.id}/storyboard`)).status, 200);
  assert.equal((await call(`/studio/project/${project.id}/generate`)).status, 200);
  console.log("Local account verification, password recovery, session, onboarding, private project and storyboard checks passed.");

  if (process.argv.includes("--review-fixes")) {
    const generation = `/studio/project/${project.id}/generate`;
    const oldJob = new ObjectId();
    const now = new Date();
    await db.collection("jobs").insertOne({ _id: oldJob, resultId: oldJob, projectId: new ObjectId(project.id),
      workspaceId: new ObjectId(workspace.id), kind: "video", storyboardVersionId: new ObjectId(snapshot.id),
      contentEpoch: snapshot.contentEpoch, status: "succeeded", attempt: 1, revision: 2, queuedAt: now, updatedAt: now });
    let page = await (await call(generation)).text();
    assert.ok(page.includes(`/publish?version=${oldJob}`), "Review links directly to the completed version");
    assert.doesNotMatch(page, /<button[^>]*>Generate video<\/button>/);

    content.scenes[0].props.heading = "A new title reveal";
    const changed = await json(path + "/storyboard/draft", 200, { method: "PATCH", revision: draft.revision, body: { content } });
    const next = await json(path + "/storyboard/versions", 201, post({ draftRevision: changed.revision }));
    await json(path + `/storyboard/versions/${next.id}/approve`, 201, post({ expectedContentEpoch: next.contentEpoch, decision: "approved" }));
    page = await (await call(generation)).text();
    assert.match(page, /<button[^>]*>Generate video<\/button>/);
    assert.ok(!page.includes(`/publish?version=${oldJob}`), "A prior job must not be shown for the new approval");
    console.log("Generation shows the exact approved storyboard's job and allows a new approved version to generate.");
    if (process.env.OPENFLOW_TEST_CHROMIUM) {
      await verifyStoryboardNavigation(process.env.OPENFLOW_TEST_CHROMIUM, base, cookie, project.id, () => json(path + "/storyboard/draft", 200));
    }
  }

  if (useCache || process.argv.includes("--render")) {
    const payload = post({ storyboardVersionId: snapshot.id, expectedContentEpoch: snapshot.contentEpoch });
    const first = await json(path + "/generate", 202, payload);
    assert.equal((await json(path + "/generate", 202, payload)).id, first.id);
    assert.equal((await call(first.statusUrl, { authenticated: false })).status, 401);
    let job;
    let stage = "";
    for (let attempt = 0; attempt < 220; attempt++) {
      job = await json(first.statusUrl, 200);
      if (job.stage !== stage) { stage = job.stage; if (stage) console.log("Render stage:", stage); }
      if (!["queued", "running"].includes(job.status)) break;
      await delay(2500);
    }
    assert.equal(job.status, "succeeded", job.reasonCode ?? "Expected validated output");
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
