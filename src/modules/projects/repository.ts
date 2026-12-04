import { ObjectId, type ClientSession, type Db, type Filter } from "mongodb";
import { ApiError, validate } from "../../shared/api.ts";
import { createProjectSchema, objectIdSchema, patchProjectSchema, projectSettingsSchema, projectStatuses, revisionSchema, userIdSchema, workspaceDefaultsSchema } from "../../shared/validation.ts";
import type { z } from "zod";
import { bind, hash } from "./binding.ts";
import { geminiModel, geminiStyle, geminiVoices } from "../../narration/gemini.mjs";
import { storyboardContentSchema, storyboardIssues } from "../../shared/storyboard.ts";
import { holdPendingPublications } from "./publications.ts";

type Settings = z.infer<typeof projectSettingsSchema>;
export type Project = {
  _id: ObjectId;
  workspaceId: ObjectId;
  createdBy: string;
  title: string;
  brief: string;
  status: typeof projectStatuses[number];
  settings: Settings;
  revision: number;
  draftRevision: number;
  contentEpoch: number;
  schemaVersion: 1;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;
  archivedAt?: Date;
  currentStoryboardVersionId?: ObjectId;
  latestVideoVersionId?: ObjectId;
  activeGenerationJobId?: ObjectId;
  seriesIdeaId?: ObjectId;
};

export function visibleProjectStages(workspaceId: ObjectId) {
  return [
    { $lookup: { from: "projects", localField: "projectId", foreignField: "_id", as: "visibleProject",
      pipeline: [{ $match: { workspaceId, deletedAt: null } }, { $project: { _id: 1 } }] } },
    { $match: { "visibleProject.0": { $exists: true } } },
  ];
}

export function detail(project: Project) {
  return {
    id: project._id.toHexString(), title: project.title, brief: project.brief,
    status: project.status, settings: projectSettingsSchema.parse(project.settings),
    revision: project.revision, draftRevision: project.draftRevision, contentEpoch: project.contentEpoch,
    createdAt: project.createdAt.toISOString(), updatedAt: project.updatedAt.toISOString(),
    archivedAt: project.archivedAt?.toISOString(),
    currentStoryboardVersionId: project.currentStoryboardVersionId?.toHexString(),
    latestVideoVersionId: project.latestVideoVersionId?.toHexString(),
    activeGenerationJobId: project.activeGenerationJobId?.toHexString(),
  };
}

// The actor is derived from a trusted session by future callers, never from a request body.
export function projectRepository(db: Db, scope: { workspaceId: string; actorId: string }) {
  const workspaceId = new ObjectId(validate(objectIdSchema, scope.workspaceId));
  const actorId = validate(userIdSchema, scope.actorId);
  const projects = db.collection<Project>("projects");
  const accessRecords = db.collection("userAccess");
  const workspaces = db.collection("workspaces");
  const memberships = db.collection("memberships");
  const visible = (id: string): Filter<Project> => ({
    _id: new ObjectId(validate(objectIdSchema, id)), workspaceId, deletedAt: null,
  });

  async function authorized<T>(write: boolean, action: (session: ClientSession, defaults: unknown) => Promise<T>) {
    return db.client.withSession(session => session.withTransaction(async () => {
      const access = await accessRecords.findOne({ userId: actorId }, { session });
      if (!access) throw new ApiError("FORBIDDEN");
      if (access.status === "pending") throw new ApiError("ACCESS_PENDING");
      if (access.status === "disabled") throw new ApiError("ACCESS_DISABLED");
      if (access.status !== "approved") throw new ApiError("FORBIDDEN");
      const workspace = await workspaces.findOne({ _id: workspaceId, status: "active", deletedAt: null }, { session });
      const membership = await memberships.findOne({ workspaceId, userId: actorId, status: "active" }, { session });
      if (!workspace || !membership) throw new ApiError("NOT_FOUND");
      if (write) {
        if (!["owner", "admin", "editor"].includes(membership.role)) throw new ApiError("FORBIDDEN");
        // Write the authority records in a fixed order so concurrent revocation
        // causes a write conflict and the transaction retries authorization.
        const projectWriteFence = new ObjectId();
        await accessRecords.updateOne({ _id: access._id }, { $set: { projectWriteFence } }, { session });
        await workspaces.updateOne({ _id: workspace._id }, { $set: { projectWriteFence } }, { session });
        await memberships.updateOne({ _id: membership._id, workspaceId }, { $set: { projectWriteFence } }, { session });
      }
      return action(session, workspace.defaults);
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } }));
  }

  async function find(id: string, session: ClientSession) {
    const project = await projects.findOne(visible(id), { session });
    if (!project) throw new ApiError("NOT_FOUND");
    return project;
  }

  return {
    async create(input: unknown, clientKey?: string) {
      const { title, brief, settings } = validate(createProjectSchema, input);
      return authorized(true, async (session, workspaceDefaults) => {
        const binding = clientKey ? await bind(db, session, scope.workspaceId, actorId, "project.create", clientKey, { title, brief, settings }) : undefined;
        if (binding?.resultId) return detail(await find(binding.resultId.toHexString(), session));
        const { language, ...defaults } = workspaceDefaultsSchema.parse(workspaceDefaults);
        const now = new Date();
        const project: Project = {
          _id: new ObjectId(), workspaceId, createdBy: actorId, title, brief, status: "draft",
          settings: projectSettingsSchema.parse({ ...defaults, locale: language, ...settings }),
          revision: 1, draftRevision: 1, contentEpoch: 1, schemaVersion: 1, createdAt: now, updatedAt: now,
        };
        await projects.insertOne(project, { session });
        await binding?.record(project._id);
        return detail(project);
      });
    },
    get(id: string) { return authorized(false, async session => detail(await find(id, session))); },
    async updateDraft(id: string, expected: number, input: unknown) {
      const revision = validate(revisionSchema, expected);
      const { settings, ...patch } = validate(patchProjectSchema, input);
      return authorized(true, async session => {
        const current = await find(id, session);
        if (current.revision !== revision) throw new ApiError("REVISION_CONFLICT", { currentRevision: current.revision });
        if (current.status === "archived" || current.activeGenerationJobId) throw new ApiError("INVALID_STATE");
        const nextSettings = projectSettingsSchema.parse({ ...current.settings, ...settings });
        const settingsChanged = Object.entries(nextSettings).some(([key, value]) => current.settings[key as keyof Settings] !== value);
        const changed = (patch.brief !== undefined && patch.brief !== current.brief)
          || settingsChanged;
        if (!changed && (patch.title === undefined || patch.title === current.title)) return detail(current);
        const updatedAt = new Date();
        let draftRevision = current.draftRevision;
        if (settingsChanged) {
          const drafts = db.collection("storyboardDrafts");
          const scope = { workspaceId, projectId: current._id };
          const previous = await drafts.findOne(scope, { session });
          if (previous) {
            const narration = geminiVoices[nextSettings.voiceKey.endsWith("_female") ? "female" : "male"].id;
            const content = storyboardContentSchema.parse({ ...previous.content, durationSec: nextSettings.durationSec,
              voice: { key: nextSettings.voiceKey, settingsHash: hash(JSON.stringify([geminiModel, narration, geminiStyle])) } });
            const issues = storyboardIssues(content);
            draftRevision = previous.revision + 1;
            await drafts.updateOne(scope, { $set: { content, lastEditedBy: actorId, updatedAt, revision: draftRevision, issues,
              validationState: issues.some(issue => issue.severity === "critical") ? "invalid" : "valid" } }, { session });
          }
        }
        const project = await projects.findOneAndUpdate({ ...visible(id), revision }, {
          $set: { ...patch, settings: nextSettings, draftRevision, updatedAt, ...(changed ? { status: "draft" as const } : {}) },
          $inc: { revision: 1, contentEpoch: changed ? 1 : 0 },
        }, { returnDocument: "after", session });
        if (!project) throw new ApiError("INVALID_STATE");
        if (changed) await holdPendingPublications(db, workspaceId, current._id, session, updatedAt);
        return detail(project);
      });
    },
    // Deletion belongs to the future journaled admission flow.
  };
}
