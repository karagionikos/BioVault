// What the shell shares with its pages: the toast, each paper's lookup as it arrives, whether the
// device is online, and moving between pages. The vault itself stays in the core: pages query it
// and query again when `vaultChanged` arrives (docs/04).

import { createContext, useContext, useEffect, useState } from "react";
import {
  events,
  type ManualPaper_Deserialize,
  type Source,
  type SourceError,
} from "./bindings.gen";
import type { Toast } from "./components/feedback";

export type Page = "home" | "find" | "inbox";

export type Then = { query?: string; paper?: string; manual?: Partial<ManualPaper_Deserialize> };

/**
 * Set while a form holds something you typed (the manual form): leaving the page asks first
 * (D147). It resolves to whether leaving may go on.
 */
export const leaving: { guard: (() => Promise<boolean>) | null } = { guard: null };

export type Shell = {
  toast: (toast: Toast) => void;
  /** Moves to a page: with a query (Find papers), a paper to open, or a paper to add by hand (Inbox). */
  go: (page: Page, then?: Then) => void;
  openSettings: () => void;
  online: boolean;
  /** A request failed with no connection; a request that succeeds clears it (D145). */
  reportOffline: (offline: boolean) => void;
  emailSaved: boolean;
};

export const ShellContext = createContext<Shell | null>(null);

export function useShell(): Shell {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error("useShell outside the shell");
  return shell;
}

/** Calls `f` whenever the vault changes, and once now. */
export function useVault(f: () => void) {
  useEffect(() => {
    f();
    const off = events.vaultChanged.listen(() => f());
    return () => void off.then((unlisten) => unlisten());
  }, [f]);
}

export type Lookup = {
  pending: Source[];
  /** Every source asked so far: Read waits for Unpaywall's answer when it was asked (D153). */
  asked: Source[];
  failed: SourceError[];
  done: boolean;
  refresh: boolean;
};

const lookups = new Map<string, Lookup>();
const watchers = new Set<() => void>();
let listening = false;

/**
 * A lookup is starting (a save or a refresh), so its line can say so before the first answer. A
 * save's first answers can arrive before the save returns the paper's id: those are kept.
 */
export function startLookup(paper: string, refresh: boolean) {
  const running = lookups.get(paper);
  if (running && !running.done) running.refresh = refresh;
  else lookups.set(paper, { pending: [], asked: [], failed: [], done: false, refresh });
  watchers.forEach((w) => w());
}

/** A paper's lookup as it arrives (D153): the sources being asked now, and those that failed. */
export function useLookup(paper: string | null): Lookup | null {
  const [, redraw] = useState(0);
  useEffect(() => {
    const watch = () => redraw((n) => n + 1);
    watchers.add(watch);
    if (!listening) {
      listening = true;
      void events.detailsEvent.listen(({ payload }) => {
        const before = lookups.get(payload.paper);
        const asked = new Set([...(before?.asked ?? []), ...payload.pending]);
        lookups.set(payload.paper, {
          pending: payload.pending,
          asked: [...asked],
          failed: payload.failed,
          done: payload.done,
          refresh: before?.refresh ?? false,
        });
        watchers.forEach((w) => w());
      });
    }
    return () => void watchers.delete(watch);
  }, []);
  return paper ? (lookups.get(paper) ?? null) : null;
}

/**
 * Read appears once Unpaywall has answered, so its words never change under the pointer, or when
 * the lookup ends if Unpaywall failed or couldn't be asked (D153).
 */
export function readReady(lookup: Lookup | null): boolean {
  if (!lookup || lookup.done) return true;
  const asked = lookup.asked.includes("Unpaywall");
  return (
    asked &&
    !lookup.pending.includes("Unpaywall") &&
    !lookup.failed.some((f) => f.source === "Unpaywall")
  );
}
