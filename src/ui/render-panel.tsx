"use client";

import { SceneMotion } from "./scene-motion";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { studioRequest } from "./client-api";
import { MediaPlayer } from "./media-player";

type JobView = { id: string; status: string; stage?: string; reasonCode?: string; revision: number; allowedActions: string[]; result?: { videoVersionId: string } };
const stages = [
  ["narration", "Narration"], ["alignment", "Speech alignment"], ["rendering", "Motion rendering"], ["quality", "Quality checks"],
] as const;
const reasons: Record<string, string> = {
  PROVIDER_CHARGE_UNCERTAIN: "The narration request needs review before another attempt.",
  NARRATION_UNAVAILABLE: "The approved voice recording is unavailable.",
  ALIGNMENT_FAILED: "The narration could not be aligned reliably. Review the script and scene durations.",
  RENDER_FAILED: "The video could not be rendered.",
  MEDIA_VALIDATION_FAILED: "The output did not pass the technical checks.",
};

export function GeneratePanel({ wid, pid, approved, initial, permitted, preview }: {
  wid: string; pid: string; approved?: { id: string; contentEpoch: number }; initial?: JobView; permitted: boolean;
  preview?: { heading: string; onScreenText: string; values: number[] };
}) {
  const [job, setJob] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = useRef<string | null>(null);
  const cancelKey = useRef<{ id: string; revision: number; value: string } | null>(null);
  const router = useRouter();
  const active = job?.status === "running" || job?.status === "queued";
  const path = `/workspaces/${wid}`;
  useEffect(() => {
    if (!active || !job) return;
    let stopped = false;
    const poll = async () => {
      try {
        const update = await studioRequest<JobView>(`${path}/jobs/${job.id}`);
        if (stopped) return;
        setJob(update);
        if (update.status === "cancelled" || update.status === "failed") key.current = null;
        if (update.status !== "queued" && update.status !== "running") router.refresh();
      } catch { if (!stopped) setError("Could not refresh progress. Reload to reconnect."); }
    };
    const timer = setInterval(() => void poll(), 2400);
    return () => { stopped = true; clearInterval(timer); };
  }, [active, job?.id, path, router]);
  async function start() {
    if (!approved) return;
    setBusy(true); setError("");
    if (!key.current) key.current = crypto.randomUUID();
    try { setJob(await studioRequest<JobView>(`${path}/projects/${pid}/generate`, { method: "POST", key: key.current,
      body: { storyboardVersionId: approved.id, expectedContentEpoch: approved.contentEpoch } })); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not queue this video."); }
    finally { setBusy(false); }
  }
  async function cancel() {
    if (!job) return;
    setBusy(true); setError("");
    try {
      if (cancelKey.current?.id !== job.id || cancelKey.current.revision !== job.revision) {
        cancelKey.current = { id: job.id, revision: job.revision, value: crypto.randomUUID() };
      }
      const update = await studioRequest<JobView>(`${path}/jobs/${job.id}/cancel`, { method: "POST", revision: job.revision, key: cancelKey.current.value, body: {} });
      setJob(update);
      if (update.status === "cancelled") { key.current = null; router.refresh(); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not cancel this video."); }
    finally { setBusy(false); }
  }
  const stage = stages.findIndex(([id]) => id === job?.stage);
  return <div className="split work-area"><section className="surface stack">
    <div className="panel-title"><h2>Narration and motion</h2>{job && <span className="tag" role="status">{job.status}</span>}</div>
    {!approved && <p className="subtle">Approve your storyboard before generating a video.</p>}
    {approved && !job && !permitted && <p className="notice">Your storyboard is saved. New narration is unavailable here, so this project can’t render yet.</p>}
    {job && <ol className="render-stages">{stages.map(([id, label], index) => {
      const complete = job.status === "succeeded" || index < stage;
      const running = index === stage && job.status === "running";
      return <li key={id} className="progress-stage panel-title" data-stage={complete ? "complete" : running ? "running" : "waiting"}>
        <span>{label}</span><span className="mono subtle">{complete ? "Complete" : running ? "In progress" : job.status === "queued" || active ? "Waiting" : "—"}</span>
      </li>;
    })}</ol>}
    {job?.reasonCode && <p className="notice" role="status">{reasons[job.reasonCode] ?? "This run needs review."}</p>}
    {error && <p className="notice error" role="alert">{error}</p>}
    <div className="actions">
      <Link className="button outline" href={`/studio/project/${pid}/storyboard`}>Back to storyboard</Link>
      {approved && permitted && (!job || job.status === "cancelled" || job.status === "failed") && <button className="button primary" disabled={busy} onClick={() => void start()}>Generate video</button>}
      {job?.allowedActions.includes("cancel") && <button className="button outline" disabled={busy} onClick={() => void cancel()}>Cancel generation</button>}
      {job?.status === "succeeded" && job.result && <Link className="button primary" href={`/studio/project/${pid}/publish?version=${job.result.videoVersionId}`}>Review video</Link>}
    </div>
  </section><aside className="stack">
    {preview ? <SceneMotion label="Storyboard preview" heading={preview.heading} caption={preview.onScreenText} values={preview.values} />
      : <div className="surface stack"><h2>Video format</h2><p className="subtle">Vertical · 1080 × 1920 · 30 FPS</p></div>}
  </aside></div>;
}

export type VideoView = { id: string; sha256: string; contentEpoch: number; approved: boolean; width: number; height: number; fps: number; durationMs: number; video: string; audio: string };
export type ReviewView = { id: string; hash: string; qaRevision: number; state: string; ready: boolean; checks: { id: string; label: string; state: string }[] };
export function ReviewPanel({ wid, pid, video, report, latest }: { wid: string; pid: string; video: VideoView; report: ReviewView; latest: boolean }) {
  const [approved, setApproved] = useState(video.approved);
  const [showPreview, setShowPreview] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const url = `/api/v1/workspaces/${wid}/projects/${pid}/videos/${video.id}/media`;
  async function approve() {
    setBusy(true);
    try {
      await studioRequest(`/workspaces/${wid}/projects/${pid}/videos/${video.id}/approve`, { method: "POST", key: crypto.randomUUID(),
        body: { expectedContentEpoch: video.contentEpoch, expectedVideoHash: video.sha256, expectedQaRevision: report.qaRevision,
          qualityReportId: report.id, qualityReportHash: report.hash, acknowledgedWarningIds: [], decision: "approved" } });
      setApproved(true);
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "Could not approve this version."); }
    finally { setBusy(false); }
  }
  return <div className="split work-area"><div className="stack">
    {showPreview ? <MediaPlayer key={url} kind="video" className="rendition" src={url} label="Rendered video preview"
      onClose={() => setShowPreview(false)} />
      : <div><button className="button outline" type="button" onClick={() => setShowPreview(true)}>Open video preview</button></div>}
    <div className="surface stack"><h2>Checked format</h2><p className="mono">{video.width} × {video.height} · {video.fps} FPS · MP4</p>
      <p>{(video.durationMs / 1000).toFixed(2)} seconds</p><div><a className="button outline" href={url + "?purpose=download"}>Download MP4</a></div></div>
  </div><div className="stack">
    <section className="surface stack"><div className="panel-title"><h2>Quality review</h2><span className="tag">{approved ? "Approved" : "Technical checks complete"}</span></div>
      <ul>{report.checks.map(check => <li className="progress-stage panel-title" key={check.id}>{check.label}{check.state !== "passed" && <span className="tag">Needs review</span>}</li>)}</ul>
      <p className="subtle">{report.ready ? "Watch the full video before approval." : "Preview and download are available. Publication approval requires all quality checks."}</p>
      {latest && !approved && report.ready && <div><button className="button primary" disabled={busy} onClick={() => void approve()}>Approve video</button></div>}
      {message && <p role="alert" className="notice error">{message}</p>}
    </section>
    <section className="surface stack"><h2>Instagram Reels</h2><p className="subtle">Publishing and scheduling are unavailable until an eligible account is connected and private delivery is verified.</p>
      <Link className="link-line" href="/studio/settings">View connection settings</Link></section>
  </div></div>;
}
