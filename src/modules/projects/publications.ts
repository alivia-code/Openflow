import type { ClientSession, Db, ObjectId } from "mongodb";

export async function holdPendingPublications(db: Db, workspaceId: ObjectId, projectId: ObjectId, session: ClientSession, now: Date) {
  await db.collection("publishRecords").updateMany({ workspaceId, projectId, status: { $in: ["scheduled", "ready"] } }, {
    $set: { status: "held", reasonCode: "APPROVAL_STALE", updatedAt: now },
    $inc: { revision: 1 },
  }, { session });
}
