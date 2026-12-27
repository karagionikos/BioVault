// An export or an import that runs (S13, D242, D243): kept here, not in Settings, so an export goes
// on when Settings closes, and its end is told by a toast then.

import { useEffect, useState } from "react";
import {
  commands,
  events,
  type Contents,
  type ExportFailure,
  type ExportFormat,
  type ImportCheck,
  type ImportEvent,
  type ImportRefusal,
} from "./bindings.gen";
import { closing, type Shell } from "./state";
import { count, list, some } from "./lib/format";
import { APP } from "./lib/app";

export type Outcome =
  { kind: "Saved"; name: string; missing: number } | { kind: "Failed"; why: ExportFailure };

type State = {
  /** Asked for, from Windows' dialog on. */
  exporting: ExportFormat | null;
  /** It has started writing. */
  progress: { done: number; total: number } | null;
  /** How each format's last export ended, until you leave the section. */
  ended: Partial<Record<ExportFormat, Outcome>>;
  /** The zip you chose is being read and checked, or imported. */
  importing: ImportEvent | null;
  choosing: boolean;
  /** What the zip holds: Import, or Cancel. */
  checked: Extract<ImportCheck, { kind: "Ready" }> | null;
  imported: { kind: "Done"; contents: Contents } | { kind: "Refused"; why: string } | null;
};

const nothing: State = {
  exporting: null,
  progress: null,
  ended: {},
  importing: null,
  choosing: false,
  checked: null,
  imported: null,
};
let state = nothing;
const watchers = new Set<() => void>();
const set = (change: Partial<State>) => {
  state = { ...state, ...change };
  watchers.forEach((w) => w());
};

void events.exportEvent.listen(({ payload }) => {
  if (state.exporting === payload.format)
    set({ progress: { done: payload.done ?? 0, total: payload.total ?? 0 } });
});
void events.importEvent.listen(({ payload }) => {
  if (state.choosing || state.importing) set({ importing: payload });
});

/** How many see the section now: the end of an export needs no toast there. */
let watching = 0;

/** The section's own view of it. Leaving it forgets how things ended. */
export function useExporting(): State {
  const [, redraw] = useState(0);
  useEffect(() => {
    const watch = () => redraw((n) => n + 1);
    watchers.add(watch);
    watching++;
    return () => {
      watchers.delete(watch);
      watching--;
      if (watching) return;
      if (state.checked) void commands.cancelImport();
      set({ ended: {}, imported: null, checked: null });
    };
  }, []);
  return state;
}

/** Whether a vault is being imported now: Settings stays open until it's over (D243). */
export function useImporting(): boolean {
  const [on, setOn] = useState(state.importing?.step === "Importing");
  useEffect(() => {
    const watch = () => setOn(state.importing?.step === "Importing");
    watchers.add(watch);
    return () => void watchers.delete(watch);
  }, []);
  return on;
}

/** "2 images are missing from your vault, so they aren't in it." (D245) */
export const missingWords = (n: number) =>
  n === 0
    ? ""
    : n === 1
      ? "1 image is missing from your vault, so it isn't in it."
      : `${count(n)} images are missing from your vault, so they aren't in it.`;

export const failedWords: Record<ExportFailure, string> = {
  DriveFull: "Couldn't save it: the drive is full. Your vault is fine.",
  NotAllowed: "Couldn't save it there: Windows doesn't allow it. Choose another folder.",
  Other: "Couldn't save it. Your vault is fine.",
};

export const refusedWords: Record<ImportRefusal, string> = {
  NotBioVault: `This isn't a ${APP} export. Choose the zip that “Your whole vault” saved.`,
  Damaged: "This file is damaged, so nothing was imported.",
  Newer: `This export is from a newer ${APP}. Update ${APP} first.`,
};

const exportedWords: Record<ExportFormat, string> = {
  Vault: "Exported your vault",
  Markdown: "Exported your notes",
  BibTex: "Exported your papers",
  Ris: "Exported your papers",
};

let exporting: Promise<unknown>;
let importing: Promise<unknown>;

/** Before the window closes: nothing half-written is left (F-14). */
export async function stopJobs() {
  if (state.progress) {
    void commands.cancelExport();
    await exporting;
  }
  if (state.importing?.step === "Importing") {
    void commands.cancelImport();
    await importing;
  }
}
closing.add(stopJobs);

/** Show in folder: the file it wrote last. */
export const showExport = (format: ExportFormat, shell: Shell) =>
  void commands
    .showExport(format)
    .catch(() => shell.toast({ text: "Couldn't show it. It may have been moved.", icon: "error" }));

/** Export…: one at a time. */
export async function startExport(format: ExportFormat, shell: Shell) {
  if (state.exporting) return;
  set({ exporting: format, progress: null, ended: { ...state.ended, [format]: undefined } });
  const job = commands.export(format).catch(() => ({ kind: "Failed", why: "Other" }) as const);
  exporting = job;
  const end = await job;
  set({ exporting: null, progress: null });
  if (end.kind === "Cancelled") return;
  if (watching) return set({ ended: { ...state.ended, [format]: end } });
  if (end.kind === "Failed") shell.toast({ text: failedWords[end.why], icon: "error" });
  else
    shell.toast({
      text: [exportedWords[format] + (end.missing ? "." : ""), missingWords(end.missing)]
        .filter(Boolean)
        .join(" "),
      icon: "check",
      action: { label: "Show in folder", run: () => showExport(format, shell) },
    });
}

/** Import…: the zip is chosen, read and checked; nothing is written yet. */
export async function chooseImport() {
  if (state.choosing || state.importing) return;
  set({ choosing: true, imported: null, checked: null });
  const found = await commands.chooseImport().catch(() => "unread" as const);
  const refused = (why: string) => ({ kind: "Refused", why }) as const;
  set({
    choosing: false,
    importing: null,
    checked: found !== "unread" && found?.kind === "Ready" ? found : null,
    imported:
      found === "unread"
        ? refused("Couldn't read this file. Nothing was changed.")
        : found?.kind === "Refused"
          ? refused(refusedWords[found.why])
          : null,
  });
}

export async function runImport() {
  set({ checked: null, importing: { step: "Importing", percent: 0 } });
  const job = commands.importVault().catch(() => ({ kind: "Failed" }) as const);
  importing = job;
  const end = await job;
  set({
    importing: null,
    imported:
      end.kind === "Cancelled"
        ? null
        : end.kind === "Done"
          ? end
          : {
              kind: "Refused",
              why:
                end.kind === "Damaged"
                  ? refusedWords.Damaged
                  : end.kind === "NotEmpty"
                    ? "Your vault isn't empty any more, so nothing was imported."
                    : "Couldn't import it. Nothing was changed.",
            },
  });
}

/** Cancel: an import that runs, or the zip that was checked. */
export function cancelImport() {
  void commands.cancelImport();
  if (state.checked) set({ checked: null });
}

/** "66 papers, 49 findings, 137 links, 3 leads, 12 categories and 23 images": none left out. */
export const contentsWords = (c: Contents) =>
  list([
    some(c.papers, "paper"),
    some(c.findings, "finding"),
    some(c.links, "link"),
    some(c.leads, "lead"),
    some(c.categories, "category", "categories"),
    some(c.images, "image"),
  ]);

/** "2 images were already missing from that vault." */
export const alreadyMissing = (n: number) =>
  n ? ` ${some(n, "image")} ${n === 1 ? "was" : "were"} already missing from that vault.` : "";

/** "66 papers, 3 leads and 12 categories": what makes the vault not empty, zeros left out. */
export const holdingWords = (h: { papers: number; leads: number; categories: number }) =>
  list(
    [
      h.papers && some(h.papers, "paper"),
      h.leads && some(h.leads, "lead"),
      h.categories && some(h.categories, "category", "categories"),
    ].filter((w): w is string => !!w),
  );
