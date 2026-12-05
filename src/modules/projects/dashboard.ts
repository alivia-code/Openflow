import type { WorkspaceContext } from "../identity/workspace.ts";
import { activeVideoStatuses, jobDTO, type Job, type Video } from "../rendering/jobs.ts";
import { listProjects } from "./library.ts";
import { visibleProjectStages } from "./repository.ts";

export async function readDashboard(ctx: WorkspaceContext) {
  const scope = { workspaceId: ctx.workspaceId };
  const posts = ctx.db.collection("publishRecords");
  const scheduled = { ...scope, status: "scheduled" };
  const [{ data }, groups, active, [pending], published, connections, rendersUsed] = await Promise.all([
    listProjects(ctx, new URLSearchParams({ limit: "10" })),
    ctx.db.collection("projects").aggregate<{ _id: string; total: number }>([
      { $match: { ...scope, deletedAt: null } },
      { $group: { _id: "$status", total: { $sum: 1 } } },
    ]).toArray(),
    ctx.db.collection<Job>("jobs").aggregate<Job>([
      { $match: { ...scope, kind: "video", status: { $in: [...activeVideoStatuses, "held"] } } },
      ...visibleProjectStages(ctx.workspaceId),
      { $sort: { queuedAt: -1, _id: -1 } },
      { $limit: 10 },
    ]).toArray(),
    posts.aggregate<{ upcoming: { _id: Job["_id"]; status: string; scheduledAt?: Date; metadata?: { caption?: string } }[]; count: { total: number }[] }>([
      { $match: scheduled },
      ...visibleProjectStages(ctx.workspaceId),
      { $facet: {
        upcoming: [{ $sort: { scheduledAt: 1, _id: 1 } }, { $limit: 10 }, { $project: { status: 1, scheduledAt: 1, "metadata.caption": 1 } }],
        count: [{ $count: "total" }],
      } },
    ]).toArray(),
    posts.countDocuments({ ...scope, status: "published" }),
    ctx.db.collection("socialConnections").find({ ...scope, deletedAt: null }, {
      projection: { platform: 1, status: 1, accountLabel: 1, updatedAt: 1 },
    }).limit(10).toArray(),
    ctx.db.collection<Video>("videoVersions").countDocuments({ ...scope, kind: "video" }),
  ]);
  const totals = Object.fromEntries(groups.map(group => [group._id, group.total]));
  return {
    counts: { draft: (totals.draft ?? 0) + (totals.storyboard_ready ?? 0), processing: totals.generating ?? 0,
      ready: (totals.review_required ?? 0) + (totals.approved ?? 0), scheduled: pending?.count[0]?.total ?? 0, published },
    recentProjects: data, activeJobs: active.map(job => jobDTO(job, ctx)),
    upcomingPosts: (pending?.upcoming ?? []).map(post => ({ id: post._id.toHexString(), status: post.status,
      scheduledAt: post.scheduledAt instanceof Date ? post.scheduledAt.toISOString() : null, caption: post.metadata?.caption })),
    connections: connections.map(conn => ({
      id: conn._id.toHexString(),
      platform: typeof conn.platform === "string" ? conn.platform : "instagram",
      status: typeof conn.status === "string" ? conn.status : "disconnected",
      accountLabel: typeof conn.accountLabel === "string" ? conn.accountLabel : undefined,
    })),
    usage: { rendersUsed },
  };
}
