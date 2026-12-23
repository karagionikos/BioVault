// A link's row as it comes and goes (LinkList, D199): just made, it's tinted for 2 s; deleted, it folds
// away.

import { useCallback, useEffect, useRef, useState } from "react";
import { duration } from "../lib/dom";

const SHOWN = 2000;

export function useFresh() {
  const [fresh, setFresh] = useState<string | null>(null);
  /** Goes up with each one, so its section unfolds. */
  const [made, setMade] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const mark = useCallback((id: string) => {
    window.clearTimeout(timer.current);
    setFresh(id);
    setMade((n) => n + 1);
    timer.current = window.setTimeout(() => setFresh(null), SHOWN);
  }, []);
  return { fresh, made, mark };
}

/** Keeps a deleted row while it folds away: `shown` has it still, `leaving` says which ones. */
export function useLeaving<T extends { id: string }>(items: T[]) {
  const [going, setGoing] = useState<T[]>([]);
  const leave = (id: string) => {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    setGoing((g) => [...g, item]);
    window.setTimeout(() => setGoing((g) => g.filter((x) => x !== item)), duration("base"));
  };
  const kept = going.filter((g) => !items.some((i) => i.id === g.id));
  return { shown: [...items, ...kept], leaving: new Set(going.map((g) => g.id)), leave };
}
