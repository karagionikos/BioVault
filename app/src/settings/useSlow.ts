import { useEffect, useState } from "react";
import { duration } from "../lib/dom";

/** True once `waiting` has lasted long enough to be worth showing (Progress: 160 ms). */
export function useSlow(waiting: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => setSlow(true), duration("fast"));
    return () => {
      window.clearTimeout(timer);
      setSlow(false);
    };
  }, [waiting]);
  return waiting && slow;
}
