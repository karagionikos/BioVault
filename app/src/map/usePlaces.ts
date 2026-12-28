// Keeps every dot in its place (D73). Positions are data: what the vault has is where a dot sits, a new
// one gets its place once, and only the layout settling or a drag ending writes. What you just moved
// counts at once, before the vault has it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  commands,
  type CategoryNode,
  type NodeRef,
  type PaperRow,
  type Place,
  type Status,
  type VaultMap,
} from "../bindings.gen";
import { arrange } from "./arrange";
import { layoutTask } from "./graph";
import type { Places } from "./layout";

const samePlace = (a: Place | null | undefined, b: Place | undefined) =>
  !!a && !!b && a.x === b.x && a.y === b.y && a.pinned === b.pinned;

export function usePlaces(
  data: VaultMap | null,
  categories: CategoryNode[],
  status: (row: PaperRow) => Status,
  onFail: (why: unknown, retry: () => void) => void,
) {
  /** Places newer than the vault's answer. */
  const [mine, setMine] = useState<ReadonlyMap<string, Place>>(new Map());
  const kept = useMemo(
    () =>
      new Map<string, Place | null>([
        ...(data?.papers.map((p) => [p.row.id, p.place] as const) ?? []),
        ...(data?.leads.map((l) => [l.id, l.place] as const) ?? []),
      ]),
    [data],
  );
  const placeOf = useCallback(
    (id: string): Place | null => mine.get(id) ?? kept.get(id) ?? null,
    [mine, kept],
  );
  const now = useRef({ data, categories, status, placeOf, kept, mine, onFail });
  useEffect(() => {
    now.current = { data, categories, status, placeOf, kept, mine, onFail };
  });

  /** Moves dots, on the map at once and in the vault. `lead`: one the map hasn't heard of yet. */
  const keep = useCallback((places: Record<string, Place>, lead?: string) => {
    const { data, onFail } = now.current;
    const leads = new Set([lead, ...(data?.leads.map((l) => l.id) ?? [])]);
    const entries = Object.entries(places);
    if (!entries.length) return;
    // What the vault has caught up with goes, so its next change counts.
    setMine((had) => {
      const { kept } = now.current;
      const still = [...had].filter(([id, place]) => !samePlace(kept.get(id), place));
      return new Map([...still, ...entries]);
    });
    const save = (entries: [string, Place][]) =>
      void commands
        .savePlaces(
          entries.map(([id, place]) => ({
            node: { kind: leads.has(id) ? "Lead" : "Paper", id } as NodeRef,
            place,
          })),
        )
        .catch((why: unknown) =>
          // Again with where they are by then: one you moved meanwhile isn't put back.
          onFail(why, () =>
            save(entries.map(([id, place]) => [id, now.current.mine.get(id) ?? place])),
          ),
        );
    save(entries);
  }, []);

  /** The layout places no pinned dot: one that is pinned by now, you put down while it ran. */
  const unpinned = (places: Places) =>
    Object.fromEntries(
      Object.entries(places)
        .filter(([id]) => !now.current.placeOf(id)?.pinned)
        .map(([id, p]) => [id, { ...p, pinned: false }]),
    );

  /** Asks the layout: every unpinned dot, or `only` some of them. */
  const lay = useCallback(async (only?: string[]) => {
    const { data, categories, status, placeOf } = now.current;
    const free = only?.filter((id) => !placeOf(id)?.pinned);
    if (!data || free?.length === 0) return {};
    return unpinned(await arrange(layoutTask(data, categories, placeOf, status, free)));
  }, []);

  // New dots find their place: the whole vault, the first time.
  const asking = useRef(false);
  const waiting = [...kept].filter(([id, place]) => !place && !mine.has(id)).map(([id]) => id);
  const first = waiting.length === kept.size;
  const [turn, setTurn] = useState(0);
  const key = waiting.join(" ");
  useEffect(() => {
    if (!key || asking.current) return;
    asking.current = true;
    void lay(first ? undefined : key.split(" "))
      .then((places) => {
        // One that got its place meanwhile (a lead you put there) keeps it.
        const { mine } = now.current;
        keep(Object.fromEntries(Object.entries(places).filter(([id]) => !mine.has(id))));
      })
      .finally(() => {
        asking.current = false;
        setTurn((n) => n + 1);
      });
  }, [key, first, lay, keep, turn]);

  return { placeOf, keep, lay };
}
