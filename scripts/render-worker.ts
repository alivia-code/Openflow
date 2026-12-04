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
import { qualityDigest, releaseUnusedNarrationReservation, type Job, type Video } from "../src/modules/rendering/jobs.ts";
import { approvedScript, geminiModel, geminiVoices, generateGeminiNarration, readApprovedGeminiAudio } from "../src/narration/gemini.mjs";
import { alignSpeech, buildCaptions, findAnchor, resolveSceneFrames, validateAlignment } from "../src/sync/speech-alignment.mjs";
import type { StudioSegment } from "../remotion/compositions/StudioEditorial";

const exec = promisify(execFile);
const cli = join(dirname(createRequire(import.meta.url).resolve("@remotion/cli/package.json")), "remotion-cli.js");
const media = resolve("runs/studio-media");
const working = resolve("runs/studio-render");
const timing = { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } } as const;
const lifespan = 20 * 60 * 1000;
const fps = 30;
const db = await mongo.db();
const jobs = db.collection<Job>("jobs");
let stop = false;
process.once("SIGINT", () => { stop = true; });
process.once("SIGTERM", () => { stop = true; });

const run = (args: string[], timeout: number) => exec(process.execPath, [cli, ...args], {
  windowsHide: true, timeout, maxBuffer: 10_000_000, env: subprocessEnv(),
});

async function alignClip(wav: string, transcript: string, scratch: string, voice: keyof typeof geminiVoices, audio: Buffer) {
  if (transcript === approvedScript && voice === "female") {
    const bytes = await readFile(resolve("runs/stage-c/alignment.json")).catch(() => undefined);
    if (bytes) {
      const cached = JSON.parse(bytes.toString("utf8"));
      const checksum = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
      if (cached.provider === "gemini" && cached.model === geminiModel && cached.voice === geminiVoices[voice].id && cached.transcript === transcript
        && checksum(audio) === geminiVoices[voice].sha256
        && checksum(await readFile(resolve("runs/stage-c/assets/narration.wav"))) === geminiVoices[voice].sha256) {
        return { durationSeconds: cached.durationSeconds, ...validateAlignment(cached, transcript, cached.durationSeconds) };
      }
    }
  }
  return alignSpeech(wav, transcript, scratch);
}

class StopJob extends Error {}
async function stage(job: Job, name: string, dispatchNarration = false) {
  await db.client.withSession(session => session.withTransaction(async () => {
    await workspaceAuthority(db, job.actorId, job.workspaceId, session, ["owner", "admin", "editor"]);
    const project = await db.collection("projects").findOne({ _id: job.projectId, workspaceId: job.workspaceId,
      activeGenerationJobId: job._id, contentEpoch: job.contentEpoch, deletedAt: null }, { session });
    if (!project) throw new StopJob();
    const touched = await jobs.updateOne({ _id: job._id, status: "running", attempt: job.attempt, cancelRequested: false,
      leaseExpiresAt: { $gt: new Date() } }, {
      $set: { stage: name, updatedAt: new Date() }, $inc: { revision: 1 },
    }, { session });
    if (touched.matchedCount !== 1) throw new StopJob();
    if (dispatchNarration) {
      const permit = await db.collection("usageCounters").updateOne({ jobId: job._id, reserved: 1, limit: 1 },
        { $set: { actual: 1, updatedAt: new Date() } }, { session });
      if (permit.matchedCount !== 1) throw new StopJob();
    }
  }, timing));
}

async function claim() {
  const now = new Date();
  return db.client.withSession(session => session.withTransaction(async () => {
    const queued = await jobs.findOne({ status: "queued", kind: "video", cancelRequested: false }, { session, sort: { queuedAt: 1, _id: 1 } });
    if (!queued) return null;
    return jobs.findOneAndUpdate({ _id: queued._id, status: "queued" }, {
      $set: { status: "running", stage: "narration", updatedAt: now, leaseExpiresAt: new Date(now.getTime() + lifespan) },
      $inc: { attempt: 1, revision: 1 },
    }, { session, returnDocument: "after" });
  }, timing));
}

async function closeJob(job: Job, outcome: Job["status"], reason?: string, output?: { evidence: Video["evidence"]; length: number; hash: string }) {
  const now = new Date();
  return db.client.withSession(session => session.withTransaction(async () => {
    const current = await jobs.findOne({ _id: job._id, status: "running", attempt: job.attempt }, { session });
    if (!current) return;
    if (outcome === "succeeded" && (!current.leaseExpiresAt || current.leaseExpiresAt <= now)) throw new StopJob();
    const released = await releaseUnusedNarrationReservation(db, current._id, session);
    const unused = released && outcome === "held";
    const status = current.cancelRequested ? "cancelled" : unused ? "failed" : outcome;
    const reasonCode = status === "cancelled" ? undefined : unused ? "NARRATION_UNAVAILABLE" : reason;
    const rendered = status === "succeeded" ? output : undefined;
    const scope = { workspaceId: job.workspaceId, projectId: job.projectId };
    const projects = db.collection("projects");
    const filter = { workspaceId: job.workspaceId, _id: job.projectId, activeGenerationJobId: job._id, deletedAt: null };
    if (rendered) {
      await workspaceAuthority(db, job.actorId, job.workspaceId, session, ["owner", "admin", "editor"]);
      const project = await projects.findOne(filter, { session });
      if (!project || project.contentEpoch !== job.contentEpoch) throw new StopJob();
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
        sha256: rendered.hash, sourceStoryboardVersionId: job.storyboardVersionId, contentEpoch: job.contentEpoch,
        governingQualityReportId: reportId, createdAt: now, evidence: rendered.evidence }, { session });
    }
    await projects.updateOne(filter, {
      $set: { status: rendered ? "review_required" : "storyboard_ready", updatedAt: now, ...(rendered ? { latestVideoVersionId: job._id } : {}) },
      $unset: { activeGenerationJobId: "" }, $inc: { revision: 1 },
    }, { session });
    await jobs.updateOne({ _id: job._id, status: "running", attempt: job.attempt }, {
      $set: { status, updatedAt: now, ...(reasonCode ? { reasonCode } : {}), ...(rendered ? { resultId: job._id } : {}) },
      $unset: { leaseExpiresAt: "" }, $inc: { revision: 1 },
    }, { session });
    return { status, reasonCode };
  }, timing));
}

async function validateOutput(job: Job, output: string, captions: number) {
  const { stdout } = await run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", output], 30_000);
  const info = JSON.parse(stdout);
  const video = info.streams.find((stream: { codec_type: string }) => stream.codec_type === "video");
  const audio = info.streams.find((stream: { codec_type: string }) => stream.codec_type === "audio");
  const durationMs = Math.round(Number(info.format.duration) * 1000);
  if (video?.codec_name !== "h264" || audio?.codec_name !== "aac" || video.width !== 1080 || video.height !== 1920
    || video.r_frame_rate !== "30/1" || !info.format.format_name.split(",").includes("mp4") || captions < 1
    || !Number.isFinite(durationMs) || Math.abs(durationMs - job.content.durationSec * 1000) > 100) throw new Error();
  await run(["ffmpeg", "-v", "error", "-xerror", "-i", output, "-c:v", "rawvideo", "-c:a", "pcm_s16le", "-f", "null", "-"], 90_000);
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(output)) digest.update(chunk);
  const file = await stat(output);
  await rename(output, join(media, `${job._id}.mp4`));
  const evidence = { width: video.width, height: video.height, fps, durationMs, video: video.codec_name, audio: audio.codec_name, captions };
  const completed = await closeJob(job, "succeeded", undefined, { evidence, hash: digest.digest("hex"), length: file.size });
  if (completed?.status === "succeeded") console.log("A local video passed encoding, timing and decode checks.");
}

async function render(job: Job) {
  const id = job._id.toHexString();
  const dir = join(working, id);
  const assets = join(dir, "assets");
  const offline = job.narrationMode === "cache";
  const narrationFailure = offline ? "NARRATION_UNAVAILABLE" : "PROVIDER_CHARGE_UNCERTAIN";
  let failure = narrationFailure;
  try {
    await mkdir(assets, { recursive: true });
    await mkdir(media, { recursive: true });
    const { content } = job;
    const limit = content.scenes.reduce((sum, item) => sum + item.narration.length, 0);
    if (!offline && (process.env.OPENFLOW_FREE_QA_CAP !== "1400" || !process.env.GEMINI_API_KEY || limit > 1400
      || !await db.collection("usageCounters").findOne({ jobId: job._id, reserved: 1, limit: 1 }))) throw new Error();
    if (!offline) {
      failure = "ALIGNMENT_FAILED";
      await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
        "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Speech; $recognizer = [System.Speech.Recognition.SpeechRecognitionEngine]::new([System.Globalization.CultureInfo]::GetCultureInfo('en-US')); $recognizer.Dispose()"],
      { windowsHide: true, timeout: 10_000, env: subprocessEnv() });
    }
    const voice = content.voice.key.endsWith("_female") ? "female" : "male";
    const segments: StudioSegment[] = [];
    let sceneStartMs = 0;
    for (const [index, item] of content.scenes.entries()) {
      await stage(job, "narration");
      failure = narrationFailure;
      const audio = offline ? await readApprovedGeminiAudio(voice, resolve("runs/stage-b/listening-review")) : (await generateGeminiNarration({ voice, text: item.narration,
        approvedDirectory: resolve("runs/stage-b/listening-review"), cacheDirectory: join(dir, "narration"),
        apiKey: process.env.GEMINI_API_KEY, freeTierVerified: true, characterBudget: item.narration.length,
        fetcher: async (url, options) => {
          await stage(job, "narration", true);
          return fetch(url, options);
        } })).audio;
      const filename = `scene-${index}.wav`;
      const wav = join(assets, filename);
      await writeFile(wav, audio, { flag: "wx" });
      await stage(job, "alignment");
      failure = "ALIGNMENT_FAILED";
      const alignment = await alignClip(wav, item.narration, join(dir, `align-${index}.wav`), voice, audio);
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
    }
    await stage(job, "rendering");
    failure = "RENDER_FAILED";
    const input = join(dir, "props.json");
    await writeFile(input, JSON.stringify({ segments }), { flag: "wx" });
    const output = join(dir, "video.mp4");
    await run(["render", "StudioEditorial", output, "--config=remotion.stage-c.config.ts", `--public-dir=${assets}`, `--props=${input}`], 10 * 60 * 1000);
    await stage(job, "quality");
    failure = "MEDIA_VALIDATION_FAILED";
    await validateOutput(job, output, segments.reduce((sum, segment) => sum + segment.captions.length, 0));
  } catch (error) {
    const status = error instanceof StopJob ? "cancelled" : failure === "PROVIDER_CHARGE_UNCERTAIN" ? "held" : "failed";
    const result = await closeJob(job, status, status === "cancelled" ? undefined : failure);
    if (result) console.log(`A local video job ended with status ${result.status}${result.reasonCode ? " (" + result.reasonCode + ")" : ""}.`);
  }
}

async function recoverLocalOutput(id: string) {
  if (db.databaseName !== "openflow_local" || process.env.OPENFLOW_LOCAL_MAIL !== "1" || !/^[0-9a-f]{24}$/.test(id)) throw new Error("Expected a local job ID.");
  const dir = join(working, id);
  const output = join(dir, "video.mp4");
  await stat(output);
  const { segments } = JSON.parse(await readFile(join(dir, "props.json"), "utf8")) as { segments: StudioSegment[] };
  const job = await db.client.withSession(session => session.withTransaction(async () => {
    const failed = await jobs.findOne({ _id: new ObjectId(id), kind: "video", status: "failed", reasonCode: "MEDIA_VALIDATION_FAILED", narrationMode: "cache" }, { session });
    if (!failed || segments.length !== failed.content.scenes.length) throw new Error("No recoverable cached output.");
    await workspaceAuthority(db, failed.actorId, failed.workspaceId, session, ["owner", "admin", "editor"]);
    const projects = db.collection("projects");
    const project = await projects.updateOne({ _id: failed.projectId, workspaceId: failed.workspaceId, deletedAt: null,
      status: "storyboard_ready", contentEpoch: failed.contentEpoch, activeGenerationJobId: { $exists: false } },
    { $set: { status: "generating", activeGenerationJobId: failed._id, updatedAt: new Date() }, $inc: { revision: 1 } }, { session });
    if (!project.matchedCount) throw new Error("The project changed after rendering.");
    return jobs.findOneAndUpdate({ _id: failed._id, status: "failed" }, {
      $set: { status: "running", stage: "quality", leaseExpiresAt: new Date(Date.now() + lifespan), updatedAt: new Date() },
      $unset: { reasonCode: "" }, $inc: { attempt: 1, revision: 1 },
    }, { returnDocument: "after", session });
  }, timing));
  if (!job) throw new Error("No recoverable cached output.");
  try {
    await validateOutput(job, output, segments.reduce((sum, segment) => sum + segment.captions.length, 0));
  } catch {
    await closeJob(job, "failed", "MEDIA_VALIDATION_FAILED");
    throw new Error("Cached output did not pass revalidation.");
  }
}

try {
  if (process.argv[2] === "--recover-cached") {
    await recoverLocalOutput(process.argv[3] ?? "");
    stop = true;
  }
  while (!stop) {
    try {
      const expired = await jobs.findOne({ kind: "video", status: "running", leaseExpiresAt: { $lt: new Date() } });
      if (expired) await closeJob(expired, "held", "PROVIDER_CHARGE_UNCERTAIN");
      const job = await claim();
      if (job) await render(job);
      else await delay(1800);
    } catch {
      console.error("Local worker could not reach MongoDB. Retrying without restarting in-flight jobs.");
      await delay(3500);
    }
  }
} finally {
  await mongo.close();
}
