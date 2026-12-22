// The keys of a section's rows (LinkList, AttachmentRow; D156): one Tab stop, ↑ ↓ between rows, → to
// a row's actions and ← back, Enter opens, F2 edits, Del deletes, Shift F10 opens More.

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

export function useRowGrid(on: {
  open: (key: string) => void;
  edit: (key: string) => void;
  remove: (key: string) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<string | null>(null);
  const rows = () => [...(grid.current?.querySelectorAll<HTMLElement>("[role=row]") ?? [])];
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
      F2: () => on.edit(key),
      Delete: () => {
        // The focus goes on to the next row, or to the one before (U8).
        (all[i + 1] ?? all[i - 1])?.focus();
        on.remove(key);
      },
    };
    if (onRow) run.Enter = () => on.open(key);
    if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      e.preventDefault();
      actions.at(-1)?.click();
    } else if (run[e.key]) {
      e.preventDefault();
      run[e.key]();
    }
  };
  return {
    ref: grid,
    onKeyDown,
    onFocus: (e: { target: EventTarget }) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>("[role=row]");
      if (row?.dataset.key) setAt(row.dataset.key);
    },
  };
}
