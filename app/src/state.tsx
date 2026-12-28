// What the shell shares with its pages: the toast, each paper's lookup as it arrives, whether the
// device is online, and moving between pages. The vault itself stays in the core: pages query it
// and query again when `vaultChanged` arrives (docs/04).

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  events,
  type ManualPaper_Deserialize,
  type Paper,
  type Reading,
  type RelatedItem,
  type Source,
  type SourceError,
} from "./bindings.gen";
import type { Toast } from "./components/feedback";
import type { SettingsAt } from "./settings/SettingsDialog";

/** The pages: Home, the map, and the list pane's two views beside it (S7, S8, D186) among them. */
export type Page = "home" | "map" | "find" | "inbox" | "vault" | "categories";
/** The pages the map is in front on, bare or beside a list. */
export const withMap = (page: Page) => page === "map" || page === "vault" || page === "categories";

export type Then = {
  query?: string;
  paper?: string;
  manual?: Partial<ManualPaper_Deserialize>;
  /** Inbox: edit this hand-entered paper's details, with `paper` its id (D150). */
  edit?: Paper;
  /** Inbox: start a new lead, with the link it came from (Add link, D209). */
  lead?: { link: string | null };
  /** Categories: open this category's list (a chip's click, CategoryChip). */
  category?: string;
  /** Categories: rename this row (a restored category's Rename, D181). */
  rename?: string;
  /** Vault: search it for these words (Home's box in My vault, D99, D211). Map: its docked bar's. */
  search?: string;
  /** Vault: search within the filters that are on (the map's docked bar, D195). */
  within?: boolean;
  /** Map: bring this paper into view and play its moment (D136). */
  show?: string;
};

/**
 * Set while a form holds something you typed (the manual form): leaving the page asks first
 * (D147). It resolves to whether leaving may go on.
 */
export const leaving: { guard: (() => Promise<boolean>) | null } = { guard: null };

/** Does `go`, once a form with anything typed may be left. */
export function afterLeaving(go: () => void) {
  if (leaving.guard) void leaving.guard().then((ok) => ok && go());
  else go();
}

/**
 * What the window does before it closes, in `TitleBar`: a page adds what it still has to tell the
 * core (Related's unanswered suggestions, D66). It waits for the ones that take time (an export).
 */
export const closing = new Set<() => void | Promise<void>>();

/** Your recent searches changed in Settings (D236): Find papers shows them. */
export const searchesChanged = new Set<() => void>();

// Where Home's box searches: the one you used last, on this device (D99). At first, new papers.
export type Scope = "vault" | "find";
const SCOPE = "search-scope";
export const lastScope = (): Scope => (localStorage.getItem(SCOPE) === "vault" ? "vault" : "find");
export const rememberScope = (scope: Scope) => localStorage.setItem(SCOPE, scope);

export type Shell = {
  toast: (toast: Toast) => void;
  /** Moves to a page: with a query (Find papers), a paper to open, or a paper to add by hand (Inbox). */
  go: (page: Page, then?: Then) => void;
  /** Settings: at General, or at a section, with the caret in a field (D234). */
  openSettings: (at?: SettingsAt) => void;
  online: boolean;
  /** A request failed with no connection; a request that succeeds clears it (D145). */
  reportOffline: (offline: boolean) => void;
  emailSaved: boolean;
  /** The map is in front: what happens to a dot shows there, with no toast (D136). */
  onMap?: boolean;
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

/**
 * After a delete, focus goes to the next row (D150) once the list no longer has the deleted paper:
 * the reload and Delete's own reply can come in either order. `papers`: as the list shows them.
 */
export function useFocusAfterDelete(list: string, papers: { id: string }[]) {
  const shown = useRef(papers);
  /** As it was before its last change: the deleted one may have left it already. */
  const before = useRef(papers);
  const after = useRef<{ gone: string; next: string } | null>(null);
  const focus = useCallback(() => {
    const { gone, next } = after.current ?? {};
    if (!next || shown.current.some((p) => p.id === gone)) return;
    after.current = null;
    document.querySelector<HTMLElement>(`${list} [role=row][data-key="${next}"]`)?.focus();
  }, [list]);
  const order = papers.map((p) => p.id).join(" ");
  useEffect(() => {
    if (shown.current.map((p) => p.id).join(" ") !== order) before.current = shown.current;
    shown.current = papers;
    focus();
  }, [papers, order, focus]);
  return (gone: string) => {
    const has = (list: { id: string }[]) => list.some((p) => p.id === gone);
    const list = has(shown.current) ? shown.current : before.current;
    const at = list.findIndex((p) => p.id === gone);
    const next = list[at + 1] ?? list[at - 1];
    after.current = next && { gone, next: next.id };
    focus();
  };
}

/**
 * How much of the vault the reading model has read, to say so (`ReadingProvider`). `busy`: there is
 * still something to read, said or not.
 */
export const ReadingContext = createContext<{ reading: Reading | null; busy: boolean }>({
  reading: null,
  busy: false,
});
export const useReading = () => useContext(ReadingContext);

/** What was still unanswered in the papers you just left: Back finds it there at once (D200). */
export const leftRelated = new Map<string, RelatedItem[]>();
export function leaveRelated(paper: string, items: RelatedItem[]) {
  leftRelated.delete(paper);
  if (items.length) leftRelated.set(paper, items);
  if (leftRelated.size > 10) leftRelated.delete([...leftRelated.keys()][0]);
}

// The papers you opened last, for Link to…'s empty field (LinkTarget, D199): on this device only.
const OPENED = "opened-papers";
export function openedLately(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(OPENED) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}
export function rememberOpened(id: string) {
  const others = openedLately().filter((other) => other !== id);
  localStorage.setItem(OPENED, JSON.stringify([id, ...others].slice(0, 8)));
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
let held: ReadonlySet<string> = new Set();
/** Held papers the core already calls processed: the sidebar's count keeps them in the Inbox. */
const heldDone = new Set<string>();
const played = new Set<string>();
const momentWatchers = new Set<() => void>();
const tell = () => momentWatchers.forEach((w) => w());
/** A new set when it changes, so the map, which is drawn from it, is drawn again. */
function hold(id: string, on: boolean) {
  if (held.has(id) === on) return;
  held = new Set(on ? [...held, id] : [...held].filter((other) => other !== id));
}

/** Its moment waits, or has played: the same paper open on another page plays it once (D184). */
export const momentTaken = (id: string) => held.has(id) || played.has(id);
/** You're typing the takeaway of a paper that has a category: if it becomes processed, wait. */
export function holdMoment(id: string, done = false) {
  hold(id, true);
  if (done) heldDone.add(id);
  tell();
}
export function playMoment(id: string) {
  hold(id, false);
  heldDone.delete(id);
  played.add(id);
  tell();
}
/** Nothing to play (it isn't processed), or it went back to the Inbox: its next moment plays again. */
export function forgetMoment(id: string) {
  hold(id, false);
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
