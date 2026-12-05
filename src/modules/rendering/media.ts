import { createHash } from "node:crypto";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { ApiError } from "../../shared/api.ts";
import type { Video } from "./jobs.ts";

export async function serveVideo(request: Request, video: Video, download: boolean) {
  const id = video._id.toHexString();
  const attempt = video.artifactAttempt;
  const artifact = attempt && Number.isSafeInteger(attempt) && attempt > 0 ? `${id}-${attempt}.mp4` : `${id}.mp4`;
  return serveMp4(request, join(process.cwd(), "runs", "studio-media", artifact), {
    filename: `openflow-${id}.mp4`, expectedLength: video.byteLength, expectedHash: video.sha256, download,
  });
}

export async function serveMp4(request: Request, path: string, options: {
  filename: string; expectedLength?: number; expectedHash?: string; download?: boolean;
}) {
  const handle = await open(path, "r")
    .catch(() => { throw new ApiError("NOT_FOUND"); });
  const file = await handle.stat().catch(async () => { await handle.close(); throw new ApiError("NOT_FOUND"); });
  const size = file.size;
  if (!file.isFile() || !size || (options.expectedLength !== undefined && size !== options.expectedLength)) {
    await handle.close();
    throw new ApiError("NOT_FOUND");
  }
  const headers = new Headers({
    "Cache-Control": "private, no-store", "Content-Type": "video/mp4", "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff", "X-Request-Id": crypto.randomUUID(),
    "Content-Disposition": `${options.download ? "attachment" : "inline"}; filename="${options.filename}"`,
  });
  const range = request.headers.get("range");
  const match = range && /^bytes=(\d{0,16})-(\d{0,16})$/.exec(range);
  const start = match ? match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2])) : 0;
  const end = match?.[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (range && (!match || (!match[1] && !match[2]) || start >= size || end < start)) {
    await handle.close();
    headers.set("Content-Range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  if (options.expectedHash) {
    const digest = createHash("sha256");
    try {
      for await (const bytes of handle.createReadStream({ start: 0, autoClose: false })) digest.update(bytes);
      if (digest.digest("hex") !== options.expectedHash) throw new ApiError("NOT_FOUND");
    } catch {
      await handle.close().catch(() => undefined);
      throw new ApiError("NOT_FOUND");
    }
  }
  if (range) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  const body = Readable.toWeb(handle.createReadStream({ start, end })) as ReadableStream<Uint8Array>;
  return new Response(body, { status: range ? 206 : 200, headers });
}
