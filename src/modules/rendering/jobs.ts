import { ObjectId, type ClientSession, type Db } from "mongodb";
import { z } from "zod";
import { ApiError, validate } from "../../shared/api.ts";
import { objectIdSchema, revisionSchema } from "../../shared/validation.ts";
import { storyboardContentSchema, storyboardIssues, type StoryboardContent } from "../../shared/storyboard.ts";
import { meta, workspaceAuthority, type WorkspaceContext } from "../identity/workspace.ts";
import { bind, hash } from "../projects/binding.ts";
import { type Project } from "../projects/repository.ts";
import { approvedScript } from "../../narration/gemini.mjs";

export const localEntitlement = "one-free-local-qa-video";
export const activeVideoStatuses = ["queued", "claimable", "recovering", "running"] as const;
export const isActiveVideoStatus = (status: string) => activeVideoStatuses.some(value => value === status);
export const maxRecoveries = 2;
export const generateSchema = z.strictObject({ storyboardVersionId: objectIdSchema, expectedContentEpoch: revisionSchema });
export const finalApprovalSchema = z.strictObject({
  expectedContentEpoch: revisionSchema, expectedVideoHash: z.string().length(64), expectedQaRevision: revisionSchema,
  qualityReportId: objectIdSchema, qualityReportHash: z.string().length(64), acknowledgedWarningIds: z.array(z.string()).max(20),
  decision: z.enum(["approved", "rejected"]), reason: z.string().max(400).optional(),
});
type Evidence = { width: number; height: number; fps: number; durationMs: number; video: string; audio: string; captions: number };
export type Video = { _id: ObjectId; workspaceId: ObjectId; projectId: ObjectId; kind: "video"; byteLength: number; sha256: string; artifactAttempt?: number;
  sourceStoryboardVersionId: ObjectId; contentEpoch: number; approved?: boolean; governingQualityReportId: ObjectId; createdAt: Date; evidence: Evidence };
type Report = { _id: ObjectId; workspaceId: ObjectId; projectId: ObjectId; videoVersionId: ObjectId; hash: string;
  qaRevision: number; state: "passed" | "blocked"; checks: { id: string; label: string; state: "passed" | "unknown"; required: true }[]; createdAt: Date };
export type Job = { _id: ObjectId; projectId: ObjectId; workspaceId: ObjectId; actorId: string; storyboardVersionId: ObjectId;
  content: StoryboardContent; contentEpoch: number; kind: "video"; narrationMode?: "cache" | "live";
  status: typeof activeVideoStatuses[number] | "succeeded" | "held" | "failed" | "cancelled";
  stage?: string; completedScenes?: number; recoveries?: number; retryable?: boolean;
  checkpoint?: { attempt: number; inputHash: string; propsHash: string; audioHashes: string[] };
  cancelRequested: boolean; reasonCode?: string; attempt: number; revision: number; queuedAt: Date; updatedAt: Date; resultId?: ObjectId; leaseExpiresAt?: Date };
type DeleteJob = { _id: ObjectId; projectId: ObjectId; workspaceId: ObjectId; actorId: string; kind: "delete" | "project_delete";
  status: "queued" | "running" | "succeeded" | "held" | "failed" | "cancelled"; stage?: string; cancelRequested: boolean;
  reasonCode?: string; attempt: number; revision: number; queuedAt: Date; updatedAt: Date; resultId?: ObjectId; leaseExpiresAt?: Date };
const transaction = { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } } as const;
const videoCancelRoles = ["owner", "admin", "editor"];
type JobActor = { user: { id: string }; membership: { role: string } };

function canCancelVideo(job: Job | DeleteJob, actor: JobActor) {
  return job.kind === "video" && videoCancelRoles.includes(actor.membership.role)
    && (actor.membership.role !== "editor" || actor.user.id === job.actorId);
}

export function jobDTO(job: Job | DeleteJob, actor: JobActor) {
  return {
    id: job._id.toHexString(), kind: job.kind === "project_delete" ? "delete" : job.kind,
    projectId: job.projectId.toHexString(), status: job.status, cancelRequested: job.cancelRequested,
    stage: job.stage, progressPct: job.status === "succeeded" ? 100 : null,
    completedScenes: job.kind === "video" ? job.completedScenes : undefined,
    totalScenes: job.kind === "video" ? job.content?.scenes?.length : undefined,
    attempt: job.attempt, revision: job.revision, reasonCode: job.reasonCode,
    queuedAt: job.queuedAt.toISOString(), updatedAt: job.updatedAt.toISOString(),
    statusUrl: `/api/v1/workspaces/${job.workspaceId}/jobs/${job._id}`,
    allowedActions: job.kind === "video" && canCancelVideo(job, actor)
      ? isActiveVideoStatus(job.status) && !job.cancelRequested ? ["cancel"]
        : job.status === "failed" && job.retryable !== false && isCachedVideoJob(job) ? ["retry"] : [] : [],
    result: job.kind === "video" && job.status === "succeeded" && job.resultId ? { kind: "video", videoVersionId: job.resultId.toHexString() } : undefined,
  };
}
export function videoDTO(video: Video) {
  return {
    id: video._id.toHexString(), sha256: video.sha256, contentEpoch: video.contentEpoch,
    qualityReportId: video.governingQualityReportId.toHexString(), approved: Boolean(video.approved), createdAt: video.createdAt.toISOString(),
    ...video.evidence,
  };
}

export function reviewReady(report: Report) {
  return report.state === "passed" && ["format", "duration", "captions", "decode", "safe-area", "rights", "destination"].every(id =>
    report.checks.some(check => check.id === id && check.required && check.state === "passed"));
}

export function findStoryboardJob(db: Db, workspaceId: ObjectId, projectId: ObjectId, approved: { id: string; contentEpoch: number }) {
  return db.collection<Job>("jobs").findOne({ workspaceId, projectId, kind: "video",
    storyboardVersionId: new ObjectId(approved.id), contentEpoch: approved.contentEpoch }, { sort: { queuedAt: -1, _id: -1 } });
}

export async function releaseUnusedNarrationReservation(db: Db, jobId: ObjectId, session: ClientSession) {
  const result = await db.collection("usageCounters").deleteOne({ jobId, periodKey: localEntitlement, actual: 0 }, { session });
  return result.deletedCount === 1;
}

export async function projectDeletionPending(db: Db, workspaceId: ObjectId, projectId: ObjectId, session: ClientSession) {
  if (await db.collection("deletionJournal").findOne({ workspaceId, targetType: "project", targetId: projectId, state: "pending_purge" }, { session })) return true;
  return Boolean(await db.collection("jobs").findOne({ workspaceId, projectId, kind: { $in: ["delete", "project_delete"] },
    status: { $in: [...activeVideoStatuses, "held"] } }, { session }));
}

export function isCacheStoryboard(content: StoryboardContent) {
  return Array.isArray(content.scenes) && content.scenes.length > 0 && content.scenes.every(scene => scene?.narration === approvedScript);
}

export function isCachedVideoJob(job: Job) {
  return job.narrationMode === "cache" && Boolean(job.content && isCacheStoryboard(job.content));
}

async function approvedContent(db: Db, scope: { workspaceId: ObjectId; projectId: ObjectId }, storyboardVersionId: ObjectId, contentEpoch: number, session: ClientSession) {
  const version = await db.collection("storyboardVersions").findOne({ ...scope, _id: storyboardVersionId, contentEpoch }, { session });
  const approval = await db.collection("approvals").findOne({ ...scope, targetType: "storyboard", targetId: storyboardVersionId, contentEpoch },
    { session, sort: { createdAt: -1, _id: -1 } });
  if (!version || approval?.decision !== "approved" || approval.targetHash !== version.contentHash) throw new ApiError("INVALID_STATE");
  const content = storyboardContentSchema.parse(version.content);
  if (storyboardIssues(content).some(issue => issue.severity === "critical")) throw new ApiError("INVALID_STATE");
  return content;
}

export async function admitVideo(ctx: WorkspaceContext, projectId: ObjectId, input: z.infer<typeof generateSchema>, key: string) {
  const scope = { workspaceId: ctx.workspaceId, projectId };
  const filter = { _id: projectId, workspaceId: ctx.workspaceId, deletedAt: null };
  const jobs = ctx.db.collection<Job>("jobs");
  return ctx.db.client.withSession(session => session.withTransaction(async () => {
    await workspaceAuthority(ctx.db, ctx.user.id, ctx.workspaceId, session, ["owner", "admin", "editor"]);
    const projects = ctx.db.collection<Project>("projects");
    const project = await projects.findOne(filter, { session });
    if (!project) throw new ApiError("NOT_FOUND");
    if (await projectDeletionPending(ctx.db, ctx.workspaceId, projectId, session)) throw new ApiError("INVALID_STATE");
    const binding = await bind(ctx.db, session, `${ctx.workspaceId}/${projectId}`, ctx.user.id, "video.generate", key, input);
    if (binding.resultId) {
      const previous = await jobs.findOne({ ...scope, _id: binding.resultId, kind: "video" }, { session });
      if (!previous) throw new ApiError("NOT_FOUND");
      return jobDTO(previous, ctx);
    }
    const storyboardVersionId = new ObjectId(input.storyboardVersionId);
    if (project.activeGenerationJobId || project.status === "archived" || project.contentEpoch !== input.expectedContentEpoch
      || !project.currentStoryboardVersionId?.equals(storyboardVersionId)) throw new ApiError("INVALID_STATE");
    const content = await approvedContent(ctx.db, scope, storyboardVersionId, project.contentEpoch, session);
    // Live synthesis requires the one-shot provider dispatch and reconciliation gates.
    if (!isCacheStoryboard(content)) throw new ApiError("FEATURE_NOT_AVAILABLE");
    if (await jobs.findOne({ workspaceId: ctx.workspaceId, kind: "video", status: { $in: activeVideoStatuses } }, { session })) throw new ApiError("INVALID_STATE");
    const now = new Date();
    const _id = new ObjectId();
    const job: Job = { ...scope, _id, storyboardVersionId, contentEpoch: project.contentEpoch, kind: "video",
      actorId: ctx.user.id, content, narrationMode: "cache", status: "queued", cancelRequested: false, completedScenes: 0, attempt: 0, queuedAt: now, updatedAt: now, revision: 1 };
    await jobs.insertOne(job, { session });
    await projects.updateOne(filter, { $set: { status: "generating", activeGenerationJobId: _id, updatedAt: now }, $inc: { revision: 1 } }, { session });
    await binding.record(_id);
    return jobDTO(job, ctx);
  }, transaction));
}

export async function findScopedJob(ctx: WorkspaceContext, id: string) {
  const _id = new ObjectId(validate(objectIdSchema, id));
  const job = await ctx.db.collection<Job | DeleteJob>("jobs").findOne({ _id, workspaceId: ctx.workspaceId, kind: { $in: ["video", "delete", "project_delete"] } });
  if (!job) throw new ApiError("NOT_FOUND");
  if (job.kind !== "video" && !["owner", "admin"].includes(ctx.membership.role)) throw new ApiError("FORBIDDEN");
  if (job.kind === "video" && !await ctx.db.collection<Project>("projects").findOne({ _id: job.projectId, workspaceId: ctx.workspaceId, deletedAt: null })) {
    throw new ApiError("NOT_FOUND");
  }
  return job;
}

export async function cancelVideo(ctx: WorkspaceContext, id: string, revision: number, key: string) {
  return ctx.db.client.withSession(session => session.withTransaction(async () => {
    const { membership } = await workspaceAuthority(ctx.db, ctx.user.id, ctx.workspaceId, session, videoCancelRoles);
    const jobs = ctx.db.collection<Job>("jobs");
    const filter = { _id: new ObjectId(validate(objectIdSchema, id)), workspaceId: ctx.workspaceId, kind: "video" as const };
    const job = await jobs.findOne(filter, { session });
    if (!job) throw new ApiError("NOT_FOUND");
    const projects = ctx.db.collection<Project>("projects");
    const projectFilter = { _id: job.projectId, workspaceId: ctx.workspaceId, deletedAt: null };
    if (!await projects.findOne(projectFilter, { session })) throw new ApiError("NOT_FOUND");
    const actor = { user: ctx.user, membership };
    if (!canCancelVideo(job, actor)) throw new ApiError("FORBIDDEN");
    const binding = await bind(ctx.db, session, `${ctx.workspaceId}/${job._id}`, ctx.user.id, "video.cancel", key, { revision });
    if (binding.resultId) return jobDTO(job, actor);
    if (job.revision !== revision) throw new ApiError("REVISION_CONFLICT", { currentRevision: job.revision });
    if (job.cancelRequested || !isActiveVideoStatus(job.status)) throw new ApiError("INVALID_STATE");
    const now = new Date();
    const terminal = job.status !== "running";
    const permit = terminal ? await ctx.db.collection("usageCounters").findOne({
      jobId: job._id, periodKey: localEntitlement,
    }, { session }) : null;
    const uncertain = terminal && (permit ? permit.actual !== 0 : job.narrationMode !== "cache");
    const updated = await jobs.findOneAndUpdate(filter, {
      $set: {
        cancelRequested: true, updatedAt: now,
        ...(terminal ? { status: uncertain ? "held" : "cancelled" } : {}),
        ...(uncertain ? { reasonCode: "PROVIDER_CHARGE_UNCERTAIN", retryable: false } : {}),
      }, $inc: { revision: 1 },
    }, { session, returnDocument: "after" });
    if (terminal) {
      await releaseUnusedNarrationReservation(ctx.db, job._id, session);
      await projects.updateOne({ ...projectFilter, activeGenerationJobId: job._id },
        { $unset: { activeGenerationJobId: "" }, $set: { status: "storyboard_ready", updatedAt: now }, $inc: { revision: 1 } }, { session });
    }
    await binding.record(job._id);
    return jobDTO(updated!, actor);
  }, transaction));
}

export async function retryVideo(ctx: WorkspaceContext, id: string, revision: number, key: string) {
  const _id = new ObjectId(validate(objectIdSchema, id));
  const jobs = ctx.db.collection<Job>("jobs");
  return ctx.db.client.withSession(session => session.withTransaction(async () => {
    const { membership } = await workspaceAuthority(ctx.db, ctx.user.id, ctx.workspaceId, session, videoCancelRoles);
    const jobFilter = { _id, workspaceId: ctx.workspaceId, kind: "video" as const };
    const job = await jobs.findOne(jobFilter, { session });
    if (!job) throw new ApiError("NOT_FOUND");
    const projects = ctx.db.collection<Project>("projects");
    const projectFilter = { _id: job.projectId, workspaceId: ctx.workspaceId, deletedAt: null };
    const project = await projects.findOne(projectFilter, { session });
    if (!project) throw new ApiError("NOT_FOUND");
    if (await projectDeletionPending(ctx.db, ctx.workspaceId, job.projectId, session)) throw new ApiError("INVALID_STATE");
    const actor = { user: ctx.user, membership };
    if (!canCancelVideo(job, actor)) throw new ApiError("FORBIDDEN");
    const binding = await bind(ctx.db, session, `${ctx.workspaceId}/${_id}`, ctx.user.id, "video.retry", key, { revision });
    if (binding.resultId) return jobDTO(job, actor);
    if (job.revision !== revision) throw new ApiError("REVISION_CONFLICT", { currentRevision: job.revision });
    if (job.status !== "failed" || job.retryable === false || !isCachedVideoJob(job) || project.status === "archived"
      || project.activeGenerationJobId || project.contentEpoch !== job.contentEpoch
      || !project.currentStoryboardVersionId?.equals(job.storyboardVersionId)) throw new ApiError("INVALID_STATE");
    const content = await approvedContent(ctx.db, { workspaceId: ctx.workspaceId, projectId: job.projectId }, job.storyboardVersionId, job.contentEpoch, session);
    if (hash(JSON.stringify(content)) !== hash(JSON.stringify(job.content))
      || await jobs.findOne({ workspaceId: ctx.workspaceId, kind: "video", status: { $in: activeVideoStatuses } }, { session })) throw new ApiError("INVALID_STATE");
    const now = new Date();
    if (await ctx.db.collection("usageCounters").findOne({ jobId: _id, periodKey: localEntitlement, actual: { $ne: 0 } }, { session })) {
      throw new ApiError("INVALID_STATE");
    }
    const updated = await jobs.findOneAndUpdate(jobFilter, {
      $set: { status: "claimable", actorId: ctx.user.id, cancelRequested: false, completedScenes: 0, recoveries: 0, queuedAt: now, updatedAt: now },
      $unset: { stage: "", leaseExpiresAt: "", reasonCode: "", retryable: "" }, $inc: { revision: 1 },
    }, { session, returnDocument: "after" });
    await projects.updateOne(projectFilter, { $set: { status: "generating", activeGenerationJobId: _id, updatedAt: now }, $inc: { revision: 1 } }, { session });
    await binding.record(_id);
    return jobDTO(updated!, actor);
  }, transaction));
}

export async function findVideo(ctx: WorkspaceContext, projectId: ObjectId, id: string) {
  const scope = { workspaceId: ctx.workspaceId, projectId };
  const project = await ctx.db.collection<Project>("projects").findOne({ workspaceId: ctx.workspaceId, _id: projectId, deletedAt: null });
  const video = await ctx.db.collection<Video>("videoVersions").findOne({ ...scope, _id: new ObjectId(validate(objectIdSchema, id)) });
  if (!project || !video) throw new ApiError("NOT_FOUND");
  const report = await ctx.db.collection<Report>("qualityReports").findOne({ ...scope, _id: video.governingQualityReportId, videoVersionId: video._id });
  if (!report) throw new ApiError("NOT_FOUND");
  return { video, report };
}

export async function approveVideo(ctx: WorkspaceContext, projectId: ObjectId, videoId: string, input: z.infer<typeof finalApprovalSchema>, key: string) {
  const targetId = new ObjectId(validate(objectIdSchema, videoId));
  const scope = { workspaceId: ctx.workspaceId, projectId };
  return ctx.db.client.withSession(session => session.withTransaction(async () => {
    await workspaceAuthority(ctx.db, ctx.user.id, ctx.workspaceId, session, ["owner", "admin", "reviewer"]);
    const projects = ctx.db.collection<Project>("projects");
    const project = await projects.findOne({ workspaceId: ctx.workspaceId, _id: projectId, deletedAt: null }, { session });
    if (!project) throw new ApiError("NOT_FOUND");
    const binding = await bind(ctx.db, session, `${ctx.workspaceId}/${projectId}/${targetId}`, ctx.user.id, "video.approval", key, input);
    const approvals = ctx.db.collection("approvals");
    if (binding.resultId) {
      const previous = await approvals.findOne({ ...scope, _id: binding.resultId }, { session });
      if (!previous) throw new ApiError("NOT_FOUND");
      return { id: previous._id.toHexString(), decision: previous.decision };
    }
    const videos = ctx.db.collection<Video>("videoVersions");
    const video = await videos.findOne({ ...scope, _id: targetId }, { session });
    const report = await ctx.db.collection<Report>("qualityReports").findOne({ ...scope, videoVersionId: targetId, _id: video?.governingQualityReportId }, { session });
    if (!video || !report) throw new ApiError("NOT_FOUND");
    if (!project.latestVideoVersionId?.equals(targetId) || project.activeGenerationJobId || project.status === "archived"
      || project.contentEpoch !== video.contentEpoch || input.expectedContentEpoch !== video.contentEpoch
      || input.expectedVideoHash !== video.sha256 || input.qualityReportId !== report._id.toHexString() || input.qualityReportHash !== report.hash
      || input.expectedQaRevision !== report.qaRevision || input.acknowledgedWarningIds.length || !reviewReady(report)) throw new ApiError("INVALID_STATE");
    const _id = new ObjectId();
    const now = new Date();
    await approvals.insertOne({ ...scope, _id, targetType: "video", targetId, targetHash: video.sha256, contentEpoch: video.contentEpoch,
      qaRevision: report.qaRevision, governingQualityReportId: report._id, qualityReportHash: report.hash, actorId: ctx.user.id, createdAt: now,
      decision: input.decision, reason: input.reason, acknowledgedWarningIds: [] }, { session });
    await videos.updateOne({ ...scope, _id: targetId }, { $set: { approved: input.decision === "approved" } }, { session });
    await projects.updateOne({ workspaceId: ctx.workspaceId, _id: projectId }, {
      $set: { status: input.decision === "approved" ? "approved" : "review_required", updatedAt: now }, $inc: { revision: 1 },
    }, { session });
    await binding.record(_id);
    return { id: _id.toHexString(), decision: input.decision };
  }, transaction));
}

export function qualityDigest(evidence: Evidence, ids: string[]) { return hash(JSON.stringify({ evidence, ids })); }
