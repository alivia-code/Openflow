import { createHash } from "node:crypto";
import { ObjectId, type ClientSession, type Db } from "mongodb";
import { mongo } from "../../infrastructure/mongo/connection.ts";
import { ApiError, validate } from "../../shared/api.ts";
import { objectIdSchema, workspaceDefaultsSchema } from "../../shared/validation.ts";
import { getAuth, localSignupEnabled } from "./auth.ts";

export const baseDefaults = { language: "en-IN", voiceKey: "gemini_indian_english_female", durationSec: 60, aspectRatio: "9:16", themeKey: "editorial" } as const;
type Defaults = ReturnType<typeof workspaceDefaultsSchema.parse>;
type Authority = { _id: ObjectId; userId: string; status: string; platformRole: string };
type Workspace = {
  _id: ObjectId; ownerUserId: string; name: string; slug: string; timezone: string; defaults: Defaults;
  status: string; revision: number; deletedAt?: Date | null; updatedAt: Date; createdAt: Date;
};
type Membership = { _id: ObjectId; workspaceId: ObjectId; userId: string; role: string; status: string; canPublish: boolean };
const visible = { status: "active", deletedAt: null } as const;

export function meta(now = new Date()) {
  return { createdAt: now, updatedAt: now, schemaVersion: 1 as const, revision: 1 };
}

export async function identity(headers: Headers) {
  const session = await (await getAuth()).api.getSession({ headers, query: { disableCookieCache: true } });
  if (!session) throw new ApiError("UNAUTHENTICATED");
  const db = await mongo.db();
  const accounts = db.collection<Authority>("userAccess");
  const userId = session.user.id;
  const local = session.user.localSignup === true;
  if (local && !localSignupEnabled()) throw new ApiError("FORBIDDEN");
  if (!session.user.emailVerified) throw new ApiError("ACCESS_PENDING");
  let access = await accounts.findOne({ userId });
  if (!access && local) {
    access = await accounts.findOneAndUpdate({ userId }, { $setOnInsert: {
      userId, status: "approved", platformRole: "user", decidedAt: new Date(), ...meta(),
    } }, { upsert: true, returnDocument: "after" });
  }
  if (!access || access.status === "pending") throw new ApiError("ACCESS_PENDING");
  if (access.status === "disabled") throw new ApiError("ACCESS_DISABLED");
  if (access.status !== "approved") throw new ApiError("FORBIDDEN");
  return { db, user: session.user, access };
}

export async function personalWorkspace(ctx: Awaited<ReturnType<typeof identity>>) {
  const { db, user } = ctx;
  const slug = "personal-" + createHash("sha256").update(user.id).digest("hex").slice(0, 32);
  const workspaces = db.collection<Workspace>("workspaces");
  const existing = await workspaces.findOne({ slug });
  if (existing) return existing;
  return db.client.withSession(session => session.withTransaction(async () => {
    const previous = await workspaces.findOne({ slug }, { session });
    if (previous) return previous;
    const authority = await db.collection("userAccess").updateOne({ _id: ctx.access._id, status: "approved" }, {
      $set: { projectWriteFence: new ObjectId() },
    }, { session });
    if (authority.matchedCount !== 1) throw new ApiError("FORBIDDEN");
    const workspaceId = new ObjectId();
    const budgetPolicyId = new ObjectId();
    const now = new Date();
    const workspace = { _id: workspaceId, ownerUserId: user.id, slug, name: "My studio", status: "active",
      timezone: "Asia/Kolkata", defaults: baseDefaults, limits: { maxActiveJobs: 1, dailyCaps: {} }, budgetPolicyId, ...meta(now) };
    await workspaces.insertOne(workspace, { session });
    await db.collection("memberships").insertOne({ workspaceId, userId: user.id, role: "owner", status: "active",
      canPublish: true, joinedAt: now, ...meta(now) }, { session });
    await db.collection("budgetPolicies").insertOne({ _id: budgetPolicyId, workspaceId, allowPaid: false,
      ownerApprovedSpendMinor: 0, currency: "INR", caps: {}, maxActiveJobs: 1, timezone: "UTC", ...meta(now) }, { session });
    return workspace;
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } }));
}

export async function workspaceAuthority(db: Db, actor: string, workspaceId: ObjectId, session?: ClientSession, roles?: string[]) {
  const accounts = db.collection<Authority>("userAccess");
  const workspaces = db.collection<Workspace>("workspaces");
  const memberships = db.collection<Membership>("memberships");
  const account = await accounts.findOne({ userId: actor, status: "approved" }, { session });
  if (!account) throw new ApiError("FORBIDDEN");
  const workspace = await workspaces.findOne({ _id: workspaceId, ...visible }, { session });
  const membership = await memberships.findOne({ workspaceId, userId: actor, status: "active" }, { session });
  if (!workspace || !membership) throw new ApiError("NOT_FOUND");
  if (roles) {
    if (!session || !roles.includes(membership.role)) throw new ApiError("FORBIDDEN");
    const projectWriteFence = new ObjectId();
    await accounts.updateOne({ _id: account._id }, { $set: { projectWriteFence } }, { session });
    await db.collection("workspaces").updateOne({ _id: workspaceId }, { $set: { projectWriteFence } }, { session });
    await db.collection("memberships").updateOne({ _id: membership._id }, { $set: { projectWriteFence } }, { session });
  }
  return { workspace, membership };
}

export async function workspaceIdentity(headers: Headers, id?: string) {
  const ctx = await identity(headers);
  const workspaceId = id ? new ObjectId(validate(objectIdSchema, id)) : (await personalWorkspace(ctx))._id;
  return { ...ctx, workspaceId, ...await workspaceAuthority(ctx.db, ctx.user.id, workspaceId) };
}

export type WorkspaceContext = Awaited<ReturnType<typeof workspaceIdentity>>;
export const workspaceFilter = (ctx: WorkspaceContext) => ({ _id: ctx.workspaceId, ...visible });
