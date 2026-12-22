// The link you just made is tinted for 2 s (LinkList's New state, D199).

import { useCallback, useEffect, useRef, useState } from "react";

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
