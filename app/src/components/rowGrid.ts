// The keys of a section's rows (LinkList, AttachmentRow; D156): one Tab stop, ↑ ↓ between rows, → to
// a row's actions and ← back, Enter opens, F2 edits, Del deletes, Shift F10 opens More.

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

/** A section's own button: "+ Link", "+ Attachment". */
export const ADD = ".section-heading .button";

export function useRowGrid(on: {
  open: (key: string) => void;
  /** F2 and Del, where the rows have them. */
  edit?: (key: string) => void;
  remove?: (key: string) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<string | null>(null);
  // One that's folding away is no longer a row to go to.
  const rows = () => [
    ...(grid.current?.querySelectorAll<HTMLElement>("[role=row]:not(.leaving)") ?? []),
  ];
  // Roving focus: one row is a Tab stop, with its actions.
  useLayoutEffect(() => {
    const all = rows();
    const stop = all.find((r) => r.dataset.key === at) ?? all[0];
    all.forEach((row) => {
      row.tabIndex = row === stop ? 0 : -1;
      row
        .querySelectorAll<HTMLElement>(".row-actions button")
        .forEach((b) => (b.tabIndex = row === stop ? 0 : -1));
    });
  });
  /** The focus goes on to the next row, or to the one before (U8); from the only one, to its "+". */
  const remove = (key: string) => {
    const all = rows();
    const i = all.findIndex((row) => row.dataset.key === key);
    const add = grid.current?.closest(".paper-section")?.querySelector<HTMLElement>(ADD);
    (all[i + 1] ?? all[i - 1] ?? add)?.focus();
    on.remove?.(key);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    const row = target.closest<HTMLElement>("[role=row]");
    if (!row || target.closest("textarea,input")) return;
    const key = row.dataset.key!;
    const all = rows();
    const i = all.indexOf(row);
    const onRow = target === row;
    const actions = [...row.querySelectorAll<HTMLElement>(".row-actions button")];
    const act = actions.indexOf(target);
    const run: Record<string, () => void> = {
      ArrowDown: () => all[i + 1]?.focus(),
      ArrowUp: () => all[i - 1]?.focus(),
      Home: () => all[0]?.focus(),
      End: () => all.at(-1)?.focus(),
      ArrowRight: () => (onRow ? actions[0] : actions[act + 1])?.focus(),
      ArrowLeft: () => !onRow && (actions[act - 1] ?? row).focus(),
    };
    if (on.edit) run.F2 = () => on.edit?.(key);
    if (on.remove) run.Delete = () => remove(key);
    if (onRow) run.Enter = () => on.open(key);
    if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      e.preventDefault();
      if (actions.at(-1)?.ariaHasPopup === "menu") actions.at(-1)?.click();
    } else if (run[e.key]) {
      e.preventDefault();
      run[e.key]();
    }
  };
  const props = {
    ref: grid,
    onKeyDown,
    onFocus: (e: { target: EventTarget }) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>("[role=row]");
      if (row?.dataset.key) setAt(row.dataset.key);
    },
  };
  return { props, ref: grid, remove };
}
