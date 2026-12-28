// The shell's toasts (Toast, D141): one at a time, a new one replacing it. The last Undo that was offered
// answers to Ctrl Z, its toast showing or gone, until another one takes its place (D259).

import { useCallback, useEffect, useRef, useState } from "react";
import type { Toast } from "../components/feedback";
import { isTyping } from "./dom";

/** "Deleted a note" → "Undone: deleted a note". */
const undoneWords = (text: string) => `Undone: ${text.charAt(0).toLowerCase()}${text.slice(1)}`;

export function useToasts() {
  // Its number restarts the timer.
  const [toast, setToast] = useState<{ toast: Toast; n: number } | null>(null);
  const now = useRef<{ shown: Toast | null; n: number }>({ shown: null, n: 0 });
  const last = useRef<Toast | null>(null);

  const say = useCallback((t: Toast) => {
    let shown = t;
    const { action } = t;
    if (action?.undo) {
      const run = () => {
        // One step: what's undone isn't offered again.
        last.current = null;
        return action.run();
      };
      shown = { ...t, action: { ...action, run } };
      last.current = shown;
    }
    const n = now.current.n + 1;
    now.current = { shown, n };
    setToast({ toast: shown, n });
  }, []);
  // Both stable, so the timer isn't restarted every time the shell redraws.
  const closeToast = useCallback(() => {
    now.current.shown = null;
    setToast(null);
  }, []);

  useEffect(() => {
    const undo = (e: KeyboardEvent) => {
      const offered = last.current;
      if (!offered?.action || e.key.toLowerCase() !== "z") return;
      if (!e.ctrlKey || e.shiftKey || e.altKey || e.defaultPrevented) return;
      // A text field has its own.
      if (isTyping(e.target)) return;
      e.preventDefault();
      const showing = now.current.shown === offered;
      if (showing) closeToast();
      const { n } = now.current;
      // With its toast gone, another says what came back, unless the Undo has said something itself.
      void Promise.resolve(offered.action.run()).then(() => {
        if (!showing && now.current.n === n) say({ text: undoneWords(offered.text) });
      });
    };
    window.addEventListener("keydown", undo);
    return () => window.removeEventListener("keydown", undo);
  }, [say, closeToast]);

  return { toast, say, closeToast };
}
