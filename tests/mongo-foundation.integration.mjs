import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { join, relative, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { MongoClient, ObjectId } from "mongodb";
import { createMongoConnection } from "../src/infrastructure/mongo/connection.ts";
import { applyFoundationSchema } from "../src/infrastructure/mongo/collections.ts";
import { projectRepository } from "../src/modules/projects/repository.ts";
import { localEntitlement, maxRecoveries } from "../src/modules/rendering/jobs.ts";
import { subprocessEnv } from "../src/infrastructure/subprocess-env.mjs";

test("isolated MongoDB replica set foundation", { timeout: 90_000 }, async t => {
  const binary = process.env.OPENFLOW_TEST_MONGOD;
  assert.ok(binary, "Set OPENFLOW_TEST_MONGOD to a MongoDB Community mongod executable.");
  const root = await realpath(new URL("../", import.meta.url));
  const cache = join(root, ".cache");
  await mkdir(cache, { recursive: true });
  const dir = await mkdtemp(join(cache, "mongo-foundation-"));
  let child;
  let connection;
  let boot;
  try {
    const socket = createServer();
    socket.listen(0, "127.0.0.1");
    await once(socket, "listening");
    const { port } = socket.address();
    await new Promise((resolve, reject) => socket.close(error => error ? reject(error) : resolve()));
    const address = "127.0.0.1:" + port;
    const uri = "mongodb://" + address + "/?replicaSet=openflow_test";
    connection = createMongoConnection({ uri, database: "openflow_foundation_test", timeoutMs: 750 });
    await t.test("reports refused connection and allows a later retry", async () => {
      await assert.rejects(connection.check(), { code: "PROVIDER_UNAVAILABLE" });
    });

    child = spawn(binary, ["--dbpath", dir, "--replSet", "openflow_test", "--bind_ip", "127.0.0.1",
      "--port", String(port), "--logpath", join(dir, "mongod.log"), "--setParameter", "diagnosticDataCollectionEnabled=false"],
    { windowsHide: true, stdio: "ignore" });
    await once(child, "spawn");
    for (let tries = 0; ; tries++) {
      boot = new MongoClient("mongodb://" + address + "/?directConnection=true", { serverSelectionTimeoutMS: 350, socketTimeoutMS: 5_000 });
      try { await boot.connect(); break; } catch (error) {
        await boot.close();
        if (tries >= 30 || child.exitCode !== null) throw error;
        await delay(150);
      }
    }
    await boot.db("admin").command({ replSetInitiate: { _id: "openflow_test", members: [{ _id: 0, host: address }] } });
    for (let tries = 0; ; tries++) {
      try { await connection.check(); break; } catch (error) {
        if (tries >= 30 || child.exitCode !== null) throw error;
        await delay(150);
      }
    }
    await boot.close();
    boot = undefined;
    const client = await connection.getClient();
    const db = await connection.db();
    const workspaceId = new ObjectId();
    const budgetPolicyId = new ObjectId();
    const actor = "fixture-owner";
    const now = new Date();
    const meta = { createdAt: now, updatedAt: now, schemaVersion: 1, revision: 1 };

    await t.test("worker settles expired video jobs and leaves non-video jobs alone", async () => {
      const workerDb = client.db("openflow_worker_review_test");
      const jobs = workerDb.collection("jobs");
      const usage = workerDb.collection("usageCounters");
      const expired = [new ObjectId(), new ObjectId()];
      const deletion = new ObjectId();
      const cancelled = new ObjectId();
      const exhausted = new ObjectId();
      const projectId = new ObjectId();
      const storyboardVersionId = new ObjectId();
      await jobs.insertMany(expired.map((_id, index) => ({ _id, workspaceId, projectId: new ObjectId(), kind: "video",
        status: "running", attempt: 1, revision: 1, cancelRequested: false,
        narrationMode: index === 0 ? "live" : "cache", leaseExpiresAt: new Date(0) })));
      await jobs.insertOne({ _id: deletion, workspaceId, projectId: new ObjectId(), kind: "delete",
        status: "running", attempt: 1, revision: 1, cancelRequested: false, leaseExpiresAt: new Date(0) });
      await workerDb.collection("projects").insertOne({ _id: projectId, workspaceId, currentStoryboardVersionId: storyboardVersionId,
        activeGenerationJobId: exhausted, contentEpoch: 1, status: "generating", revision: 1 });
      await jobs.insertMany([
        { _id: cancelled, workspaceId, projectId: new ObjectId(), kind: "video", narrationMode: "cache", status: "running",
          leaseExpiresAt: new Date(0), attempt: 1, revision: 1, cancelRequested: true },
        { _id: exhausted, workspaceId, projectId, storyboardVersionId, contentEpoch: 1, kind: "video", narrationMode: "cache", status: "running",
          leaseExpiresAt: new Date(0), attempt: maxRecoveries + 1, recoveries: maxRecoveries, revision: 1, cancelRequested: false },
      ]);
      await usage.insertMany(expired.map((jobId, actual) => ({ jobId, actual, periodKey: localEntitlement, reserved: 1, limit: 1 })));
      const queuedLive = new ObjectId();
      await jobs.insertOne({ _id: queuedLive, workspaceId, projectId: new ObjectId(), kind: "video", narrationMode: "live",
        status: "queued", attempt: 0, revision: 1, cancelRequested: false, queuedAt: new Date() });
      await usage.insertOne({ jobId: queuedLive, actual: 0, periodKey: localEntitlement, reserved: 1, limit: 1 });
      const worker = spawn(process.execPath, ["scripts/render-worker.ts"], {
        cwd: root, windowsHide: true, stdio: "ignore",
        env: { ...subprocessEnv(), MONGODB_URI: uri, MONGODB_DB: workerDb.databaseName },
      });
      const stopped = once(worker, "exit");
      try {
        for (let attempt = 0; attempt < 120; attempt++) {
          if (await jobs.countDocuments({ _id: { $in: [...expired, cancelled, exhausted, queuedLive] }, status: { $in: ["failed", "held", "cancelled"] } }) === 5) break;
          assert.equal(worker.exitCode, null, "Worker exited before settling the reservations");
          await delay(125);
        }
        assert.equal((await jobs.findOne({ _id: expired[0] })).status, "failed");
        assert.equal(await usage.findOne({ jobId: expired[0] }), null);
        assert.equal((await jobs.findOne({ _id: expired[1] })).status, "held");
        assert.equal((await usage.findOne({ jobId: expired[1] })).actual, 1);
        assert.equal((await jobs.findOne({ _id: deletion })).status, "running");
        assert.equal((await jobs.findOne({ _id: cancelled })).status, "cancelled");
        const failed = await jobs.findOne({ _id: exhausted });
        assert.equal(failed.status, "failed");
        assert.equal(failed.reasonCode, "WORKER_INTERRUPTED");
        assert.equal(failed.attempt, maxRecoveries + 1);
        const gated = await jobs.findOne({ _id: queuedLive });
        assert.equal(gated.status, "failed");
        assert.equal(gated.reasonCode, "NARRATION_UNAVAILABLE");
        assert.equal(gated.retryable, false);
        assert.equal(await usage.findOne({ jobId: queuedLive }), null);
      } finally {
        if (worker.exitCode === null) worker.kill();
        await stopped;
        await jobs.deleteMany({ _id: { $in: [...expired, deletion, cancelled, exhausted, queuedLive] } });
        await usage.deleteMany({ jobId: { $in: [...expired, queuedLive] } });
      }
    });
    const workspace = { _id: workspaceId, name: "Fixture Studio", slug: "fixture-studio", ownerUserId: actor,
      status: "active", timezone: "Asia/Kolkata", defaults: { language: "en-IN", voiceKey: "gemini_indian_english_female",
        durationSec: 60, aspectRatio: "9:16", themeKey: "editorial" }, limits: { maxActiveJobs: 1, dailyCaps: {} }, budgetPolicyId, ...meta };
    const member = { workspaceId, userId: actor, role: "owner", status: "active", canPublish: false, joinedAt: now, ...meta };
    const budget = { _id: budgetPolicyId, workspaceId, allowPaid: false, ownerApprovedSpendMinor: 0, currency: "INR", caps: {}, maxActiveJobs: 1, timezone: "UTC", ...meta };

    await t.test("dry-runs without writes and applies an idempotent migration journal", async () => {
      const preview = await applyFoundationSchema(db);
      assert.equal(preview.collections, 6);
      assert.equal(preview.indexes, 14);
      assert.equal(preview.pending.length, 7);
      assert.deepEqual(await db.listCollections().toArray(), []);
      const applied = await applyFoundationSchema(db, { apply: true });
      assert.deepEqual(applied, { collections: 6, indexes: 14, pending: [], state: "applied" });
      assert.deepEqual(await applyFoundationSchema(db, { apply: true }), applied);
      const entry = await db.collection("schemaMigrations").findOne({ name: "foundation", version: 1 });
      assert.equal(entry.state, "applied");
      assert.match(entry.checksum, /^[a-f0-9]{64}$/);
      assert.ok(entry.appliedAt instanceof Date);
      assert.equal(await db.collection("schemaMigrations").countDocuments(), 1);
      const indexes = await db.collection("memberships").indexes();
      assert.deepEqual(indexes.find(i => i.name === "member_active_owner").partialFilterExpression, { role: "owner", status: "active" });
    });

    await t.test("preflights late drift and duplicate keys before writes and requires a backup for existing targets", async () => {
      const drift = client.db("openflow_foundation_drift_test");
      await drift.createCollection("projects");
      await assert.rejects(applyFoundationSchema(drift, { apply: true, backupReference: "fixture" }), /Incompatible collection options: projects/);
      assert.deepEqual((await drift.listCollections().toArray()).map(item => item.name), ["projects"]);

      const duplicate = client.db("openflow_foundation_duplicate_test");
      const [membershipSpec] = await db.listCollections({ name: "memberships" }).toArray();
      const members = await duplicate.createCollection("memberships", { validator: membershipSpec.options.validator });
      await members.insertMany([member, { ...member, _id: new ObjectId(), userId: "another-owner" }]);
      await assert.rejects(applyFoundationSchema(duplicate), /Duplicate keys prevent index: memberships.member_active_owner/);
      assert.deepEqual((await duplicate.listCollections().toArray()).map(item => item.name), ["memberships"]);
      await members.updateOne({ userId: "another-owner" }, { $set: { status: "revoked" } });
      await members.createIndex({ role: 1 }, { name: "member_workspace_role_status" });
      await assert.rejects(applyFoundationSchema(duplicate, { apply: true, backupReference: "fixture" }), /Incompatible index/);
      await members.dropIndex("member_workspace_role_status");
      await assert.rejects(applyFoundationSchema(duplicate, { apply: true }), /verified backup reference/);
      assert.equal((await members.indexes()).length, 1);
      assert.equal((await applyFoundationSchema(duplicate, { apply: true, backupReference: "fixture" })).state, "applied");
      await members.dropIndex("member_workspace_role_status");
      await assert.rejects(applyFoundationSchema(duplicate, { apply: true, backupReference: "fixture" }), /Previously applied schema has drifted/);
    });

    await t.test("rejects legacy documents that predate the current validator before any migration writes", async () => {
      const legacy = client.db("openflow_foundation_legacy_test");
      const [projectSpec] = await db.listCollections({ name: "projects" }).toArray();
      const projects = legacy.collection("projects");
      await projects.insertOne({ title: "Legacy document without required fields" });
      await legacy.command({ collMod: "projects", validator: projectSpec.options.validator });

      const invalid = /Existing documents fail validation: projects/;
      await assert.rejects(applyFoundationSchema(legacy), invalid);
      await assert.rejects(applyFoundationSchema(legacy, { apply: true, backupReference: "fixture" }), invalid);
      assert.deepEqual((await legacy.listCollections().toArray()).map(item => item.name), ["projects"]);
      assert.deepEqual((await projects.indexes()).map(item => item.name), ["_id_"]);
      assert.equal(await projects.countDocuments(), 1);
    });

    await t.test("rejects unexpected TTL drift and capped collections", async () => {
      const ttl = client.db("openflow_foundation_ttl_test");
      await applyFoundationSchema(ttl, { apply: true });
      const projects = ttl.collection("projects");
      await projects.createIndex({ updatedAt: 1 }, { name: "unexpected_project_expiry", expireAfterSeconds: 0 });
      const unexpected = /Unexpected TTL index: projects.unexpected_project_expiry/;
      await assert.rejects(applyFoundationSchema(ttl), unexpected);
      await assert.rejects(applyFoundationSchema(ttl, { apply: true, backupReference: "fixture" }), unexpected);
      assert.ok((await projects.indexes()).some(item => item.name === "unexpected_project_expiry"));

      const capped = client.db("openflow_foundation_capped_test");
      const [projectSpec] = await db.listCollections({ name: "projects" }).toArray();
      await capped.createCollection("projects", { capped: true, size: 1024 * 1024, validator: projectSpec.options.validator });
      await assert.rejects(applyFoundationSchema(capped, { apply: true, backupReference: "fixture" }), /Incompatible collection options: projects/);
      assert.deepEqual((await capped.listCollections().toArray()).map(item => item.name), ["projects"]);
    });

    await t.test("commits and rolls back linked workspace records in a real transaction", async () => {
      await client.withSession(session => session.withTransaction(async () => {
        await db.collection("workspaces").insertOne(workspace, { session });
        await db.collection("budgetPolicies").insertOne(budget, { session });
        await db.collection("memberships").insertOne(member, { session });
        await db.collection("userAccess").insertOne({ userId: actor, status: "approved", platformRole: "user", ...meta }, { session });
      }));
      const doomed = new ObjectId();
      await assert.rejects(client.withSession(session => session.withTransaction(async () => {
        await db.collection("workspaces").insertOne({ ...workspace, _id: doomed, slug: "will-rollback" }, { session });
        throw new Error("Rollback fixture");
      })), /Rollback fixture/);
      assert.equal(await db.collection("workspaces").findOne({ _id: doomed }), null);
    });

    await t.test("enforces unique, partial unique and BSON validation constraints", async () => {
      const memberships = db.collection("memberships");
      await assert.rejects(memberships.insertOne({ ...member, _id: new ObjectId(), role: "editor" }), { code: 11000 });
      await assert.rejects(memberships.insertOne({ ...member, _id: new ObjectId(), userId: "another-owner" }), { code: 11000 });
      await memberships.insertOne({ ...member, _id: new ObjectId(), userId: "old-owner", status: "revoked" });
      await assert.rejects(memberships.insertOne({ ...member, _id: new ObjectId(), userId: "viewer", role: "viewer", canPublish: true }), { code: 121 });
      await assert.rejects(db.collection("workspaces").insertOne({ ...workspace, _id: new ObjectId() }), { code: 11000 });
      await assert.rejects(db.collection("budgetPolicies").insertOne({ ...budget, _id: new ObjectId(), allowPaid: true }), { code: 121 });
      await assert.rejects(db.collection("projects").insertOne({ title: "Missing workspace and fields" }), { code: 121 });
      const policies = db.collection("budgetPolicies");
      const caps = limits => ({ gemini: { tts: { characters: limits } } });
      await policies.updateOne({ _id: budgetPolicyId }, { $set: { caps: caps({ daily: 10, monthly: 100 }) } });
      for (const invalid of [caps({ daily: -1 }), caps({ monthly: 1.5 }), caps({}), caps({ weekly: 10 }), { daily: 10 }]) {
        await assert.rejects(policies.updateOne({ _id: budgetPolicyId }, { $set: { caps: invalid } }), { code: 121 });
      }
    });

    await t.test("performs scoped draft CRUD, prevents lost updates and preserves tombstones", async () => {
      const repo = projectRepository(db, { workspaceId: workspaceId.toHexString(), actorId: actor });
      const other = projectRepository(db, { workspaceId: new ObjectId().toHexString(), actorId: actor });
      const draft = await repo.create({ title: " First cut ", brief: "Start here", settings: { durationSec: 90 } });
      assert.equal(draft.title, "First cut");
      assert.equal(draft.settings.durationSec, 90);
      assert.equal(draft.settings.locale, "en-IN");
      assert.deepEqual(await repo.get(draft.id), draft);
      await assert.rejects(other.get(draft.id), { code: "NOT_FOUND" });
      await assert.rejects(other.updateDraft(draft.id, 1, { title: "Cross-tenant" }), { code: "NOT_FOUND" });
      assert.equal(repo.tombstoneDraft, undefined);
      await db.collection("projects").updateOne({ _id: new ObjectId(draft.id) }, { $set: { deletedAt: null } });
      await db.collection("workspaces").updateOne({ _id: workspaceId }, { $set: { deletedAt: null } });
      assert.deepEqual(await repo.get(draft.id), draft);
      const renamed = await repo.updateDraft(draft.id, 1, { title: "Renamed" });
      assert.equal(renamed.revision, 2);
      assert.equal(renamed.contentEpoch, 1);
      const edits = await Promise.allSettled([
        repo.updateDraft(draft.id, 2, { brief: "Revision A" }),
        repo.updateDraft(draft.id, 2, { brief: "Revision B" }),
      ]);
      assert.equal(edits.filter(edit => edit.status === "fulfilled").length, 1);
      assert.equal(edits.find(edit => edit.status === "rejected").reason.code, "REVISION_CONFLICT");
      assert.equal((await repo.get(draft.id)).contentEpoch, 2);
      await db.collection("projects").updateOne({ _id: new ObjectId(draft.id) }, { $set: { deletedAt: now } });
      await assert.rejects(repo.get(draft.id), { code: "NOT_FOUND" });
      await assert.rejects(repo.updateDraft(draft.id, 3, { title: "Deleted" }), { code: "NOT_FOUND" });
    });

    await t.test("enforces current account, workspace and role for both reads and writes", async () => {
      const repo = projectRepository(db, { workspaceId: workspaceId.toHexString(), actorId: actor });
      const input = { title: "Access fixture", brief: "Test authority" };
      const draft = await repo.create(input);
      const access = db.collection("userAccess");
      const membership = db.collection("memberships");
      const workspaces = db.collection("workspaces");
      const verifyDenied = async code => {
        await assert.rejects(repo.get(draft.id), { code });
        await assert.rejects(repo.create(input), { code });
        await assert.rejects(repo.updateDraft(draft.id, 1, { title: "Denied" }), { code });
      };
      for (const [status, code] of [["pending", "ACCESS_PENDING"], ["disabled", "ACCESS_DISABLED"]]) {
        await access.updateOne({ userId: actor }, { $set: { status } });
        await verifyDenied(code);
      }
      await access.updateOne({ userId: actor }, { $set: { status: "approved" } });
      await membership.updateOne({ workspaceId, userId: actor }, { $set: { status: "revoked" } });
      await verifyDenied("NOT_FOUND");
      await membership.updateOne({ workspaceId, userId: actor }, { $set: { status: "active", role: "viewer" } });
      assert.equal((await repo.get(draft.id)).id, draft.id);
      await assert.rejects(repo.create(input), { code: "FORBIDDEN" });
      await assert.rejects(repo.updateDraft(draft.id, 1, { title: "Denied" }), { code: "FORBIDDEN" });
      await membership.updateOne({ workspaceId, userId: actor }, { $set: { role: "owner" } });
      await workspaces.updateOne({ _id: workspaceId }, { $set: { status: "archived" } });
      await verifyDenied("NOT_FOUND");
      await workspaces.updateOne({ _id: workspaceId }, { $set: { status: "active", deletedAt: now } });
      await verifyDenied("NOT_FOUND");
      await workspaces.updateOne({ _id: workspaceId }, { $set: { deletedAt: null } });

      await client.withSession(async session => {
        session.startTransaction();
        await workspaces.updateOne({ _id: workspaceId }, { $set: { status: "deleting" } }, { session });
        const edit = assert.rejects(repo.updateDraft(draft.id, 1, { title: "Racing edit" }), { code: "NOT_FOUND" });
        await delay(40);
        await session.commitTransaction();
        await edit;
      });
      assert.equal((await db.collection("projects").findOne({ _id: new ObjectId(draft.id) })).revision, 1);
    });
  } catch (error) {
    const log = await readFile(join(dir, "mongod.log"), "utf8").catch(() => "");
    if (log) t.diagnostic(log.trim().split(/\r?\n/).slice(-8).join("\n"));
    throw error;
  } finally {
    await boot?.close();
    await connection?.close();
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
    const fromRoot = relative(root, await realpath(dir));
    assert.match(fromRoot, new RegExp("^\\.cache" + (sep === "\\" ? "\\\\" : sep) + "mongo-foundation-[a-zA-Z0-9]+$"));
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  }
});
