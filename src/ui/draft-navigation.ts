"use client";

import { useRouter } from "next/navigation";
import { useEffect, type RefObject } from "react";

type Snapshot<T> = { value: T; revision: number };
const historyDrafts = new Map<string, Promise<Snapshot<unknown> | null>>();
let beforeSignOut: (() => Promise<void>) | undefined;

export async function saveBeforeSignOut() {
  await beforeSignOut?.();
}

export function useDraftNavigation<T>({ scope, pending, saved, revision, inFlight, blocked, flush, restore }: {
  scope?: string;
  pending: RefObject<T>;
  saved: RefObject<string>;
  revision: RefObject<number>;
  inFlight: RefObject<unknown>;
  blocked: boolean;
  flush: () => Promise<void>;
  restore: (value: T, stale: boolean) => void;
}) {
  const router = useRouter();
  useEffect(() => {
    if (!scope) return;
    // Each scope identifies one draft type and resource for the lifetime of this tab.
    const earlier = historyDrafts.get(scope) as Promise<Snapshot<T> | null> | undefined;
    if (!earlier) return;
    let active = true;
    void earlier.then(draft => {
      if (!active || !draft || historyDrafts.get(scope) !== earlier || JSON.stringify(pending.current) !== saved.current) return;
      historyDrafts.delete(scope);
      restore(draft.value, draft.revision !== revision.current);
    });
    return () => { active = false; };
  }, [scope, pending, saved, revision, restore]);

  useEffect(() => {
    if (!scope) return;
    const editorPath = location.pathname;
    const hasPendingChanges = () => Boolean(inFlight.current) || JSON.stringify(pending.current) !== saved.current;
    const saveForSignOut = async () => {
      if (!hasPendingChanges()) return;
      if (blocked) throw new Error("Unsaved edits need attention.");
      await flush();
    };
    beforeSignOut = saveForSignOut;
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
      if (!blocked) void flush().then(() => {
        if (location.pathname !== editorPath) return;
        router.push(url.pathname + url.search + url.hash);
        router.refresh();
      }).catch(() => undefined);
    };
    const saveOnHistoryNavigation = () => {
      if (location.pathname === editorPath || !hasPendingChanges() || historyDrafts.has(scope)) return;
      const snapshot = () => ({ value: pending.current, revision: revision.current });
      const queued = blocked ? Promise.resolve(snapshot()) : flush().then(() => null, snapshot);
      historyDrafts.set(scope, queued);
      void queued.then(draft => { if (!draft && historyDrafts.get(scope) === queued) historyDrafts.delete(scope); });
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", followLink, true);
    window.addEventListener("popstate", saveOnHistoryNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", followLink, true);
      window.removeEventListener("popstate", saveOnHistoryNavigation, true);
      if (beforeSignOut === saveForSignOut) beforeSignOut = undefined;
      saveOnHistoryNavigation();
    };
  }, [blocked, flush, inFlight, pending, revision, router, saved, scope]);
}
