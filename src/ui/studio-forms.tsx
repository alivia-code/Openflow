"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { authRequest, studioRequest, StudioRequestError } from "./client-api";
import { PasswordInput } from "./password-input";
import { MediaPlayer } from "./media-player";
import { saveBeforeSignOut, useDraftNavigation } from "./draft-navigation";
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
  const [busy, setBusy] = useState(false);
  return <><button className="text-button" disabled={busy} onClick={async () => {
    setBusy(true);
    setError("");
    try {
      try { await saveBeforeSignOut(); }
      catch { setError("Save your edits before signing out."); return; }
      await authRequest("sign-out", {});
      window.location.replace("/access");
    } catch { setError("Sign-out failed. Try again."); }
    finally { setBusy(false); }
  }}>Sign out</button>{error && <span role="alert">{error}</span>}</>;
}

type IdeaDraft = { title: string; brief: string; settings: Pick<Settings, "voiceKey" | "durationSec"> };

export function IdeaForm({ wid, defaults, project, children }: {
  wid: string; defaults: Defaults; project?: StudioProject; children?: ReactNode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState<IdeaDraft>(() => ({
    title: project?.title ?? "", brief: project?.brief ?? "",
    settings: { voiceKey: project?.settings.voiceKey ?? defaults.voiceKey, durationSec: project?.settings.durationSec ?? defaults.durationSec },
  }));
  const [latest, setLatest] = useState(project);
  const [listen, setListen] = useState(false);
  const [saveState, setSaveState] = useState<"Saved" | "Unsaved changes" | "Saving…" | "Save failed" | "Conflict">("Saved");
  const create = useRef<{ signature: string; key: string } | null>(null);
  const revision = useRef(project?.revision ?? 1);
  const pending = useRef(draft);
  const saved = useRef(JSON.stringify(draft));
  const inFlight = useRef<Promise<void> | null>(null);
  const current = latest && project && latest.revision >= project.revision ? latest : project;
  const collection = `/workspaces/${wid}/projects`;
  const path = project ? `${collection}/${project.id}` : undefined;
  const conflict = saveState === "Conflict";
  const locked = Boolean(current && (current.status === "archived" || current.activeGenerationJobId));

  const savePending = useCallback(async () => {
    if (!path) return;
    while (inFlight.current) await inFlight.current;
    const value = pending.current;
    const signature = JSON.stringify(value);
    if (signature === saved.current) { setSaveState("Saved"); return; }
    setSaveState("Saving…");
    setMessage("");
    const request = (async () => {
      const updated = await studioRequest<StudioProject>(path, {
        method: "PATCH", revision: revision.current,
        body: { ...value, title: value.title.trim(), brief: value.brief.trim() },
      });
      revision.current = updated.revision;
      saved.current = signature;
      setLatest(updated);
      setSaveState(signature === JSON.stringify(pending.current) ? "Saved" : "Unsaved changes");
    })();
    inFlight.current = request;
    try {
      await request;
    } catch (error) {
      const stale = error instanceof StudioRequestError && error.status === 409;
      setSaveState(stale ? "Conflict" : "Save failed");
      setMessage(stale ? "This project changed elsewhere. Copy your unsaved edits before reloading."
        : error instanceof Error ? error.message : "Unable to save this project.");
      throw error;
    } finally {
      inFlight.current = null;
    }
  }, [path]);

  const flush = useCallback(async () => {
    do { await savePending(); }
    while (JSON.stringify(pending.current) !== saved.current);
  }, [savePending]);

  useEffect(() => {
    if (!path || locked || busy || saveState !== "Unsaved changes" || !draft.title.trim() || !draft.brief.trim()) return;
    const timer = setTimeout(() => void flush().catch(() => undefined), 650);
    return () => clearTimeout(timer);
  }, [path, locked, busy, saveState, draft, flush]);

  const restorePending = useCallback((value: IdeaDraft, stale: boolean) => {
    pending.current = value;
    setDraft(value);
    setSaveState(stale ? "Conflict" : "Unsaved changes");
    if (stale) setMessage("This project changed elsewhere. Copy your unsaved edits before reloading.");
  }, []);
  useDraftNavigation({ scope: path ? path + "/idea" : undefined, pending, saved, revision, inFlight,
    blocked: busy || conflict || locked, flush, restore: restorePending });

  function edit(value: Partial<IdeaDraft>) {
    pending.current = { ...pending.current, ...value };
    setDraft(pending.current);
    if (project && !conflict) setSaveState("Unsaved changes");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || conflict || busy) return;
    setBusy(true);
    setMessage("");
    try {
      let targetId = project?.id;
      if (project) {
        await flush();
      } else {
        const body = { ...pending.current, title: pending.current.title.trim(), brief: pending.current.brief.trim() };
        const signature = JSON.stringify(body);
        if (create.current?.signature !== signature) create.current = { signature, key: crypto.randomUUID() };
        const created = await studioRequest<StudioProject>(collection, { method: "POST", key: create.current.key, body });
        targetId = created.id;
      }
      router.push(`/studio/project/${targetId}/storyboard`);
      router.refresh();
    } catch (error) {
      if (!project) setMessage(error instanceof Error ? error.message : "Unable to save this project.");
    } finally { setBusy(false); }
  }

  const { title, brief, settings: { voiceKey: voice, durationSec } } = draft;
  const form = <form onSubmit={save} className="surface stack">
    {project && <div className="panel-title">
      <span className="eyebrow">Project details</span>
      <span className="tag autosave-status" role={saveState === "Save failed" || conflict ? "alert" : "status"}>{saveState}</span>
    </div>}
    <label>Project title<input name="title" maxLength={150} required value={title}
      onChange={event => edit({ title: event.target.value })}
      placeholder="Give your video a title" disabled={locked || busy} /></label>
    <label>Brief<textarea name="brief" maxLength={10_000} required value={brief}
      onChange={event => edit({ brief: event.target.value })}
      placeholder="Example: Explain compound interest to first-time savers using one simple chart." disabled={locked || busy} /></label>
    <div className="form-row"><label>Length<select name="duration" value={durationSec}
      onChange={event => edit({ settings: { ...pending.current.settings, durationSec: Number(event.target.value) as Defaults["durationSec"] } })} disabled={locked || busy}>
      <option value={60}>60 seconds</option><option value={90}>90 seconds</option></select></label>
      <label>Narrator<select value={voice}
        onChange={event => { edit({ settings: { ...pending.current.settings, voiceKey: event.target.value as Defaults["voiceKey"] } }); setListen(false); }} disabled={locked || busy}>
        {voiceOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label></div>
    <div className="actions"><span className="tag">Vertical · 9:16</span><span className="tag">Editorial</span>
      <button className="text-button" type="button" onClick={() => setListen(!listen)}>{listen ? "Hide voice sample" : "Listen to voice"}</button></div>
    {listen && <MediaPlayer key={voice} kind="audio" label="Voice sample" onClose={() => setListen(false)}
      src={`/api/v1/workspaces/${wid}/voice-samples/${voice.endsWith("_female") ? "female" : "male"}`} />}
    {locked && <p className="subtle">Restore the project or wait until generation ends before changing these settings.</p>}
    {message && <p className="notice error" role="alert">{message}</p>}
    {conflict && <div><button type="button" className="button outline" onClick={() => window.location.reload()}>Reload latest</button></div>}
    {!locked && <div><button disabled={busy || conflict} className="button primary">{busy ? "Saving…" : "Save and open storyboard"}</button></div>}
  </form>;
  if (!current) return form;
  return <>
    <div className="studio-heading"><div><h1>Idea</h1><p className="subtle">{current.title}</p></div>
      <ProjectActions wid={wid} project={current} disabled={busy || conflict} onBusy={setBusy}
        prepare={async () => { if (!locked) await flush(); return revision.current; }}
        onUpdate={updated => { revision.current = updated.revision; setLatest(updated); }} />
    </div>
    <div className="split work-area">{form}{children}</div>
  </>;
}

export function ProjectActions({ wid, project, compact, disabled, prepare, onBusy, onUpdate }: {
  wid: string; project: Pick<StudioProject, "id" | "status" | "revision">; compact?: boolean; disabled?: boolean;
  prepare?: () => Promise<number>; onBusy?: (busy: boolean) => void; onUpdate?: (project: StudioProject) => void;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const duplicateKey = useRef<string | null>(null);
  async function run(action: "duplicate" | "archive" | "restore") {
    setBusy(true);
    onBusy?.(true);
    setMessage("");
    try {
      const revision = prepare ? await prepare() : project.revision;
      if (action === "duplicate" && !duplicateKey.current) duplicateKey.current = crypto.randomUUID();
      const updated = await studioRequest<StudioProject>(`/workspaces/${wid}/projects/${project.id}/${action}`, {
        method: "POST", body: {}, revision: action !== "duplicate" ? revision : undefined,
        key: action === "duplicate" ? duplicateKey.current ?? undefined : undefined,
      });
      if (action === "duplicate") {
        duplicateKey.current = null;
        if (!compact) router.push(`/studio/project/${updated.id}/idea`);
      } else {
        onUpdate?.(updated);
      }
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not change this project.");
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }
  return <div className={compact ? "project-row-actions" : "stack"}>
    <div className="actions">
      <button type="button" className="button outline" disabled={busy || disabled} onClick={() => void run("duplicate")}>Duplicate</button>
      <button type="button" className="button outline" disabled={busy || disabled || project.status === "generating"}
        onClick={() => void run(project.status === "archived" ? "restore" : "archive")}>
        {project.status === "archived" ? "Restore" : "Archive"}
      </button>
    </div>
    {message && <p className="notice error" role="alert">{message}</p>}
  </div>;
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
