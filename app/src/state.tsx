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

/** The pages, and the list pane's two views over Home (S8, D186): Vault and Categories. */
export type Page = "home" | "find" | "inbox" | "vault" | "categories";

export type Then = {
  query?: string;
  paper?: string;
  manual?: Partial<ManualPaper_Deserialize>;
  /** Categories: open this category's list (a chip's click, CategoryChip). */
  category?: string;
  /** Categories: rename this row (a restored category's Rename, D181). */
  rename?: string;
};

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

// Heard from the start, so a lookup is known even when no paper view was open (a row's Save).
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
    return () => void watchers.delete(watch);
  }, []);
  return paper ? (lookups.get(paper) ?? null) : null;
}

// The completion moment (D136, D184). The core marks a paper processed as soon as it has a
// takeaway and a category; the interface plays the moment then, but never under your typing.
// Until it plays, the paper is held: lists and the sidebar's count still show it in the Inbox.
// Once played, its row's dot fills.
const held = new Set<string>();
/** Held papers the core already calls processed: the sidebar's count keeps them in the Inbox. */
const heldDone = new Set<string>();
const played = new Set<string>();
const momentWatchers = new Set<() => void>();
const tell = () => momentWatchers.forEach((w) => w());

/** You're typing the takeaway of a paper that has a category: if it becomes processed, wait. */
export function holdMoment(id: string, done = false) {
  held.add(id);
  if (done) heldDone.add(id);
  tell();
}
export function playMoment(id: string) {
  held.delete(id);
  heldDone.delete(id);
  played.add(id);
  tell();
}
/** Nothing to play (it isn't processed), or it went back to the Inbox: its next moment plays again. */
export function forgetMoment(id: string) {
  held.delete(id);
  heldDone.delete(id);
  played.delete(id);
  tell();
}

export function useMoments(): {
  held: ReadonlySet<string>;
  heldDone: ReadonlySet<string>;
  played: ReadonlySet<string>;
} {
  const [, redraw] = useState(0);
  useEffect(() => {
    const watch = () => redraw((n) => n + 1);
    momentWatchers.add(watch);
    return () => void momentWatchers.delete(watch);
  }, []);
  return { held, heldDone, played };
}
