"use client";

import { SceneMotion } from "./scene-motion";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { studioRequest } from "./client-api";
import { MediaPlayer } from "./media-player";

type JobView = { id: string; status: string; stage?: string; reasonCode?: string; revision: number; allowedActions: string[];
  cancelRequested?: boolean; completedScenes?: number; totalScenes?: number; result?: { videoVersionId: string } };
const activeStatuses = ["queued", "claimable", "running", "recovering"];
const statusLabels: Record<string, string> = { queued: "Queued", claimable: "Queued", recovering: "Recovering", running: "In progress",
  succeeded: "Complete", held: "Needs attention", failed: "Failed", cancelled: "Cancelled" };
const stages = [
  ["narration", "Narration"], ["alignment", "Speech alignment"], ["rendering", "Motion rendering"], ["quality", "Quality checks"],
] as const;
const reasons: Record<string, string> = {
  PROVIDER_CHARGE_UNCERTAIN: "The narration request needs review before another attempt.",
  NARRATION_UNAVAILABLE: "The approved voice recording is unavailable.",
  ALIGNMENT_FAILED: "The narration could not be aligned reliably. Review the script and scene durations.",
  RENDER_FAILED: "The video could not be rendered.",
  MEDIA_VALIDATION_FAILED: "The output did not pass the technical checks.",
  WORKER_INTERRUPTED: "The worker was interrupted. OpenFlow checks saved work before continuing.",
};

export function GeneratePanel({ wid, pid, approved, initial, permitted, preview }: {
  wid: string; pid: string; approved?: { id: string; contentEpoch: number }; initial?: JobView; permitted: boolean;
  preview?: { heading: string; onScreenText: string; values: number[] };
}) {
  const [job, setJob] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState("");
  const key = useRef<string | null>(null);
  const actionKey = useRef<{ action: string; id: string; revision: number; value: string } | null>(null);
  const router = useRouter();
  const active = Boolean(job && activeStatuses.includes(job.status));
  const path = `/workspaces/${wid}`;
  useEffect(() => {
    if (!active || !job) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let waitMs = 2400;
    const poll = async () => {
      try {
        const update = await studioRequest<JobView>(`${path}/jobs/${job.id}`);
        if (stopped) return;
        setJob(current => current?.id === update.id && current.revision > update.revision ? current : update);
        setPollError("");
        waitMs = 2400;
        if (!activeStatuses.includes(update.status)) { key.current = null; router.refresh(); }
      } catch {
        if (!stopped) setPollError("Unable to refresh progress. Reconnecting…");
        waitMs = Math.min(waitMs * 2, 15_000);
      } finally { if (!stopped) timer = setTimeout(() => void poll(), waitMs); }
    };
    timer = setTimeout(() => void poll(), waitMs);
    return () => { stopped = true; clearTimeout(timer); };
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
  async function changeJob(action: "cancel" | "retry") {
    if (!job) return;
    setBusy(true); setError("");
    try {
      if (actionKey.current?.id !== job.id || actionKey.current.revision !== job.revision || actionKey.current.action !== action) {
        actionKey.current = { id: job.id, revision: job.revision, action, value: crypto.randomUUID() };
      }
      const update = await studioRequest<JobView>(`${path}/jobs/${job.id}/${action}`, { method: "POST", revision: job.revision, key: actionKey.current.value, body: {} });
      setJob(current => current?.id === update.id && current.revision > update.revision ? current : update);
      if (update.status === "cancelled") { key.current = null; router.refresh(); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not update this job."); }
    finally { setBusy(false); }
  }
  const stage = stages.findIndex(([id]) => id === job?.stage);
  return <div className="split work-area"><section className="surface stack">
    <div className="panel-title"><h2>Narration and motion</h2>{job && <span className="tag" role="status">{job.cancelRequested && active ? "Stopping…" : statusLabels[job.status] ?? job.status}</span>}</div>
    {!approved && <p className="subtle">Approve your storyboard before generating a video.</p>}
    {approved && !job && !permitted && <p className="notice">Your storyboard is saved. New narration is unavailable here, so this project can’t render yet.</p>}
    {job && <ol className="render-stages">{stages.map(([id, label], index) => {
      const preparationComplete = typeof job.totalScenes === "number" && (job.completedScenes ?? 0) >= job.totalScenes;
      const complete = job.status === "succeeded" || (index < 2 && preparationComplete) || (index >= 2 && index < stage);
      const running = index === stage && job.status === "running";
      return <li key={id} className="progress-stage panel-title" data-stage={complete ? "complete" : running ? "running" : "waiting"}>
        <span>{label}</span><span className="mono subtle">{complete ? "Complete" : running ? "In progress" : job.status === "queued" || active ? "Waiting" : "—"}</span>
      </li>;
    })}</ol>}
    {active && Boolean(job?.totalScenes) && <p className="subtle" role="status">{job?.completedScenes ?? 0} of {job?.totalScenes} scenes prepared</p>}
    {job?.reasonCode && <p className="notice" role="status">{reasons[job.reasonCode] ?? "This run needs review."}</p>}
    {error && <p className="notice error" role="alert">{error}</p>}
    {pollError && active && <p className="notice" role="status">{pollError}</p>}
    <div className="actions">
      <Link className="button outline" href={`/studio/project/${pid}/storyboard`}>Back to storyboard</Link>
      {approved && permitted && (!job || job.status === "cancelled") && <button className="button primary" disabled={busy} onClick={() => void start()}>Generate video</button>}
      {job?.allowedActions.includes("retry") && <button className="button primary" disabled={busy} onClick={() => void changeJob("retry")}>Retry generation</button>}
      {job?.allowedActions.includes("cancel") && <button className="button outline" disabled={busy} onClick={() => void changeJob("cancel")}>Cancel generation</button>}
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
