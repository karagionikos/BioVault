// What the map, the list pane beside it and the paper view share (D123, D195): what is open, the words
// searched and the filters. One of each, so what the list shows is what stays bright on the map.

import { useCallback, useRef, useState } from "react";
import { trashedToast } from "../adder";
import type { Paper } from "../bindings.gen";
import { deleteLead, type LeadAsk } from "../components/leads";
import { noFilters, type Filters } from "../lib/filters";
import type { Point } from "../map/geometry";
import { afterLeaving, useShell } from "../state";

/**
 * What the paper view has open: a paper, at a finding, or a lead. A lead with no id is one you're
 * writing, on the map at `at` (D210).
 */
export type Opened = {
  kind: "paper" | "lead";
  id: string | null;
  finding?: string | null;
  ask?: LeadAsk;
  at?: Point;
};

/** Where it was opened from: the keys never animate (D156); from the map, the focus stays there (D171). */
export type How = "click" | "enter" | "keys" | "map";

export function useSpace() {
  const shell = useShell();
  const [opened, setOpened] = useState<(Opened & { quick: boolean }) | null>(null);
  /** Grows with each opening, also of what is open: a link followed from it is left behind. */
  const [opening, setOpening] = useState(0);
  /** The open paper, entered by hand, whose details are being edited (D150). */
  const [editing, setEditing] = useState<Paper | null>(null);
  const [focusTitle, setFocusTitle] = useState(0);
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [query, setQuery] = useState("");
  const afterDelete = useRef<(gone: string) => void>(() => {});
  /** The list pane's: moves the focus to the next row (D150). */
  const onDelete = useCallback((f: (gone: string) => void) => {
    afterDelete.current = f;
    return () => void (afterDelete.current = () => {});
  }, []);

  const show = useCallback((to: Opened | null, how: How = "click") => {
    setOpened(to && { ...to, quick: how === "keys" });
    setOpening((n) => n + 1);
    if (to && (how === "click" || how === "enter")) setFocusTitle((n) => n + 1);
  }, []);
  const open = (to: Opened, how: How) =>
    afterLeaving(() => {
      setEditing(null);
      show(to, how);
    });
  return {
    opened,
    opening,
    show,
    open,
    editing,
    setEditing,
    focusTitle,
    filters,
    setFilters,
    query,
    setQuery,
    onDelete,
    /** Its details as a form, in the paper view's place. */
    edit: (p: Paper) =>
      afterLeaving(() => {
        show({ kind: "paper", id: p.id }, "map");
        setEditing(p);
      }),
    deleted: (id: string) => {
      if (id === opened?.id) show(null);
      afterDelete.current(id);
      trashedToast(shell, id, () => show({ kind: "paper", id }));
    },
    leadDeleted: (id: string) => {
      if (id === opened?.id) show(null);
      afterDelete.current(id);
      deleteLead(shell, id, () => show({ kind: "lead", id }));
    },
    askLead: (id: string, what: "link" | "edit") =>
      open({ kind: "lead", id, ask: { what, n: (opened?.ask?.n ?? 0) + 1 } }, "map"),
  };
}
export type Space = ReturnType<typeof useSpace>;
