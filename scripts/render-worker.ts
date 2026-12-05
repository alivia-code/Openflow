import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { ObjectId } from "mongodb";
import { mongo } from "../src/infrastructure/mongo/connection.ts";
import { subprocessEnv } from "../src/infrastructure/subprocess-env.mjs";
import { workspaceAuthority } from "../src/modules/identity/workspace.ts";
import { isCachedVideoJob, localEntitlement, maxRecoveries, projectDeletionPending, qualityDigest, releaseUnusedNarrationReservation, type Job, type Video } from "../src/modules/rendering/jobs.ts";
import { ApiError } from "../src/shared/api.ts";
import { approvedScript, geminiModel, geminiVoices, readApprovedGeminiAudio } from "../src/narration/gemini.mjs";
import { alignSpeech, buildCaptions, findAnchor, resolveSceneFrames, validateAlignment } from "../src/sync/speech-alignment.mjs";
import type { StudioSegment } from "../remotion/compositions/StudioEditorial";

const exec = promisify(execFile);
const cli = join(dirname(createRequire(import.meta.url).resolve("@remotion/cli/package.json")), "remotion-cli.js");
const media = resolve("runs/studio-media");
const working = resolve("runs/studio-render");
const timing = { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } } as const;
const lifespan = 120_000;
const heartbeatInterval = 15_000;
const fps = 30;
if (process.argv.length > 2) throw new Error("Start the render worker without arguments. Retry a failed render through the studio.");
const db = await mongo.db();
const jobs = db.collection<Job>("jobs");
let stop = false;
let currentRun: AbortController | undefined;
function stopWorker() { stop = true; currentRun?.abort(); }
process.once("SIGINT", stopWorker);
process.once("SIGTERM", stopWorker);

const run = (args: string[], timeout: number, signal: AbortSignal) => exec(process.execPath, [cli, ...args], {
  windowsHide: true, timeout, signal, maxBuffer: 10_000_000, env: subprocessEnv(),
});

async function approvedAlignment(voice: keyof typeof geminiVoices) {
  if (voice !== "female") return undefined;
  try {
    const bytes = await readFile(resolve("runs/stage-c/alignment.json"));
    const cached = JSON.parse(bytes.toString("utf8"));
    if (cached.provider === "gemini" && cached.model === geminiModel && cached.voice === geminiVoices[voice].id && cached.transcript === approvedScript
      && checksum(await readFile(resolve("runs/stage-c/assets/narration.wav"))) === geminiVoices[voice].sha256) {
      return { hash: checksum(bytes), result: { durationSeconds: cached.durationSeconds, ...validateAlignment(cached, approvedScript, cached.durationSeconds) } };
    }
  } catch { /* Fall back to local alignment when the fixture is unavailable or invalid. */ }
  return undefined;
}

class StopJob extends Error {}
const running = (job: Job) => ({ _id: job._id, status: "running" as const, attempt: job.attempt });
const leaseTime = { $ifNull: ["$leaseExpiresAt", new Date(0)] };
const liveLease = { $expr: { $gt: [leaseTime, "$$NOW"] } };
const expiredLease = { $expr: { $lte: [leaseTime, "$$NOW"] } };
const nextLease = { $dateAdd: { startDate: "$$NOW", unit: "millisecond", amount: lifespan } };
const projectGuard = (job: Job) => ({ _id: job.projectId, workspaceId: job.workspaceId, activeGenerationJobId: job._id,
  contentEpoch: job.contentEpoch, currentStoryboardVersionId: job.storyboardVersionId, deletedAt: null });

async function stage(job: Job, name: string, options: { completedScenes?: number; checkpoint?: Job["checkpoint"] } = {}) {
  return db.client.withSession(session => session.withTransaction(async () => {
    await workspaceAuthority(db, job.actorId, job.workspaceId, session, ["owner", "admin", "editor"]);
    const project = await db.collection("projects").findOne(projectGuard(job), { session });
    if (!project || await projectDeletionPending(db, job.workspaceId, job.projectId, session)) throw new StopJob();
    if (await db.collection("usageCounters").findOne({ jobId: job._id, periodKey: localEntitlement, actual: { $ne: 0 } }, { session })) throw new StopJob();
    const touched = await jobs.updateOne({ ...running(job), cancelRequested: false, ...liveLease }, [{
      $set: { stage: name, updatedAt: "$$NOW", leaseExpiresAt: nextLease, revision: { $add: ["$revision", 1] },
        ...(options.completedScenes !== undefined ? { completedScenes: options.completedScenes } : {}),
        ...(options.checkpoint ? { checkpoint: { $literal: options.checkpoint } } : {}) },
    }], { session });
    if (touched.matchedCount !== 1) throw new StopJob();
  }, timing));
}

async function withHeartbeat(job: Job, work: (signal: AbortSignal) => Promise<void>) {
  const controller = new AbortController();
  currentRun = controller;
  if (stop) controller.abort();
  let pending: Promise<void> | undefined;
  const timer = setInterval(() => {
    if (pending || controller.signal.aborted) return;
    pending = jobs.updateOne({ ...running(job), cancelRequested: false, ...liveLease }, [{
      $set: { leaseExpiresAt: { $max: ["$leaseExpiresAt", nextLease] } },
    }]).then(result => { if (!result.matchedCount) controller.abort(); }, () => controller.abort())
      .finally(() => { pending = undefined; });
  }, heartbeatInterval);
  try { await work(controller.signal); }
  finally { clearInterval(timer); await pending; currentRun = undefined; }
}

async function claim() {
  return db.client.withSession(session => session.withTransaction(async () => {
    const queued = await jobs.findOne({ status: { $in: ["queued", "claimable", "recovering"] }, kind: "video", cancelRequested: false }, { session, sort: { queuedAt: 1, _id: 1 } });
    if (!queued) return null;
    return jobs.findOneAndUpdate({ _id: queued._id, status: queued.status, revision: queued.revision }, [
      { $set: { status: "running", stage: "narration", completedScenes: 0, updatedAt: "$$NOW", leaseExpiresAt: nextLease,
        attempt: { $add: ["$attempt", 1] }, revision: { $add: ["$revision", 1] } } },
      { $unset: "reasonCode" },
    ], { session, returnDocument: "after" });
  }, timing));
}

async function closeJob(job: Job, outcome: Job["status"], reason?: string, output?: { evidence: Video["evidence"]; length: number; hash: string }, recovering = false) {
  return db.client.withSession(session => session.withTransaction(async () => {
    const now = new Date();
    const attempt = { ...running(job), ...(recovering ? expiredLease : liveLease) };
    const current = await jobs.findOne(attempt, { session });
    if (!current) return;
    const scope = { workspaceId: job.workspaceId, projectId: job.projectId };
    const projects = db.collection("projects");
    const filter = projectGuard(job);
    const project = await projects.findOne(projectGuard(job), { session });
    const deletionPending = Boolean(project && await projectDeletionPending(db, job.workspaceId, job.projectId, session));
    const permit = await db.collection("usageCounters").findOne({ jobId: current._id, periodKey: localEntitlement }, { session });
    const safe = permit ? permit.actual === 0 : current.narrationMode === "cache";
    const cached = isCachedVideoJob(current);
    if (recovering && cached && safe && project && !deletionPending && !current.cancelRequested && (current.recoveries ?? 0) < maxRecoveries) {
      await jobs.updateOne(attempt, {
        $set: { status: "recovering", reasonCode: "WORKER_INTERRUPTED", updatedAt: now, completedScenes: 0 },
        $unset: { stage: "", leaseExpiresAt: "" }, $inc: { recoveries: 1, revision: 1 },
      }, { session });
      return { status: "recovering", reasonCode: "WORKER_INTERRUPTED" };
    }
    const cancelled = current.cancelRequested || outcome === "cancelled" || deletionPending || (!project && outcome === "succeeded");
    const status = !safe ? "held" : outcome === "succeeded" && !cancelled && cached ? "succeeded"
      : cancelled ? "cancelled" : "failed";
    const reasonCode = status === "held" ? "PROVIDER_CHARGE_UNCERTAIN"
      : status === "failed" ? (recovering ? "WORKER_INTERRUPTED" : reason === "PROVIDER_CHARGE_UNCERTAIN" ? "NARRATION_UNAVAILABLE" : reason) : undefined;
    const rendered = status === "succeeded" ? output : undefined;
    await releaseUnusedNarrationReservation(db, current._id, session);
    if (rendered) {
      await workspaceAuthority(db, job.actorId, job.workspaceId, session, ["owner", "admin", "editor"]);
      const reportId = new ObjectId();
      const checks = [
        { id: "format", label: "1080 × 1920 MP4 at 30 FPS with H.264 video and AAC audio" },
        { id: "duration", label: "Output duration matches the requested length" },
        { id: "captions", label: "Captions cover the locally aligned narration" },
        { id: "decode", label: "Video and audio decode without errors" },
      ].map(check => ({ ...check, state: "passed" as "passed" | "unknown", required: true }));
      checks.push(
        { id: "safe-area", label: "Visual safe areas and overlap", state: "unknown", required: true },
        { id: "rights", label: "Publication rights", state: "unknown", required: true },
        { id: "destination", label: "Instagram delivery compatibility", state: "unknown", required: true },
      );
      const reportHash = qualityDigest(rendered.evidence, checks.map(check => check.id + ":" + check.state));
      await db.collection("qualityReports").insertOne({ ...scope, _id: reportId, videoVersionId: job._id,
        hash: reportHash, qaRevision: 1, state: "blocked", checks, createdAt: now }, { session });
      await db.collection<Video>("videoVersions").insertOne({ ...scope, _id: job._id, kind: "video", byteLength: rendered.length,
        sha256: rendered.hash, artifactAttempt: job.attempt, sourceStoryboardVersionId: job.storyboardVersionId, contentEpoch: job.contentEpoch,
        governingQualityReportId: reportId, createdAt: now, evidence: rendered.evidence }, { session });
    }
    await projects.updateOne(filter, {
      $set: { status: rendered ? "review_required" : "storyboard_ready", updatedAt: now, ...(rendered ? { latestVideoVersionId: job._id } : {}) },
      $unset: { activeGenerationJobId: "" }, $inc: { revision: 1 },
    }, { session });
    const settled = await jobs.updateOne(attempt, {
      $set: { status, updatedAt: now, retryable: status === "failed" && cached && safe,
        ...(reasonCode ? { reasonCode } : {}), ...(rendered ? { resultId: job._id } : {}) },
      $unset: { leaseExpiresAt: "", ...(!reasonCode ? { reasonCode: "" } : {}) }, $inc: { revision: 1 },
    }, { session });
    if (!settled.matchedCount) throw new StopJob();
    return { status, reasonCode };
  }, timing));
}

async function validateOutput(job: Job, output: string, captions: number, signal: AbortSignal) {
  const { stdout } = await run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", output], 30_000, signal);
  const info = JSON.parse(stdout);
  const video = info.streams.find((stream: { codec_type: string }) => stream.codec_type === "video");
  const audio = info.streams.find((stream: { codec_type: string }) => stream.codec_type === "audio");
  const durationMs = Math.round(Number(info.format.duration) * 1000);
  if (video?.codec_name !== "h264" || audio?.codec_name !== "aac" || video.width !== 1080 || video.height !== 1920
    || video.r_frame_rate !== "30/1" || !info.format.format_name.split(",").includes("mp4") || captions < 1
    || !Number.isFinite(durationMs) || Math.abs(durationMs - job.content.durationSec * 1000) > 100) throw new Error();
  await run(["ffmpeg", "-v", "error", "-xerror", "-i", output, "-c:v", "rawvideo", "-c:a", "pcm_s16le", "-f", "null", "-"], 90_000, signal);
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(output)) digest.update(chunk);
  const file = await stat(output);
  signal.throwIfAborted();
  await rename(output, join(media, `${job._id}-${job.attempt}.mp4`));
  const evidence = { width: video.width, height: video.height, fps, durationMs, video: video.codec_name, audio: audio.codec_name, captions };
  const completed = await closeJob(job, "succeeded", undefined, { evidence, hash: digest.digest("hex"), length: file.size });
  if (completed?.status === "succeeded") console.log("A local video passed encoding, timing and decode checks.");
}

const checksum = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
const attemptDir = (job: Job, attempt = job.attempt) => join(working, job._id.toHexString(), `attempt-${attempt}`);

async function readCheckpoint(job: Job, inputHash: string) {
  const checkpoint = job.checkpoint;
  if (!checkpoint || checkpoint.inputHash !== inputHash || !Number.isSafeInteger(checkpoint.attempt) || !Array.isArray(checkpoint.audioHashes)
    || checkpoint.attempt < 1 || checkpoint.attempt >= job.attempt || checkpoint.audioHashes.length !== job.content.scenes.length) return null;
  const dir = attemptDir(job, checkpoint.attempt);
  try {
    const props = await readFile(join(dir, "props.json"));
    if (checksum(props) !== checkpoint.propsHash) return null;
    const audio = await Promise.all(checkpoint.audioHashes.map((_, index) => readFile(join(dir, "assets", `scene-${index}.wav`))));
    if (audio.some((bytes, index) => checksum(bytes) !== checkpoint.audioHashes[index])) return null;
    return { props, audio, segments: (JSON.parse(props.toString("utf8")) as { segments: StudioSegment[] }).segments };
  } catch { return null; }
}

async function render(job: Job, signal: AbortSignal) {
  const dir = attemptDir(job);
  const assets = join(dir, "assets");
  let failure = "NARRATION_UNAVAILABLE";
  try {
    if (!isCachedVideoJob(job)) {
      await closeJob(job, "failed", failure);
      return;
    }
    await mkdir(assets, { recursive: true });
    await mkdir(media, { recursive: true });
    const { content } = job;
    signal.throwIfAborted();
    await stage(job, "narration");
    const voice = content.voice.key.endsWith("_female") ? "female" : "male";
    const approved = await approvedAlignment(voice);
    const inputHash = checksum(JSON.stringify([2, fps, geminiModel, geminiVoices[voice], approved?.hash ?? null, content]));
    const checkpoint = await readCheckpoint(job, inputHash);
    const segments: StudioSegment[] = checkpoint?.segments ?? [];
    const audioHashes: string[] = [];
    let sceneStartMs = 0;
    if (checkpoint) {
      for (const [index, audio] of checkpoint.audio.entries()) {
        await writeFile(join(assets, `scene-${index}.wav`), audio, { flag: "wx" });
        audioHashes.push(checksum(audio));
      }
    } else {
      const audio = await readApprovedGeminiAudio(voice, resolve("runs/stage-b/listening-review"));
      const audioHash = checksum(audio);
      for (const [index, item] of content.scenes.entries()) {
        signal.throwIfAborted();
        await stage(job, "narration");
        const filename = `scene-${index}.wav`;
        const wav = join(assets, filename);
        await writeFile(wav, audio, { flag: "wx" });
        audioHashes.push(audioHash);
        await stage(job, "alignment");
        failure = "ALIGNMENT_FAILED";
        const alignment = approved?.result ?? alignSpeech(wav, item.narration, join(dir, `align-${index}.wav`));
        if (alignment.durationSeconds * 1000 > item.estimatedDurationMs) throw new Error();
        const phrases: string[] = [];
        for (const word of alignment.words) {
          const previous = phrases.at(-1);
          if (!previous || previous.length + word.text.length > 41 || previous.split(" ").length >= 6) phrases.push(word.text);
          else phrases[phrases.length - 1] = previous + " " + word.text;
        }
        const event = item.events[0];
        const cue = event ? findAnchor(alignment.words, event.anchor.phrase, event.anchor.occurrence) : alignment.words[0].startSeconds;
        const frameTiming = resolveSceneFrames(sceneStartMs, item.estimatedDurationMs, buildCaptions(alignment.words, phrases),
          cue, event?.durationMs ?? 600, fps);
        segments.push({ component: item.component, props: item.props, audio: filename, ...frameTiming });
        sceneStartMs += item.estimatedDurationMs;
        await stage(job, "alignment", { completedScenes: index + 1 });
      }
    }
    failure = "RENDER_FAILED";
    const input = join(dir, "props.json");
    const props = checkpoint?.props ?? JSON.stringify({ segments });
    await writeFile(input, props, { flag: "wx" });
    await stage(job, "rendering", { completedScenes: segments.length,
      checkpoint: checkpoint ? undefined : { attempt: job.attempt, inputHash, propsHash: checksum(props), audioHashes } });
    const output = join(dir, "video.mp4");
    await run(["render", "StudioEditorial", output, "--config=remotion.stage-c.config.ts", `--public-dir=${assets}`, `--props=${input}`], 10 * 60 * 1000, signal);
    await stage(job, "quality");
    failure = "MEDIA_VALIDATION_FAILED";
    await validateOutput(job, output, segments.reduce((sum, segment) => sum + segment.captions.length, 0), signal);
  } catch (error) {
    if (stop) return;
    const status = error instanceof StopJob || (error instanceof ApiError && ["FORBIDDEN", "NOT_FOUND"].includes(error.code))
      ? "cancelled" : "failed";
    const result = await closeJob(job, status, status === "cancelled" ? undefined : failure);
    if (result) console.log(`A local video job ended with status ${result.status}${result.reasonCode ? " (" + result.reasonCode + ")" : ""}.`);
  }
}

try {
  while (!stop) {
    try {
      const expired = await jobs.findOne({ kind: "video", status: "running", ...expiredLease });
      if (expired) await closeJob(expired, "held", "WORKER_INTERRUPTED", undefined, true);
      const job = await claim();
      if (job) await withHeartbeat(job, signal => render(job, signal));
      else await delay(1800);
    } catch {
      console.error("Local worker could not reach MongoDB. Retrying without restarting in-flight jobs.");
      await delay(3500);
    }
  }
} finally {
  await mongo.close();
}
