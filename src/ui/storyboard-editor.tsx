"use client";

import { SceneMotion } from "./scene-motion";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { StoryboardContent, StoryboardIssue, StoryboardScene } from "../shared/storyboard";
import { storyboardIssues } from "../shared/storyboard";
import { studioRequest, StudioRequestError } from "./client-api";
import type { StudioProject } from "./studio-forms";

type Draft = { revision: number; content: StoryboardContent; issues: StoryboardIssue[] };
const historyDrafts = new Map<string, Promise<{ scenes: StoryboardScene[]; revision: number } | null>>();

function newScene(seconds: number): StoryboardScene {
  return {
    sceneId: crypto.randomUUID(), narration: "", estimatedDurationMs: seconds * 1000, component: "StatementScene",
    componentVersion: 1, props: { heading: "", onScreenText: "", values: [] }, elements: [], events: [], assetIds: [], claims: [], sources: [],
  };
}

function isSourceUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && value.length <= 1024;
  } catch { return false; }
}

export function StoryboardEditor({ wid, project, initial, versions, approved }: {
  wid: string; project: StudioProject; initial: Draft | null; versions: { id: string; versionNo: number }[]; approved: boolean;
}) {
  const router = useRouter();
  const [scenes, setScenes] = useState(initial?.content.scenes ?? []);
  const [selected, select] = useState(0);
  const [state, setState] = useState("Saved");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, markDirty] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [source, setSource] = useState("");
  const revision = useRef(initial?.revision ?? project.draftRevision);
  const saved = useRef(JSON.stringify(initial?.content.scenes ?? []));
  const pending = useRef(scenes);
  const inFlight = useRef<Promise<void> | null>(null);
  const path = `/workspaces/${wid}/projects/${project.id}`;
  const locked = project.status === "archived" || project.status === "generating";
  const scene = scenes[selected];
  const getContent = useCallback((items: StoryboardScene[]): StoryboardContent => ({
    schemaVersion: 1, title: initial?.content.title ?? project.title, locale: "en-IN",
    durationSec: project.settings.durationSec, aspectRatio: "9:16", themeKey: "editorial",
    voice: { key: project.settings.voiceKey, settingsHash: initial?.content.voice.settingsHash ?? "0".repeat(64) },
    scenes: items,
  }), [initial, project.settings.durationSec, project.settings.voiceKey, project.title]);
  const save = useCallback(async () => {
    while (inFlight.current) await inFlight.current;
    const items = pending.current;
    const signature = JSON.stringify(items);
    if (signature === saved.current) return;
    setState("Saving…");
    setError("");
    const request = (async () => {
      const result = await studioRequest<Draft>(path + "/storyboard/draft", { method: "PATCH", revision: revision.current, body: { content: getContent(items) } });
      revision.current = result.revision;
      saved.current = signature;
      setState(signature === JSON.stringify(pending.current) ? "Saved" : "Unsaved changes");
    })();
    inFlight.current = request;
    try { await request; } catch (reason) {
      setState("Save failed");
      setError(reason instanceof Error ? reason.message : "Unable to save storyboard.");
      if (reason instanceof StudioRequestError && reason.status === 409) setConflict(true);
      throw reason;
    } finally { inFlight.current = null; }
  }, [getContent, path]);
  const flush = useCallback(async () => {
    do { await save(); }
    while (JSON.stringify(pending.current) !== saved.current);
  }, [save]);
  useEffect(() => {
    if (locked || conflict || busy) return;
    const timer = setTimeout(() => void flush().catch(() => undefined), 650);
    return () => clearTimeout(timer);
  }, [scenes, flush, locked, conflict, busy]);
  useEffect(() => {
    const earlier = historyDrafts.get(path);
    if (!earlier) return;
    let active = true;
    void earlier.then(draft => {
      if (!active || !draft || historyDrafts.get(path) !== earlier || JSON.stringify(pending.current) !== saved.current) return;
      historyDrafts.delete(path);
      pending.current = draft.scenes;
      setScenes(draft.scenes);
      markDirty(true);
      setState("Unsaved changes");
      if (draft.revision !== revision.current) {
        setConflict(true);
        setError("The saved storyboard changed. Copy your unsaved edits before reloading the saved version.");
      }
    });
    return () => { active = false; };
  }, [path]);
  useEffect(() => {
    const editorPath = location.pathname;
    const hasPendingChanges = () => Boolean(inFlight.current) || JSON.stringify(pending.current) !== saved.current;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasPendingChanges()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const followLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search) || !hasPendingChanges()) return;
      event.preventDefault();
      if (!busy && !conflict) void flush().then(() => router.push(url.pathname + url.search + url.hash)).catch(() => undefined);
    };
    const saveOnHistoryNavigation = () => {
      if (location.pathname === editorPath || !hasPendingChanges() || historyDrafts.has(path)) return;
      const recover = () => ({ scenes: pending.current, revision: revision.current });
      const queued = busy || conflict ? Promise.resolve(recover()) : flush().then(() => null, recover);
      historyDrafts.set(path, queued);
      void queued.then(draft => { if (!draft && historyDrafts.get(path) === queued) historyDrafts.delete(path); });
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", followLink, true);
    window.addEventListener("popstate", saveOnHistoryNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", followLink, true);
      window.removeEventListener("popstate", saveOnHistoryNavigation, true);
      saveOnHistoryNavigation();
    };
  }, [busy, conflict, flush, path, router]);
  function change(next: StoryboardScene[]) {
    pending.current = next;
    markDirty(true);
    setScenes(next);
    setState("Unsaved changes");
  }
  function patch(value: Partial<StoryboardScene>) { change(scenes.map((item, index) => index === selected ? { ...item, ...value } : item)); }
  function move(direction: -1 | 1) {
    const next = selected + direction;
    if (next < 0 || next >= scenes.length) return;
    const values = [...scenes];
    [values[selected], values[next]] = [values[next], values[selected]];
    change(values); select(next);
  }
  const issues = storyboardIssues(getContent(scenes));
  async function approve() {
    setBusy(true);
    setError("");
    try {
      await flush();
      const { id, contentEpoch } = await studioRequest<{ id: string; contentEpoch: number }>(path + "/storyboard/versions", {
        method: "POST", body: { draftRevision: revision.current }, key: crypto.randomUUID(),
      });
      await studioRequest(path + `/storyboard/versions/${id}/approve`, {
        method: "POST", body: { expectedContentEpoch: contentEpoch, decision: "approved" }, key: crypto.randomUUID(),
      });
      router.push(`/studio/project/${project.id}/generate`);
      router.refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Approval failed."); }
    finally { setBusy(false); }
  }
  async function restore(id: string) {
    if (!window.confirm("Copy this version into the current draft? The draft will need fresh approval.")) return;
    setBusy(true);
    try {
      if (inFlight.current) await inFlight.current;
      await studioRequest(path + `/storyboard/versions/${id}/restore`, { method: "POST", body: {}, revision: revision.current, key: crypto.randomUUID() });
      window.location.reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to restore this storyboard."); }
    finally { setBusy(false); }
  }
  return <div className="split work-area"><div className="stack">
    <section className="surface stack">
      <div className="panel-title"><h2>Scenes</h2><span className="mono subtle" role="status">{state}</span></div>
      <div className="scene-tabs" aria-label="Scenes">{scenes.map((item, index) => <button type="button" className={`button ${index === selected ? "primary" : "outline"}`} key={item.sceneId}
        aria-pressed={index === selected} onClick={() => { select(index); setSource(""); }}>{item.props.heading || `Scene ${index + 1}`}</button>)}</div>
      <div className="actions">
        <button className="button outline" disabled={locked || scenes.length >= 12} onClick={() => {
          change([...scenes, newScene(project.settings.durationSec / 3)]); select(scenes.length);
        }}>+ Add scene</button>
        {scene && <><button className="button outline" disabled={locked || selected === 0} onClick={() => move(-1)}>Move left</button>
          <button className="button outline" disabled={locked || selected === scenes.length - 1} onClick={() => move(1)}>Move right</button>
          <button className="text-button" disabled={locked} onClick={() => { change(scenes.filter((_, index) => index !== selected)); select(Math.max(0, selected - 1)); }}>Remove scene</button></>}
      </div>
      {versions.length > 0 && <details><summary className="text-button">Storyboard versions</summary>
        {versions.map(version => <div className="project-row" key={version.id}><strong>Version {version.versionNo}</strong>
          <button type="button" className="button outline" disabled={busy || locked || conflict} onClick={() => void restore(version.id)}>Copy to draft</button></div>)}</details>}
    </section>
    {scene && <fieldset className="surface stack" disabled={locked || busy}>
      <label>Scene heading<input value={scene.props.heading} maxLength={100} onChange={event => patch({ props: { ...scene.props, heading: event.target.value } })} /></label>
      <label>Narration<textarea value={scene.narration} maxLength={280} onChange={event => patch({ narration: event.target.value })} /></label>
      <label>On-screen text<input value={scene.props.onScreenText} maxLength={150} onChange={event => patch({ props: { ...scene.props, onScreenText: event.target.value } })} /></label>
      <div className="form-row"><label>Visual style<select value={scene.component} onChange={event => patch({ component: event.target.value as StoryboardScene["component"] })}>
        <option value="TitleScene">Title reveal</option><option value="StatementScene">Editorial statement</option><option value="ChartScene">Bar chart</option></select></label>
        <label>Duration in seconds<input type="number" min={1} max={45} value={scene.estimatedDurationMs / 1000} onChange={event => {
          const duration = event.currentTarget.valueAsNumber;
          if (Number.isInteger(duration) && duration >= 1 && duration <= 45) patch({ estimatedDurationMs: duration * 1000 });
        }} /></label></div>
      {scene.component === "ChartScene" && <div className="form-row">{Array.from({ length: 3 }, (_, index) =>
        <label key={index}>Bar {index + 1}<input type="number" min={1} max={1_000_000} placeholder="Enter value" value={scene.props.values[index] ?? ""}
          onChange={event => {
            const value = event.currentTarget.valueAsNumber;
            if (!Number.isNaN(value) && value >= 1 && value <= 1_000_000) {
              const values = [...scene.props.values];
              values[Math.min(index, values.length)] = value;
              patch({ props: { ...scene.props, values } });
            }
          }} /></label>)}</div>}
      <label>Reveal on narration phrase<input value={scene.events[0]?.anchor.phrase ?? ""} maxLength={80} placeholder="For example, the first key phrase" onChange={event => {
        const phrase = event.target.value;
        patch({ elements: phrase ? [{ id: "reveal", type: scene.component === "ChartScene" ? "chart" : "text" }] : [],
          events: phrase ? [{ id: "reveal-event", targetId: "reveal", action: "reveal", anchor: { kind: "phrase", phrase, occurrence: scene.events[0]?.anchor.occurrence ?? 1 }, durationMs: 600 }] : [] });
      }} /></label>
      {scene.events[0] && <label>Phrase occurrence<input type="number" min={1} max={280} value={scene.events[0].anchor.occurrence} onChange={event => {
        const occurrence = event.currentTarget.valueAsNumber;
        const cue = scene.events[0];
        if (Number.isInteger(occurrence) && occurrence >= 1 && occurrence <= 280) {
          patch({ events: [{ ...cue, anchor: { ...cue.anchor, occurrence } }] });
        }
      }} /></label>}
      <div className="stack">
        <label>Evidence link<input type="url" value={source} onChange={event => setSource(event.target.value)} placeholder="https://…" /></label>
        <div className="actions"><button type="button" className="button outline" disabled={!isSourceUrl(source) || scene.sources.length >= 4}
          onClick={() => { patch({ sources: [...scene.sources, { id: crypto.randomUUID(), url: source, title: new URL(source).hostname.slice(0, 150) }] }); setSource(""); }}>Attach source</button>
          <span className="subtle">Links are saved with the scene for your review.</span></div>
        {scene.sources.map(item => <div key={item.id} className="project-row"><a className="link-line" href={item.url} rel="noopener noreferrer" target="_blank">{item.title}</a>
          <button type="button" className="text-button" onClick={() => patch({ sources: scene.sources.filter(record => record.id !== item.id) })}>Remove source</button></div>)}
      </div>
    </fieldset>}
    {error && <p className="notice error" role="alert">{error}</p>}
    {conflict && <div><button className="button outline" onClick={() => window.location.reload()}>Reload saved storyboard</button></div>}
    {(!scenes.length || dirty || !approved) && issues.length > 0 && <ul className="notice" aria-label="Storyboard checks">{issues.map(issue => <li key={issue.path + issue.code}>{issue.message}</li>)}</ul>}
    <div className="actions">{!locked && !conflict && <>
      <button className="button outline" disabled={busy} onClick={() => void flush().catch(() => undefined)}>Save changes</button>
      <button className="button primary" disabled={busy || issues.some(issue => issue.severity === "critical")} onClick={() => void approve()}>{busy ? "Approving…" : "Approve storyboard"}</button>
    </>}</div>
  </div><aside className="stack"><div className="panel-title"><h2>Storyboard preview</h2><span className="tag">9:16</span></div>
    <SceneMotion key={scene?.sceneId} label={scene ? `Scene ${selected + 1} of ${scenes.length}` : "Storyboard"}
      heading={scene?.props.heading || project.title}
      caption={scene?.props.onScreenText || (scene ? "Add on-screen text to preview it here." : "Add a scene to see its layout.")}
      values={scene?.component === "ChartScene" ? scene.props.values : undefined} />
  </aside></div>;
}
