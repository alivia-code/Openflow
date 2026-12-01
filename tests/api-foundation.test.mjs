import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { apiResponse, expectedRevision, readJson, validate } from "../src/shared/api.ts";
import { createProjectSchema, pageInputSchema, timezoneSchema } from "../src/shared/validation.ts";
import { createMongoConnection } from "../src/infrastructure/mongo/connection.ts";
import { creativeEdit, privateMediaDirectory, sample } from "../prototypes/openflow/model.ts";

test("validates project input, formats and pagination without mass assignment", () => {
  assert.deepEqual(validate(createProjectSchema, { title: "  Film ", brief: " Start here " }), { title: "Film", brief: "Start here" });
  for (const extra of [{ workspaceId: "private" }, { status: "approved" }, { settings: { durationSec: 30 } }, { settings: { voiceKey: "unverified" } }]) {
    assert.throws(() => validate(createProjectSchema, { title: "Film", brief: "Brief", ...extra }), { code: "VALIDATION_FAILED" });
  }
  assert.deepEqual(validate(pageInputSchema, {}), { limit: 20 });
  assert.throws(() => validate(pageInputSchema, { limit: "101" }), { code: "VALIDATION_FAILED" });
  assert.equal(timezoneSchema.safeParse("Asia/Kolkata").success, true);
  assert.equal(timezoneSchema.safeParse("+05:30").success, false);
});

test("returns contract response envelopes, request IDs and safe headers", async () => {
  const response = apiResponse({ sensitive: true });
  const created = response.created({ id: "one" }, "/api/v1/example/one");
  assert.equal(created.status, 201);
  assert.equal(created.headers.get("location"), "/api/v1/example/one");
  assert.equal(created.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await created.json(), { success: true, data: { id: "one" } });
  const pagination = { limit: 20, nextCursor: null, hasMore: false };
  assert.deepEqual(await response.page([], pagination).json(), { success: true, data: [], pagination });
  assert.equal(response.empty().status, 204);
  assert.equal(await response.empty().text(), "");
  const error = response.failure(new Error("mongodb://user:secret@example.org/private"));
  assert.equal(error.status, 500);
  const data = await error.json();
  assert.equal(data.error.code, "INTERNAL_ERROR");
  assert.equal(data.error.requestId, error.headers.get("x-request-id"));
  assert.equal(JSON.stringify(data).includes("secret"), false);
});

test("requires a durable resource reference for HTTP 202 and reports the documented enum error", async () => {
  const response = apiResponse();
  const job = { id: "job-1", status: "queued", statusUrl: "/api/v1/workspaces/studio/jobs/job-1" };
  const accepted = response.accepted(job);
  assert.equal(accepted.status, 202);
  assert.deepEqual(await accepted.json(), { success: true, data: job });
  for (const invalid of [undefined, {}, { ...job, id: 1 }, { ...job, status: "" }, { ...job, statusUrl: "https://example.org/job" }, { ...job, statusUrl: [job.statusUrl] }]) {
    assert.throws(() => response.accepted(invalid), { code: "INTERNAL_ERROR" });
  }
  assert.equal(response.success({}, { status: 202 }).status, 200);
  assert.throws(() => validate(createProjectSchema, { title: "Film", brief: "Brief", settings: { durationSec: 30 } }), {
    code: "VALIDATION_FAILED",
    details: { fields: [{ path: "settings.durationSec", code: "INVALID_ENUM", message: "Choose 60 or 90 seconds." }] },
  });
});

test("holds scheduled publication for reconfirmation after a creative edit", () => {
  const at = "2026-12-03T10:00:00Z";
  const ready = { ...sample, storyboardApproved: true, job: "ready", progress: 100, videoApproved: true };
  const scheduled = { ...ready, post: { status: "scheduled", at } };
  const edited = creativeEdit(scheduled, { voice: "male" });
  assert.deepEqual(edited.post, { status: "held", at });
  assert.deepEqual([edited.storyboardApproved, edited.videoApproved, edited.job, edited.progress], [false, false, "idle", 0]);
  assert.equal(scheduled.post.status, "scheduled");
  assert.deepEqual(creativeEdit(scheduled, { title: "Library rename" }), { ...scheduled, title: "Library rename" });
  for (const status of ["held", "published", "cancelled"]) {
    const post = { status, at };
    assert.deepEqual(creativeEdit({ ...ready, post }, { brief: "Updated script" }).post, post);
  }
});

test("preserves approvals and scheduled posts when scene values and order are unchanged", () => {
  const at = "2026-12-03T10:00:00Z";
  const approved = { ...sample, storyboardApproved: true, videoApproved: true, job: "ready", progress: 100, post: { status: "scheduled", at } };
  assert.deepEqual(creativeEdit(approved, { scenes: structuredClone(approved.scenes) }), approved);

  const revised = approved.scenes.map((scene, index) => index === 0 ? { ...scene, narration: "New opening." } : scene);
  for (const scenes of [revised, [...approved.scenes].reverse(), approved.scenes.slice(1)]) {
    const edited = creativeEdit(approved, { scenes });
    assert.deepEqual(edited.post, { status: "held", at });
    assert.deepEqual([edited.storyboardApproved, edited.videoApproved, edited.job, edited.progress], [false, false, "idle", 0]);
  }
});

test("keeps the unfinished prototype and its media outside served directories", () => {
  const root = new URL("../", import.meta.url);
  assert.equal(existsSync(new URL("src/app/prototype", root)), false);
  assert.equal(existsSync(new URL("public/openflow-prototype", root)), false);
  assert.match(privateMediaDirectory, /^runs\//);
});

test("requires an explicit migration target matching the configured database", () => {
  const cwd = new URL("../", import.meta.url);
  for (const args of [[], ["--database", "other"]]) {
    const result = spawnSync(process.execPath, ["scripts/migrate-foundation.ts", ...args], {
      cwd, encoding: "utf8", env: { ...process.env, MONGODB_DB: "openflow_foundation_test", MONGODB_URI: "" },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /exact, explicitly configured MONGODB_DB/);
  }
});

test("enforces JSON type, valid encoding, body limits, and revision headers", async () => {
  const req = (body, contentType = "application/json") => new Request("http://localhost", { method: "POST", body, headers: { "Content-Type": contentType } });
  assert.deepEqual(await readJson(req('{"title":"Film","brief":"Brief"}'), createProjectSchema), { title: "Film", brief: "Brief" });
  await assert.rejects(readJson(req("{}","text/plain"), createProjectSchema), { code: "UNSUPPORTED_MEDIA_TYPE" });
  await assert.rejects(readJson(req("{"), createProjectSchema), { code: "INVALID_REQUEST" });
  await assert.rejects(readJson(req(new Uint8Array([255])), createProjectSchema), { code: "INVALID_REQUEST" });
  await assert.rejects(readJson(req(" ".repeat(65_537)), createProjectSchema), { code: "PAYLOAD_TOO_LARGE" });
  assert.throws(() => expectedRevision(req("{}")), { code: "PRECONDITION_REQUIRED" });
  assert.throws(() => expectedRevision(new Request("http://localhost", { headers: { "If-Match": 'W/"3"' } })), { code: "INVALID_REQUEST" });
  assert.equal(expectedRevision(new Request("http://localhost", { headers: { "If-Match": '"3"' } })), 3);
});

test("sanitizes missing and malformed database configuration", async () => {
  for (const uri of [undefined, "mongodb://secret:secret@", "mongodb://example.invalid/", "mongodb://127.0.0.1/?tls=true&tlsAllowInvalidCertificates=true", "mongodb://127.0.0.1/?tls=true&tlsAllowInvalidHostnames=true", "mongodb://127.0.0.1/?tls=true&tlsInsecure=true"]) {
    const connection = createMongoConnection({ uri, timeoutMs: 250 });
    try {
      const error = await connection.check().catch(error => error);
      const response = apiResponse().failure(error);
      assert.equal(response.status, 503);
      assert.equal((await response.json()).error.code, "PROVIDER_UNAVAILABLE");
    } finally {
      await connection.close();
    }
  }
});
