import { ObjectId, type ClientSession } from "mongodb";
import { z } from "zod";
import { ApiError, validate } from "../../shared/api.ts";
import { objectIdSchema, revisionSchema } from "../../shared/validation.ts";
import { storyboardContentSchema, storyboardIssues, type StoryboardContent, type StoryboardIssue } from "../../shared/storyboard.ts";
import { meta, workspaceAuthority, type WorkspaceContext } from "../identity/workspace.ts";
import { bind, hash } from "./binding.ts";
import { type Project } from "./repository.ts";
import { holdPendingPublications } from "./publications.ts";
import { geminiModel, geminiStyle, geminiVoices } from "../../narration/gemini.mjs";

type Draft = { workspaceId: ObjectId; projectId: ObjectId; revision: number; content: StoryboardContent; lastEditedBy: string; validationState: string; issues: StoryboardIssue[]; updatedAt: Date; baseVersionId?: ObjectId };
type Version = { _id: ObjectId; workspaceId: ObjectId; projectId: ObjectId; sourceDraftRevision: number; versionNo: number; contentEpoch: number; contentHash: string; content: StoryboardContent; authorId: string; origin: "manual"; createdAt: Date; parentVersionId?: ObjectId };
type Approval = { _id: ObjectId; workspaceId: ObjectId; projectId: ObjectId; targetType: "storyboard"; targetId: ObjectId; targetHash: string; contentEpoch: number; decision: "approved" | "rejected"; actorId: string; createdAt: Date; reason?: string };

export const saveStoryboardSchema = z.strictObject({ content: storyboardContentSchema });
export const snapshotSchema = z.strictObject({ draftRevision: revisionSchema });
export const storyboardApprovalSchema = z.strictObject({
  expectedContentEpoch: revisionSchema, decision: z.enum(["approved", "rejected"]), reason: z.string().trim().max(400).optional(),
});

const writeConcern = { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } } as const;

export function storyboard(ctx: WorkspaceContext, id: string) {
  const projectId = new ObjectId(validate(objectIdSchema, id));
  const scope = { workspaceId: ctx.workspaceId, projectId };
  const projectFilter = { _id: projectId, workspaceId: ctx.workspaceId, deletedAt: null };
  const projects = ctx.db.collection<Project>("projects");
  const drafts = ctx.db.collection<Draft>("storyboardDrafts");
  const versions = ctx.db.collection<Version>("storyboardVersions");
  const approvals = ctx.db.collection<Approval>("approvals");
  const writers = ["owner", "admin", "editor"];
  const reviewers = ["owner", "admin", "reviewer"];
  const draftDTO = ({ content, revision, validationState, issues, updatedAt, baseVersionId }: Draft) =>
    ({ content, revision, validationState, issues, updatedAt: updatedAt.toISOString(), baseVersionId: baseVersionId?.toHexString() });
  const versionDTO = (version: Version) => ({
    id: version._id.toHexString(), versionNo: version.versionNo, sourceDraftRevision: version.sourceDraftRevision,
    parentVersionId: version.parentVersionId?.toHexString(), contentEpoch: version.contentEpoch, contentHash: version.contentHash,
    content: version.content, authorId: version.authorId, origin: version.origin, createdAt: version.createdAt.toISOString(),
  });
  const approvalDTO = (approval: Approval) => ({ id: approval._id.toHexString(), targetType: approval.targetType,
    targetId: approval.targetId.toHexString(), targetHash: approval.targetHash, contentEpoch: approval.contentEpoch,
    decision: approval.decision, actorId: approval.actorId, createdAt: approval.createdAt.toISOString() });

  async function project(session?: ClientSession) {
    const result = await projects.findOne(projectFilter, { session });
    if (!result) throw new ApiError("NOT_FOUND");
    return result;
  }

  function write<T>(roles: string[], action: (session: ClientSession, current: Project) => Promise<T>) {
    return ctx.db.client.withSession(session => session.withTransaction(async () => {
      await workspaceAuthority(ctx.db, ctx.user.id, ctx.workspaceId, session, roles);
      const current = await project(session);
      if (current.status === "archived" || current.activeGenerationJobId) throw new ApiError("INVALID_STATE");
      return action(session, current);
    }, writeConcern));
  }

  return {
    async get() {
      await project();
      const draft = await drafts.findOne(scope);
      if (!draft) throw new ApiError("NOT_FOUND");
      return draftDTO(draft);
    },
    async save(expected: number, submitted: StoryboardContent) {
      return write(writers, async (session, current) => {
        const previous = await drafts.findOne(scope, { session });
        const revision = previous?.revision ?? current.draftRevision;
        if (expected !== revision) throw new ApiError("REVISION_CONFLICT", { currentRevision: revision });
        const { settings } = current;
        if (submitted.durationSec !== settings.durationSec || submitted.voice.key !== settings.voiceKey) throw new ApiError("VALIDATION_FAILED");
        const voice = geminiVoices[settings.voiceKey.endsWith("_female") ? "female" : "male"].id;
        const content = { ...submitted, voice: { key: settings.voiceKey, settingsHash: hash(JSON.stringify([geminiModel, voice, geminiStyle])) } };
        if (previous && hash(JSON.stringify(previous.content)) === hash(JSON.stringify(content))) return draftDTO(previous);
        const issues = storyboardIssues(content);
        const updatedAt = new Date();
        const draft = { ...scope, content, revision: revision + 1, lastEditedBy: ctx.user.id,
          validationState: issues.some(issue => issue.severity === "critical") ? "invalid" : "valid", issues, updatedAt };
        await drafts.updateOne(scope, { $set: draft, $setOnInsert: { createdAt: updatedAt, schemaVersion: 1 } }, { session, upsert: true });
        await projects.updateOne(projectFilter, { $set: { status: "draft", draftRevision: draft.revision, updatedAt },
          $inc: { revision: 1, contentEpoch: 1 } }, { session });
        await holdPendingPublications(ctx.db, ctx.workspaceId, projectId, session, updatedAt);
        return draftDTO(draft);
      });
    },
    async validate(revision: number) {
      const draft = await this.get();
      if (draft.revision !== revision) throw new ApiError("REVISION_CONFLICT", { currentRevision: draft.revision });
      const issues = storyboardIssues(draft.content);
      return { valid: !issues.some(issue => issue.severity === "critical"), issues };
    },
    async versions() {
      await project();
      const snapshots = await versions.find(scope).sort({ versionNo: -1 }).limit(20).toArray();
      return snapshots.map(versionDTO);
    },
    async version(id: string) {
      await project();
      const snapshot = await versions.findOne({ ...scope, _id: new ObjectId(validate(objectIdSchema, id)) });
      if (!snapshot) throw new ApiError("NOT_FOUND");
      return versionDTO(snapshot);
    },
    async restore(id: string, expected: number, key: string) {
      const targetId = new ObjectId(validate(objectIdSchema, id));
      return write(writers, async (session, current) => {
        const binding = await bind(ctx.db, session, `${ctx.workspaceId}/${projectId}/${targetId}`, ctx.user.id, "storyboard.restore", key, { expected });
        const previous = await drafts.findOne(scope, { session });
        if (binding.resultId && previous) return draftDTO(previous);
        const revision = previous?.revision ?? current.draftRevision;
        if (revision !== expected) throw new ApiError("REVISION_CONFLICT", { currentRevision: revision });
        const snapshot = await versions.findOne({ ...scope, _id: targetId }, { session });
        if (!snapshot) throw new ApiError("NOT_FOUND");
        const issues = storyboardIssues(snapshot.content);
        const updatedAt = new Date();
        const draft = { ...scope, revision: revision + 1, content: snapshot.content, baseVersionId: targetId, lastEditedBy: ctx.user.id,
          validationState: issues.some(issue => issue.severity === "critical") ? "invalid" : "valid", issues, updatedAt };
        const stored = await drafts.updateOne(scope, { $set: draft, $setOnInsert: { createdAt: updatedAt, schemaVersion: 1 } }, { session, upsert: true });
        await projects.updateOne(projectFilter, { $set: { status: "draft", draftRevision: draft.revision, updatedAt,
          settings: { ...current.settings, durationSec: snapshot.content.durationSec, voiceKey: snapshot.content.voice.key } },
          $inc: { revision: 1, contentEpoch: 1 } }, { session });
        await holdPendingPublications(ctx.db, ctx.workspaceId, projectId, session, updatedAt);
        const draftId = stored.upsertedId ?? previous?._id;
        if (!draftId) throw new ApiError("INTERNAL_ERROR");
        await binding.record(draftId);
        return draftDTO(draft);
      });
    },
    async snapshot(revision: number, key: string) {
      return write(writers, async (session, current) => {
        const binding = await bind(ctx.db, session, `${ctx.workspaceId}/${projectId}`, ctx.user.id, "storyboard.snapshot", key, { revision });
        if (binding.resultId) {
          const existing = await versions.findOne({ ...scope, _id: binding.resultId }, { session });
          if (!existing) throw new ApiError("NOT_FOUND");
          return versionDTO(existing);
        }
        const draft = await drafts.findOne(scope, { session });
        if (!draft) throw new ApiError("NOT_FOUND");
        if (draft.revision !== revision) throw new ApiError("REVISION_CONFLICT", { currentRevision: draft.revision });
        if (storyboardIssues(draft.content).some(issue => issue.severity === "critical")) throw new ApiError("INVALID_STATE");
        const contentHash = hash(JSON.stringify(draft.content));
        if (current.currentStoryboardVersionId) {
          const existing = await versions.findOne({ ...scope, _id: current.currentStoryboardVersionId,
            contentEpoch: current.contentEpoch, contentHash }, { session });
          if (existing) {
            await binding.record(existing._id);
            return versionDTO(existing);
          }
        }
        const parent = await versions.findOne(scope, { session, sort: { versionNo: -1 } });
        const now = new Date();
        const version: Version = { ...scope, _id: new ObjectId(), versionNo: (parent?.versionNo ?? 0) + 1,
          sourceDraftRevision: revision, parentVersionId: parent?._id, contentEpoch: current.contentEpoch,
          content: draft.content, contentHash, authorId: ctx.user.id, createdAt: now, origin: "manual" };
        await versions.insertOne(version, { session });
        await projects.updateOne(projectFilter, { $set: { currentStoryboardVersionId: version._id, status: "storyboard_ready",
          updatedAt: now }, $inc: { revision: 1 } }, { session });
        await binding.record(version._id);
        return versionDTO(version);
      });
    },
    async approve(versionId: string, input: z.infer<typeof storyboardApprovalSchema>, key: string) {
      const targetId = new ObjectId(validate(objectIdSchema, versionId));
      return write(reviewers, async (session, current) => {
        const binding = await bind(ctx.db, session, `${ctx.workspaceId}/${projectId}/${targetId}`, ctx.user.id, "storyboard.approval", key, input);
        if (binding.resultId) {
          const existing = await approvals.findOne({ ...scope, _id: binding.resultId }, { session });
          if (!existing) throw new ApiError("NOT_FOUND");
          return approvalDTO(existing);
        }
        const version = await versions.findOne({ ...scope, _id: targetId }, { session });
        if (!version) throw new ApiError("NOT_FOUND");
        if (!current.currentStoryboardVersionId?.equals(targetId) || version.contentEpoch !== current.contentEpoch
          || input.expectedContentEpoch !== current.contentEpoch) throw new ApiError("INVALID_STATE");
        const approval: Approval = { ...scope, _id: new ObjectId(), targetType: "storyboard", targetId, targetHash: version.contentHash,
          contentEpoch: version.contentEpoch, decision: input.decision, reason: input.reason, actorId: ctx.user.id, createdAt: new Date() };
        await approvals.insertOne(approval, { session });
        await binding.record(approval._id);
        return approvalDTO(approval);
      });
    },
    async current() {
      const current = await project();
      if (!current.currentStoryboardVersionId) return null;
      const version = await versions.findOne({ ...scope, _id: current.currentStoryboardVersionId, contentEpoch: current.contentEpoch });
      if (!version) return null;
      const approval = await approvals.findOne({ ...scope, targetType: "storyboard", targetId: version._id, contentEpoch: current.contentEpoch },
        { sort: { createdAt: -1, _id: -1 } });
      return { version: versionDTO(version), approval: approval ? approvalDTO(approval) : null };
    },
  };
}
