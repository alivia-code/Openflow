import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { serveMp4 } from "../src/modules/rendering/media.ts";

test("serves ranges only from bytes that match the recorded render identity", async () => {
  const cache = resolve(".cache");
  await mkdir(cache, { recursive: true });
  const folder = await mkdtemp(join(cache, "media-integrity-"));
  const file = join(folder, "fixture.mp4");
  const sample = Buffer.from("test-render-bytes");
  const options = { filename: "fixture.mp4", expectedLength: sample.length, expectedHash: createHash("sha256").update(sample).digest("hex") };
  try {
    await writeFile(file, sample);
    const range = await serveMp4(new Request("http://localhost/media", { headers: { Range: "bytes=0-3" } }), file, options);
    assert.equal(range.status, 206);
    assert.equal(await range.text(), "test");
    const full = await serveMp4(new Request("http://localhost/media"), file, { ...options, download: true });
    assert.equal(full.status, 200);
    assert.equal(full.headers.get("Content-Disposition"), 'attachment; filename="fixture.mp4"');
    assert.deepEqual(Buffer.from(await full.arrayBuffer()), sample);
    await writeFile(file, Buffer.alloc(sample.length, "x"));
    await assert.rejects(serveMp4(new Request("http://localhost/media"), file, options), { code: "NOT_FOUND" });
  } finally {
    await unlink(file).catch(error => { if (error.code !== "ENOENT") throw error; });
    await rmdir(folder);
  }
});
