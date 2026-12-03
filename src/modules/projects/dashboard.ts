import type { WorkspaceContext } from "../identity/workspace.ts";
import { jobDTO, type Job } from "../rendering/jobs.ts";
import { listProjects } from "./library.ts";

export async function readDashboard(ctx: WorkspaceContext) {
  const scope = { workspaceId: ctx.workspaceId };
  const posts = ctx.db.collection("publishRecords");
  const scheduled = { ...scope, status: "scheduled" };
  const [{ data }, groups, active, upcoming, scheduledCount, published] = await Promise.all([
    listProjects(ctx, new URLSearchParams({ limit: "10" })),
    ctx.db.collection("projects").aggregate<{ _id: string; total: number }>([
      { $match: { ...scope, deletedAt: null } },
      { $group: { _id: "$status", total: { $sum: 1 } } },
    ]).toArray(),
    ctx.db.collection<Job>("jobs").find({ ...scope, status: { $in: ["queued", "running", "held"] } }).sort({ queuedAt: -1 }).limit(10).toArray(),
    posts.find(scheduled, { projection: { status: 1, scheduledAt: 1, "metadata.caption": 1 } }).sort({ scheduledAt: 1 }).limit(10).toArray(),
    posts.countDocuments(scheduled),
    posts.countDocuments({ ...scope, status: "published" }),
  ]);
  const totals = Object.fromEntries(groups.map(group => [group._id, group.total]));
  return {
    counts: { draft: (totals.draft ?? 0) + (totals.storyboard_ready ?? 0), processing: totals.generating ?? 0,
      ready: (totals.review_required ?? 0) + (totals.approved ?? 0), scheduled: scheduledCount, published },
    recentProjects: data, activeJobs: active.map(jobDTO),
    upcomingPosts: upcoming.map(post => ({ id: post._id.toHexString(), status: post.status,
      scheduledAt: post.scheduledAt instanceof Date ? post.scheduledAt.toISOString() : null, caption: post.metadata?.caption as string | undefined })),
    connections: [],
  };
}
