import { z } from "zod";
import { ObjectId } from "mongodb";
import { resolve } from "node:path";
import { checkOrigin } from "../../../../modules/identity/auth.ts";
import { meta, workspaceAuthority, workspaceFilter, workspaceIdentity } from "../../../../modules/identity/workspace.ts";
import { idempotencyKey } from "../../../../modules/projects/binding.ts";
import { deleteSchema, duplicateSchema, listProjects, projectLifecycle } from "../../../../modules/projects/library.ts";
import { readDashboard } from "../../../../modules/projects/dashboard.ts";
import { projectRepository } from "../../../../modules/projects/repository.ts";
import { saveStoryboardSchema, snapshotSchema, storyboard, storyboardApprovalSchema } from "../../../../modules/projects/storyboard.ts";
import { admitVideo, approveVideo, cancelVideo, finalApprovalSchema, findScopedJob, findVideo, generateSchema, jobDTO, retryVideo, videoDTO, type Video } from "../../../../modules/rendering/jobs.ts";
import { serveVideo } from "../../../../modules/rendering/media.ts";
import { readApprovedGeminiAudio } from "../../../../narration/gemini.mjs";
import { ApiError, apiResponse, expectedRevision, readJson, validate } from "../../../../shared/api.ts";
import { createProjectSchema, objectIdSchema, patchProjectSchema, timezoneSchema, workspaceDefaultsSchema } from "../../../../shared/validation.ts";

export const dynamic = "force-dynamic";
const workspacePatch = z.strictObject({ name: z.string().trim().min(1).max(100), timezone: timezoneSchema, defaults: workspaceDefaultsSchema });
const prefsPatch = z.strictObject({ timezone: timezoneSchema, uiPreferences: z.strictObject({ onboarded: z.boolean() }) });
const empty = z.strictObject({});

async function handle(request: Request, route: { params: Promise<{ domain: string[] }> }) {
  const response = apiResponse({ sensitive: true });
  const parts = (await route.params).domain;
  const [root, wid, section, pid, group, resource, rid, action] = parts;
  const method = request.method;
  const get = method === "GET";
  const post = method === "POST";
  const patch = method === "PATCH";
  try {
    if (parts.length > 8) throw new ApiError("NOT_FOUND");
    if (!get) checkOrigin(request);
    if (root === "me") {
      const ctx = await workspaceIdentity(request.headers);
      const preferences = ctx.db.collection("userPreferences");
      const filter = { userId: ctx.user.id };
      const previous = await preferences.findOne(filter);
      if (get && parts.length === 1) {
        const { workspace, user, access, membership } = ctx;
        return response.success({ id: user.id, name: user.name, email: user.email, accessStatus: access.status, platformRole: access.platformRole,
          preferences: { timezone: previous?.timezone ?? workspace.timezone, uiPreferences: previous?.uiPreferences ?? {}, revision: previous?.revision ?? 1 },
          workspaces: [{ id: workspace._id.toHexString(), name: workspace.name, timezone: workspace.timezone, defaults: workspace.defaults,
            revision: workspace.revision, role: membership.role }] });
      }
      if (patch && parts.length === 2 && wid === "preferences") {
        const revision = expectedRevision(request);
        const input = await readJson(request, prefsPatch);
        const now = new Date();
        const current = await ctx.db.client.withSession(session => session.withTransaction(async () => {
          await workspaceAuthority(ctx.db, ctx.user.id, ctx.workspaceId, session, ["owner"]);
          const fresh = await preferences.findOne(filter, { session });
          if (revision !== (fresh?.revision ?? 1)) throw new ApiError("REVISION_CONFLICT", { currentRevision: fresh?.revision ?? 1 });
          if (!fresh) await preferences.insertOne({ ...filter, notificationFlags: {}, ...meta(now), ...input, revision: 2 }, { session });
          else await preferences.updateOne(filter, { $set: { ...input, updatedAt: now }, $inc: { revision: 1 } }, { session });
          return { ...input, revision: revision + 1 };
        }));
        return response.success(current);
      }
      throw new ApiError("NOT_FOUND");
    }
    if (root !== "workspaces") throw new ApiError("NOT_FOUND");
    const ctx = await workspaceIdentity(request.headers, wid);
    if (!wid && get) return response.page([{ id: ctx.workspaceId.toHexString(), name: ctx.workspace.name, role: ctx.membership.role }], { limit: 20, nextCursor: null, hasMore: false });
    if (wid && !section && get) return response.success({ id: wid, name: ctx.workspace.name, timezone: ctx.workspace.timezone, defaults: ctx.workspace.defaults, revision: ctx.workspace.revision });
    if (wid && !section && patch) {
      const input = await readJson(request, workspacePatch);
      const revision = expectedRevision(request);
      const workspaces = ctx.db.collection("workspaces");
      const changed = await ctx.db.client.withSession(session => session.withTransaction(async () => {
        const { workspace } = await workspaceAuthority(ctx.db, ctx.user.id, ctx.workspaceId, session, ["owner"]);
        if (workspace.revision !== revision) throw new ApiError("REVISION_CONFLICT", { currentRevision: workspace.revision });
        return workspaces.findOneAndUpdate(workspaceFilter(ctx), { $set: { ...input, updatedAt: new Date() }, $inc: { revision: 1 } },
          { session, returnDocument: "after" });
      }));
      return response.success({ id: wid, ...input, revision: changed?.revision });
    }
    if (get && !pid && section === "dashboard") {
      return response.success(await readDashboard(ctx));
    }
    if (get && section === "voice-samples" && (pid === "female" || pid === "male") && !group) {
      const audio = await readApprovedGeminiAudio(pid, resolve("runs/stage-b/listening-review")).catch(() => { throw new ApiError("NOT_FOUND"); });
      return new Response(new Uint8Array(audio), { headers: { "Content-Type": "audio/wav", "Cache-Control": "private, no-store", "X-Request-Id": crypto.randomUUID() } });
    }
    if (section === "jobs" && pid && !resource) {
      if (get && !group) return response.success(jobDTO(await findScopedJob(ctx, pid), ctx));
      if (post && group === "cancel") {
        await readJson(request, empty);
        const job = await cancelVideo(ctx, pid, expectedRevision(request), idempotencyKey(request));
        return job.status === "running" ? response.accepted(job) : response.success(job);
      }
      if (post && group === "retry") {
        await readJson(request, empty);
        return response.accepted(await retryVideo(ctx, pid, expectedRevision(request), idempotencyKey(request)));
      }
    }
    if (section !== "projects") throw new ApiError("NOT_FOUND");
    const repo = projectRepository(ctx.db, { workspaceId: ctx.workspaceId.toHexString(), actorId: ctx.user.id });
    const location = `/api/v1/workspaces/${wid}/projects`;
    if (!pid && get) {
      const listed = await listProjects(ctx, new URL(request.url).searchParams);
      return response.page(listed.data, listed.pagination);
    }
    if (!pid && post) {
      const project = await repo.create(await readJson(request, createProjectSchema), idempotencyKey(request));
      return response.created(project, `${location}/${project.id}`);
    }
    if (pid && !group && get) return response.success(await repo.get(pid));
    if (pid && !group && patch) return response.success(await repo.updateDraft(pid, expectedRevision(request), await readJson(request, patchProjectSchema)));
    if (pid && !group && method === "DELETE") {
      await readJson(request, deleteSchema);
      expectedRevision(request);
      idempotencyKey(request);
      await repo.get(pid);
      if (!["owner", "admin"].includes(ctx.membership.role)) throw new ApiError("FORBIDDEN");
      // Enable only with independent deletion journaling, restore replay and a purge reconciler.
      throw new ApiError("FEATURE_NOT_AVAILABLE");
    }
    if (pid && !resource && post && (group === "archive" || group === "restore")) {
      await readJson(request, empty);
      return response.success(await projectLifecycle(ctx, pid, { kind: group, revision: expectedRevision(request) }));
    }
    if (pid && !resource && post && group === "duplicate") {
      const { title } = await readJson(request, duplicateSchema);
      const result = await projectLifecycle(ctx, pid, { kind: "duplicate", title, key: idempotencyKey(request) });
      return response.created(result, `${location}/${result.id}`);
    }
    if (pid && group === "generate" && post && !resource) {
      const projectId = new ObjectId(validate(objectIdSchema, pid));
      return response.accepted(await admitVideo(ctx, projectId, await readJson(request, generateSchema), idempotencyKey(request)));
    }
    if (pid && group === "videos" && !action) {
      const projectId = new ObjectId(validate(objectIdSchema, pid));
      const uri = `${location}/${pid}/videos`;
      if (!resource && get) {
        await repo.get(pid);
        const videos = await ctx.db.collection<Video>("videoVersions").find({ workspaceId: ctx.workspaceId, projectId })
          .sort({ createdAt: -1, _id: -1 }).limit(20).toArray();
        return response.page(videos.map(videoDTO), { limit: 20, nextCursor: null, hasMore: false });
      }
      if (resource && get) {
        const { video, report } = await findVideo(ctx, projectId, resource);
        if (!rid) return response.success(videoDTO(video));
        if (rid === "quality") return response.success({ id: report._id.toHexString(), hash: report.hash, qaRevision: report.qaRevision, state: report.state, checks: report.checks });
        if (rid === "download") return response.success({ url: `${uri}/${resource}/media?purpose=download`, expiresAt: null, filename: `openflow-${resource}.mp4`, mimeType: "video/mp4" });
        if (rid === "media") return await serveVideo(request, video, new URL(request.url).searchParams.get("purpose") === "download");
      }
      if (resource && rid === "approve" && post) {
        const result = await approveVideo(ctx, projectId, resource, await readJson(request, finalApprovalSchema), idempotencyKey(request));
        return response.created(result, `${uri}/${resource}`);
      }
    }
    if (!pid || group !== "storyboard") throw new ApiError("NOT_FOUND");
    const service = storyboard(ctx, pid);
    if (resource === "draft" && !rid && get) return response.success(await service.get());
    if (resource === "draft" && !rid && patch) {
      const { content } = await readJson(request, saveStoryboardSchema);
      return response.success(await service.save(expectedRevision(request), content));
    }
    if (resource === "validate" && !rid && post) {
      const { draftRevision } = await readJson(request, snapshotSchema);
      return response.success(await service.validate(draftRevision));
    }
    if (resource === "versions" && !action && get) {
      if (rid) return response.success(await service.version(rid));
      return response.page(await service.versions(), { limit: 20, nextCursor: null, hasMore: false });
    }
    if (resource === "versions" && rid && action === "restore" && parts.length === 8 && post) {
      await readJson(request, empty);
      return response.success(await service.restore(rid, expectedRevision(request), idempotencyKey(request)));
    }
    if (resource === "versions" && !rid && post) {
      const { draftRevision } = await readJson(request, snapshotSchema);
      const result = await service.snapshot(draftRevision, idempotencyKey(request));
      return response.created(result, `${location}/${pid}/storyboard/versions/${result.id}`);
    }
    if (resource === "versions" && rid && action === "approve" && parts.length === 8 && post) {
      const result = await service.approve(rid, await readJson(request, storyboardApprovalSchema), idempotencyKey(request));
      return response.created(result, `${location}/${pid}/storyboard/versions/${rid}`);
    }
    throw new ApiError("NOT_FOUND");
  } catch (error) {
    return response.failure(error);
  }
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
