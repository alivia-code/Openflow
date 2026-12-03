import { createHash } from "node:crypto";
import type { ClientSession, Db, ObjectId } from "mongodb";
import { ApiError } from "../../shared/api.ts";

export function hash(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

export function idempotencyKey(request: Request) {
  const key = request.headers.get("idempotency-key");
  if (!key || !/^[A-Za-z0-9_-]{16,128}$/.test(key)) throw new ApiError("INVALID_REQUEST");
  return key;
}

export async function bind(db: Db, session: ClientSession, scopeKey: string, actorId: string, operation: string, key: string, input: unknown) {
  const store = db.collection<{ scopeKey: string; actorId: string; operation: string; clientKeyHash: string; requestHash: string; resultId: ObjectId; createdAt: Date }>("requestBindings");
  const selector = { scopeKey, actorId, operation, clientKeyHash: hash(key) };
  const requestHash = hash(JSON.stringify(input));
  const record = await store.findOne(selector, { session });
  if (record && record.requestHash !== requestHash) throw new ApiError("IDEMPOTENCY_KEY_REUSED");
  return {
    resultId: record?.resultId,
    async record(resultId: ObjectId) {
      await store.insertOne({ ...selector, requestHash, resultId, createdAt: new Date() }, { session });
    },
  };
}
