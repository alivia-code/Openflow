import type { Db } from "mongodb";

export async function applyStudioSchema(db: Db) {
  // This additive migration is invoked explicitly by the local setup command.
  await db.collection("user").createIndex({ email: 1 }, { unique: true, name: "auth_user_email" });
  await db.collection("session").createIndexes([
    { key: { token: 1 }, unique: true, name: "auth_session_token" },
    { key: { userId: 1 }, name: "auth_session_user" },
    { key: { expiresAt: 1 }, expireAfterSeconds: 0, name: "auth_session_expiry" },
  ]);
  await db.collection("account").createIndex({ providerId: 1, accountId: 1 }, { unique: true, name: "auth_provider_identity" });
  await db.collection("verification").createIndex({ identifier: 1 }, { name: "auth_verification_identifier" });
  await db.collection("rateLimit").createIndex({ key: 1 }, { unique: true, name: "auth_rate_limit_key" });
  await db.collection("requestBindings").createIndex(
    { scopeKey: 1, actorId: 1, operation: 1, clientKeyHash: 1 }, { unique: true, name: "request_binding_identity" },
  );
  await db.collection("storyboardDrafts").createIndex({ workspaceId: 1, projectId: 1 }, { unique: true, name: "storyboard_draft_project" });
  await db.collection("storyboardVersions").createIndex({ workspaceId: 1, projectId: 1, versionNo: 1 }, { unique: true, name: "storyboard_version_project" });
  await db.collection("approvals").createIndex({ workspaceId: 1, projectId: 1, targetType: 1, targetId: 1, createdAt: -1, _id: -1 }, { name: "approval_version_history" });
  await db.collection("jobs").createIndexes([
    { key: { kind: 1, status: 1, queuedAt: 1, _id: 1 }, name: "worker_queue" },
    { key: { workspaceId: 1, projectId: 1, queuedAt: -1, _id: -1 }, name: "project_jobs" },
    { key: { status: 1, leaseExpiresAt: 1 }, name: "job_lease_expiry" },
  ]);
  await db.collection("usageCounters").createIndex({ scopeType: 1, scopeId: 1, quotaDimension: 1, periodKey: 1 }, { name: "quota_scope", unique: true });
  await db.collection("videoVersions").createIndex({ workspaceId: 1, projectId: 1, createdAt: -1, _id: -1 }, { name: "project_video_history" });
}
