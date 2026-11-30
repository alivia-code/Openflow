import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../src/app/api/v1/health/route.ts";

test("public liveness returns only status with a fresh request ID and no caching", async () => {
  const first = GET();
  const second = GET();
  const requestId = first.headers.get("x-request-id");

  assert.equal(first.status, 200);
  assert.equal(first.headers.get("cache-control"), "no-store");
  assert.match(requestId, /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i);
  assert.notEqual(second.headers.get("x-request-id"), requestId);
  assert.deepEqual(await first.json(), { success: true, data: { status: "ok" } });
});
