import { createHmac, timingSafeEqual } from "node:crypto";
import { ObjectId, type Filter, type Sort } from "mongodb";
import { z } from "zod";
import { ApiError, validate } from "../../shared/api.ts";
import { objectIdSchema, pageInputSchema, projectBounds, projectStatuses } from "../../shared/validation.ts";
import { meta, workspaceAuthority, type WorkspaceContext } from "../identity/workspace.ts";
import { bind } from "./binding.ts";
import { detail, type Project } from "./repository.ts";
import { holdPendingPublications } from "./publications.ts";
import { activeVideoStatuses } from "../rendering/jobs.ts";

const querySchema = pageInputSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(projectStatuses).optional(),
  sort: z.enum(["updatedAt_desc", "createdAt_desc", "title_asc"]).default("updatedAt_desc"),
});
const cursorSchema = z.strictObject({ v: z.literal(1), scope: z.string(), value: z.string().max(255), id: objectIdSchema });

function cursorSignature(body: string) {
  return createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(body).digest();
}

export async function listProjects(ctx: WorkspaceContext, parameters: URLSearchParams) {
  const { limit, q, status, sort, cursor } = validate(querySchema, Object.fromEntries(parameters));
  const filter: Filter<Project> = { workspaceId: ctx.workspaceId, deletedAt: null, status: status ?? { $ne: "archived" } };
  if (q) filter.title = { $regex: "^" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const field = sort === "title_asc" ? "title" : sort === "createdAt_desc" ? "createdAt" : "updatedAt";
  const sign = field === "title" ? 1 : -1;
  const order: Sort = { [field]: sign, _id: sign };
  const scope = JSON.stringify([ctx.user.id, ctx.workspaceId.toHexString(), q, status, sort]);
  if (cursor) {
    try {
      const [body, signature, extra] = cursor.split(".");
      const decoded = Buffer.from(signature, "base64url");
      const expected = cursorSignature(body);
      if (extra !== undefined || decoded.length !== expected.length || !timingSafeEqual(decoded, expected)) throw new Error();
      const parsed = cursorSchema.parse(JSON.parse(Buffer.from(body, "base64url").toString("utf8")));
      if (parsed.scope !== scope) throw new Error();
      const value = field === "title" ? parsed.value : new Date(parsed.value);
      if (value instanceof Date && Number.isNaN(value.getTime())) throw new Error();
      const op = sign === 1 ? "$gt" : "$lt";
      filter.$and = [{ $or: [
        { [field]: { [op]: value } }, { [field]: value, _id: { [op]: new ObjectId(parsed.id) } },
      ] }];
    } catch {
      throw new ApiError("INVALID_CURSOR");
    }
  }
  const rows = await ctx.db.collection<Project>("projects").find(filter).sort(order).limit(limit + 1).toArray();
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  let nextCursor: string | null = null;
  if (hasMore && last) {
    const value = last[field];
    const body = Buffer.from(JSON.stringify({ v: 1, scope, value: value instanceof Date ? value.toISOString() : value, id: last._id })).toString("base64url");
    nextCursor = body + "." + cursorSignature(body).toString("base64url");
  }
  const data = items.map(project => {
    const { id, title, status, settings, revision, contentEpoch, createdAt, updatedAt } = detail(project);
    return { id, title, status, settings, revision, contentEpoch, createdAt, updatedAt };
  });
  return { data, pagination: { limit, nextCursor, hasMore } };
}

export const duplicateSchema = z.strictObject({ title: z.string().trim().min(1).max(projectBounds.title).optional() });
export const deleteSchema = z.strictObject({ confirmation: z.literal(true) });

async function hasActiveWork(ctx: WorkspaceContext, projectId: ObjectId, session: import("mongodb").ClientSession) {
  const scope = { workspaceId: ctx.workspaceId, projectId };
  const activeJob = await ctx.db.collection("jobs").findOne({ ...scope, status: { $in: [...activeVideoStatuses, "held"] } },
    { session, projection: { _id: 1 } });
  if (activeJob) return true;
  return Boolean(await ctx.db.collection("publishRecords").findOne({ ...scope, status: { $in: ["publishing", "uncertain"] } },
    { session, projection: { _id: 1 } }));
}

export function projectLifecycle(ctx: WorkspaceContext, projectId: string, change:
  { kind: "archive" | "restore"; revision: number } | { kind: "duplicate"; key: string; title?: string }) {
  const id = new ObjectId(validate(objectIdSchema, projectId));
  const scope = { _id: id, workspaceId: ctx.workspaceId, deletedAt: null };
  const projects = ctx.db.collection<Project>("projects");
  const drafts = ctx.db.collection("storyboardDrafts");
  return ctx.db.client.withSession(session => session.withTransaction(async () => {
    await workspaceAuthority(ctx.db, ctx.user.id, ctx.workspaceId, session, ["owner", "admin", "editor"]);
    const project = await projects.findOne(scope, { session });
    if (!project) throw new ApiError("NOT_FOUND");
    const now = new Date();
    if (change.kind === "duplicate") {
      const binding = await bind(ctx.db, session, `${ctx.workspaceId}/${id}`, ctx.user.id, "project.duplicate", change.key, { title: change.title });
      if (binding.resultId) {
        const existing = await projects.findOne({ ...scope, _id: binding.resultId }, { session });
        if (!existing) throw new ApiError("NOT_FOUND");
        return detail(existing);
      }
      const _id = new ObjectId();
      const draft = await drafts.findOne({ workspaceId: ctx.workspaceId, projectId: id }, { session });
      const title = change.title ?? project.title.slice(0, projectBounds.title - 7) + " (copy)";
      const copy: Project = { _id, workspaceId: ctx.workspaceId, title, brief: project.brief,
        createdBy: ctx.user.id, settings: project.settings, status: "draft", draftRevision: 1, contentEpoch: 1, ...meta(now) };
      await projects.insertOne(copy, { session });
      if (draft) await drafts.insertOne({ workspaceId: ctx.workspaceId, projectId: _id, content: { ...draft.content, title },
        lastEditedBy: ctx.user.id, validationState: "unchecked", issues: [], ...meta(now) }, { session });
      await binding.record(_id);
      return detail(copy);
    }
    if (project.revision !== change.revision) throw new ApiError("REVISION_CONFLICT", { currentRevision: project.revision });
    if (project.activeGenerationJobId || (project.status === "archived") === (change.kind === "archive")) throw new ApiError("INVALID_STATE");
    if (change.kind === "archive" && await hasActiveWork(ctx, id, session)) throw new ApiError("INVALID_STATE");
    const result = await projects.findOneAndUpdate(scope, change.kind === "archive"
      ? { $set: { status: "archived", updatedAt: now, archivedAt: now }, $inc: { revision: 1, contentEpoch: 1 } }
      : { $set: { status: "draft", updatedAt: now }, $unset: { archivedAt: "" }, $inc: { revision: 1 } },
    { session, returnDocument: "after" });
    if (!result) throw new ApiError("NOT_FOUND");
    if (change.kind === "archive") await holdPendingPublications(ctx.db, ctx.workspaceId, id, session, now);
    return detail(result);
  }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } }));
}
