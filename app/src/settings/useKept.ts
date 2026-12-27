// A field with no Save button (D236): kept when you leave it or press Enter, and it says so.

import { useCallback, useEffect, useRef, useState } from "react";
import { commands, type Setting } from "../bindings.gen";
import { kept as keepOrSay, notKept } from "../lib/kept";

/** How long "Saved" shows. */
const SAID = 5000;

export function useKept(
  setting: Setting,
  kept: string,
  /** What to say of a value that can't be kept, or `null` when it can. */
  check?: (value: string) => string | null,
) {
  const [value, setValue] = useState(kept);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last = useRef(kept);
  const timer = useRef<number | undefined>(undefined);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      window.clearTimeout(timer.current);
    };
  }, []);
  const change = (to: string) => {
    setValue(to);
    setSaved(false);
    // It goes as soon as the value is whole (FormRow).
    if (error && !check?.(to.trim())) setError(null);
  };
  /** Keeps it if it changed. Resolves to whether nothing is left unkept. */
  const keep = useCallback(async () => {
    const now = value.trim();
    if (now === last.current) {
      setValue(now);
      setError(null);
      return true;
    }
    const wrong = check?.(now);
    if (wrong) {
      setError(wrong);
      return false;
    }
    try {
      await commands.setSetting(setting, now || null);
    } catch (why) {
      // Settings has closed since: the shell's toast says it, with Retry (D159).
      if (here.current) setError(notKept(why));
      else void keepOrSay(() => commands.setSetting(setting, now || null));
      return false;
    }
    last.current = now;
    setValue((typed) => (typed === value ? now : typed)); // you may have typed on meanwhile
    setError(null);
    setSaved(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSaved(false), SAID);
    return true;
  }, [value, check, setting]);
  return { value, saved, error, change, keep };
}
