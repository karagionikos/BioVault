// Adding by identifier (S3, D147, D149, D159, D164): looking an identifier up and saving the
// paper, for the Add by DOI or PMID popover and the search box (adding.tsx).

import { useEffect, useRef, useState } from "react";
import {
  commands,
  events,
  type Identifier,
  type ManualPaper_Deserialize,
  type Source,
  type SourceError,
  type SourceRecord,
} from "./bindings.gen";
import { CompareDialog } from "./dialogs/CompareDialog";
import { allOffline } from "./lib/format";
import { useShell, type Shell } from "./state";
import { kept, undone } from "./lib/kept";

export const idNames: Record<Identifier["kind"], string> = {
  Doi: "DOI",
  Pmid: "PMID",
  Pmcid: "PMCID",
  OpenAlex: "OpenAlex ID",
};

export type AddState =
  | { kind: "idle" }
  | { kind: "adding"; pending: Source[] }
  | { kind: "notFound"; id: Identifier }
  | { kind: "failed"; id: Identifier; failed: SourceError[]; asked: Source[] }
  | { kind: "waiting"; id: Identifier };

/** What the manual form starts with when you add by hand after a lookup (D147). */
export function manualFrom(id: Identifier | null): Partial<ManualPaper_Deserialize> {
  if (!id) return {};
  if (id.kind === "Doi") return { doi: id.value };
  if (id.kind === "Pmid") return { pmid: id.value };
  if (id.kind === "Pmcid") return { pmcid: id.value };
  return {};
}

/** To Trash, as a paper's menu and Del on its row do it (D265); the page says so, and moves the focus. */
export const deletePaper = (id: string) =>
  kept(() => commands.deletePaper(id), "Couldn't delete the paper.");

/** "Moved to Trash · Undo": Undo restores the paper, then `restored` opens it again (D149, D150). */
export function trashedToast(shell: Shell, id: string, restored: () => void) {
  shell.toast({
    text: "Moved to Trash",
    action: {
      label: "Undo",
      undo: true,
      run: () => undone(() => commands.restorePaper(id)).then(restored),
    },
  });
}

/**
 * "Saved to the Inbox · Undo": Undo moves the paper to Trash, and that toast's Undo restores it
 * (D149). `back` lets the page that saved it put its row back (Find papers, D178).
 */
export function savedToast(
  shell: Shell,
  id: string,
  text = "Saved to the Inbox",
  back?: () => void,
) {
  shell.toast({
    text,
    icon: "check",
    action: {
      label: "Undo",
      undo: true,
      run: () =>
        undone(() => commands.deletePaper(id)).then(() => {
          back?.();
          trashedToast(shell, id, () => shell.go("inbox", { paper: id }));
        }),
    },
  });
}

let lookups = 0;

/**
 * Looks an identifier up and saves the paper. A found paper opens on the Inbox page (D147); one
 * you have opens there too ("Already in your vault"); a likely one asks first.
 */
export function useAdder(onSaved?: () => void) {
  const shell = useShell();
  const [state, setState] = useState<AddState>({ kind: "idle" });
  const [compare, setCompare] = useState<{
    id: string;
    mine: SourceRecord;
    record: SourceRecord;
  } | null>(null);
  // Offline, adding waits and runs when the connection is back (D147): the last one only.
  const waiting = useRef<(() => void) | null>(null);
  const stopWaiting = () => {
    if (waiting.current) window.removeEventListener("online", waiting.current);
    waiting.current = null;
  };
  useEffect(() => stopWaiting, []);
  // The lookup the text is still about: once you type something else, no answer of an older one
  // touches the box.
  const asking = useRef(0);
  const wait = (id: Identifier) => {
    setState({ kind: "waiting", id });
    waiting.current = () => void add(id);
    window.addEventListener("online", waiting.current);
  };

  const add = async (id: Identifier) => {
    stopWaiting();
    if (!navigator.onLine) return wait(id);
    const lookup = ++lookups;
    asking.current = lookup;
    const asked = new Set<Source>();
    setState({ kind: "adding", pending: [] });
    const off = await events.lookupEvent.listen(({ payload }) => {
      if (payload.lookup !== lookup || asking.current !== lookup) return;
      payload.pending.forEach((s) => asked.add(s));
      setState({ kind: "adding", pending: payload.pending });
    });
    try {
      const added = await commands.addByIdentifier(id, lookup);
      if (asking.current !== lookup) {
        // It's in the vault all the same, so it's still said, with its Undo.
        if (added.kind === "Saved") savedToast(shell, added.id);
      } else if (added.kind === "Saved") {
        setState({ kind: "idle" });
        onSaved?.();
        shell.reportOffline(false);
        savedToast(shell, added.id);
        shell.go("inbox", { paper: added.id });
      } else if (added.kind === "Existing") {
        setState({ kind: "idle" });
        onSaved?.();
        shell.toast({ text: "Already in your vault" });
        shell.go("inbox", { paper: added.id });
      } else if (added.kind === "Likely") {
        setState({ kind: "idle" });
        const mine = await commands.paper(added.id);
        setCompare({ id: added.id, mine: mine.record, record: added.record });
      } else if (added.kind === "NotFound") {
        setState({ kind: "notFound", id });
      } else if (allOffline(added.failed)) {
        shell.reportOffline(true);
        wait(id);
      } else {
        setState({ kind: "failed", id, failed: added.failed, asked: [...asked] });
      }
    } catch {
      if (asking.current === lookup) setState({ kind: "failed", id, failed: [], asked: [] });
    } finally {
      off();
    }
  };

  const dialog = compare && (
    <CompareDialog
      left={compare.mine}
      right={compare.record}
      leftLabel="In your vault"
      rightLabel="Found by its identifier"
      onCancel={() => setCompare(null)}
      onDifferent={() => {
        setCompare(null);
        void kept(
          () => commands.saveResult(compare.record, false),
          "Couldn't save the paper.",
        ).then((saved) => {
          onSaved?.();
          savedToast(shell, saved);
          shell.go("inbox", { paper: saved });
        });
      }}
      onSame={() => {
        setCompare(null);
        void kept(
          () => commands.joinResult(compare.id, compare.record),
          "Couldn't join the papers.",
        ).then(() => {
          onSaved?.();
          shell.toast({ text: "Joined with the paper in your vault", icon: "check" });
          shell.go("inbox", { paper: compare.id });
        });
      }}
    />
  );
  const reset = () => {
    stopWaiting();
    asking.current = 0;
    setState({ kind: "idle" });
  };
  return { state, add, reset, dialog };
}
