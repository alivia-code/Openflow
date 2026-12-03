"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { authRequest, studioRequest } from "./client-api";
import { PasswordInput } from "./password-input";
import { MediaPlayer } from "./media-player";
import type { projectSettingsSchema, workspaceDefaultsSchema } from "../shared/validation";

type Defaults = ReturnType<typeof workspaceDefaultsSchema.parse>;
type Settings = ReturnType<typeof projectSettingsSchema.parse>;
export type StudioProject = { id: string; title: string; brief: string; status: string; settings: Settings; revision: number; draftRevision: number; contentEpoch: number; activeGenerationJobId?: string; latestVideoVersionId?: string };

const voiceOptions = [
  ["gemini_indian_english_female", "Female · Indian English"],
  ["gemini_indian_english_male", "Male · Indian English"],
] as const;

export function SignOut() {
  const [error, setError] = useState("");
  return <><button className="text-button" onClick={async () => {
    try { await authRequest("sign-out", {}); window.location.replace("/access"); }
    catch { setError("Sign-out failed. Try again."); }
  }}>Sign out</button>{error && <span role="alert">{error}</span>}</>;
}

export function IdeaForm({ wid, defaults, project }: { wid: string; defaults: Defaults; project?: StudioProject }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [voice, setVoice] = useState(project?.settings.voiceKey ?? defaults.voiceKey);
  const [listen, setListen] = useState(false);
  const create = useRef<{ signature: string; key: string } | null>(null);
  const locked = Boolean(project && (project.status === "archived" || project.activeGenerationJobId));
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body = { title: data.get("title"), brief: data.get("brief"), settings: { voiceKey: voice, durationSec: Number(data.get("duration")) } };
    const route = `/workspaces/${wid}/projects`;
    const signature = JSON.stringify(body);
    if (create.current?.signature !== signature) create.current = { signature, key: crypto.randomUUID() };
    setBusy(true);
    setMessage("");
    try {
      const saved = await studioRequest<StudioProject>(project ? route + "/" + project.id : route, {
        method: project ? "PATCH" : "POST", revision: project?.revision, key: !project ? create.current.key : undefined, body,
      });
      router.push(`/studio/project/${saved.id}/storyboard`);
      router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save this project."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={save} className="surface stack">
    <label>Project title<input name="title" maxLength={150} required defaultValue={project?.title} placeholder="Give your video a title" disabled={locked} /></label>
    <label>Brief<textarea name="brief" maxLength={10_000} required defaultValue={project?.brief} placeholder="Example: Explain compound interest to first-time savers using one simple chart." disabled={locked} /></label>
    <div className="form-row"><label>Length<select name="duration" defaultValue={project?.settings.durationSec ?? defaults.durationSec} disabled={locked}>
      <option value={60}>60 seconds</option><option value={90}>90 seconds</option></select></label>
      <label>Narrator<select value={voice} onChange={event => { setVoice(event.target.value as Defaults["voiceKey"]); setListen(false); }} disabled={locked}>
        {voiceOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label></div>
    <div className="actions"><span className="tag">Vertical · 9:16</span><span className="tag">Editorial</span>
      <button className="text-button" type="button" onClick={() => setListen(!listen)}>{listen ? "Hide voice sample" : "Listen to voice"}</button></div>
    {listen && <MediaPlayer key={voice} kind="audio" label="Narrator sample" preload="auto"
      src={`/api/v1/workspaces/${wid}/voice-samples/${voice.endsWith("_female") ? "female" : "male"}`} />}
    {locked && <p className="subtle">Restore the project or wait until generation ends before changing these settings.</p>}
    {message && <p className="notice error" role="alert">{message}</p>}
    {!locked && <div><button disabled={busy} className="button primary">{busy ? "Saving…" : "Save and open storyboard"}</button></div>}
  </form>;
}

export function ProjectActions({ wid, project }: { wid: string; project: StudioProject }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const duplicateKey = useRef<string | null>(null);
  async function run(action: "duplicate" | "archive" | "restore") {
    setBusy(true);
    setMessage("");
    if (action === "duplicate" && !duplicateKey.current) duplicateKey.current = crypto.randomUUID();
    try {
      const updated = await studioRequest<StudioProject>(`/workspaces/${wid}/projects/${project.id}/${action}`, {
        method: "POST", body: {}, revision: action !== "duplicate" ? project.revision : undefined,
        key: action === "duplicate" ? duplicateKey.current ?? undefined : undefined,
      });
      if (action === "duplicate") router.push(`/studio/project/${updated.id}/idea`);
      router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not change this project."); }
    finally { setBusy(false); }
  }
  return <div><div className="actions"><button className="button outline" disabled={busy} onClick={() => void run("duplicate")}>Duplicate</button>
    <button className="button outline" disabled={busy || project.status === "generating"} onClick={() => void run(project.status === "archived" ? "restore" : "archive")}>
      {project.status === "archived" ? "Restore" : "Archive"}</button></div>
    {message && <p className="notice error" role="alert">{message}</p>}</div>;
}

export function SettingsForm({ workspace, user, preferenceRevision, onboarding }: {
  workspace: { id: string; name: string; timezone: string; defaults: Defaults; revision: number };
  user: { name: string; email: string }; preferenceRevision: number; onboarding: boolean;
}) {
  const router = useRouter();
  const [feedback, setFeedback] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revisions, setRevisions] = useState({ workspace: workspace.revision, preference: preferenceRevision });
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setFeedback("");
    setFailed(false);
    try {
      const timezone = data.get("timezone");
      if (data.get("profileName") !== user.name) await authRequest("update-user", { name: data.get("profileName") });
      const changed = await studioRequest<{ revision: number }>(`/workspaces/${workspace.id}`, {
        method: "PATCH", revision: revisions.workspace, body: { name: data.get("name"), timezone, defaults: {
          ...workspace.defaults, durationSec: Number(data.get("duration")), voiceKey: data.get("voice"),
        } },
      });
      setRevisions(value => ({ ...value, workspace: changed.revision }));
      const preference = await studioRequest<{ revision: number }>("/me/preferences", {
        method: "PATCH", revision: revisions.preference, body: { timezone, uiPreferences: { onboarded: true } },
      });
      setRevisions({ workspace: changed.revision, preference: preference.revision });
      setFeedback("Settings saved.");
      if (onboarding) router.replace("/studio");
      router.refresh();
    } catch (error) { setFailed(true); setFeedback(error instanceof Error ? error.message : "Could not save settings."); }
    finally { setBusy(false); }
  }
  return <div className="split"><form onSubmit={save} className="surface stack">
    <h2>Profile and defaults</h2><div className="form-row"><label>Name<input name="profileName" required maxLength={100} defaultValue={user.name} /></label>
      <label>Email<input type="email" value={user.email} readOnly /></label></div>
    <label>Studio name<input name="name" required maxLength={100} defaultValue={workspace.name} /></label>
    <label>Time zone<input name="timezone" required maxLength={80} defaultValue={workspace.timezone} placeholder="Asia/Kolkata" /></label>
    <div className="form-row"><label>Default length<select name="duration" defaultValue={workspace.defaults.durationSec}><option value={60}>60 seconds</option><option value={90}>90 seconds</option></select></label>
      <label>Default narrator<select name="voice" defaultValue={workspace.defaults.voiceKey}>{voiceOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label></div>
    {feedback && <p role={failed ? "alert" : "status"} className={failed ? "notice error" : "notice"}>{feedback}</p>}
    <div><button className="button primary" disabled={busy}>{busy ? "Saving…" : onboarding ? "Open my studio" : "Save settings"}</button></div>
  </form>{!onboarding && <div className="stack">
    <PasswordForm />
    <div className="surface stack"><h2>Connections</h2><div className="project-row"><strong>Instagram Reels</strong><span className="tag">Not connected</span></div>
      <p className="subtle">Publishing and scheduling require an eligible Instagram professional account.</p></div>
  </div>}</div>;
}

function PasswordForm() {
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState({ text: "", error: false });
  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setPending(true);
    try {
      await authRequest("change-password", { currentPassword: fields.get("current"), newPassword: fields.get("next"), revokeOtherSessions: true });
      form.reset();
      setFeedback({ text: "Password changed. Other sessions have been signed out.", error: false });
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Unable to change password.", error: true });
    } finally { setPending(false); }
  }
  return <form className="surface stack" onSubmit={update}><h2>Change password</h2>
    <PasswordInput label="Current password" name="current" autoComplete="current-password" required maxLength={128} />
    <PasswordInput label="New password" name="next" autoComplete="new-password" required minLength={12} maxLength={128} />
    {feedback.text && <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "notice error" : "notice"}>{feedback.text}</p>}
    <div><button className="button outline" disabled={pending}>{pending ? "Changing…" : "Change password"}</button></div>
  </form>;
}
