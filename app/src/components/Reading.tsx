// How much of your vault the reading model has read (step 1.6), asked once for the whole app: search
// and Related say so in their place (D223).

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { commands, events, type Reading } from "../bindings.gen";
import { isReading } from "../lib/related";
import { ReadingContext } from "../state";

/**
 * A paper you've just saved is read in a moment: only what takes longer is said, so nothing blinks at
 * each save.
 */
const SOON = 1500;

export function ReadingProvider({ children }: { children: ReactNode }) {
  const [now, setNow] = useState<Reading | null>(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    let current = true;
    void commands.reading().then(
      (r) => current && setNow((had) => had ?? r),
      () => {},
    );
    const off = events.readingEvent.listen(({ payload }) => setNow(payload));
    return () => {
      current = false;
      void off.then((unlisten) => unlisten());
    };
  }, []);
  const busy = !!now && isReading(now);
  if (!busy && slow) setSlow(false);
  useEffect(() => {
    if (!busy) return;
    const later = window.setTimeout(() => setSlow(true), SOON);
    return () => window.clearTimeout(later);
  }, [busy]);
  const value = useMemo(
    () => ({ reading: now && busy && !slow ? { ...now, read: now.total } : now, busy }),
    [now, busy, slow],
  );
  return <ReadingContext.Provider value={value}>{children}</ReadingContext.Provider>;
}
