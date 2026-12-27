// A change that couldn't be saved (D159, ErrorBlock): the toast says so, with Retry. For the writes
// with no words of their own; a text you wrote says it beside the text.

import type { Toast } from "../components/feedback";

let say: ((toast: Toast) => void) | null = null;
/** The shell's toast, once it's there. */
export const whenNotKept = (toast: ((toast: Toast) => void) | null) => {
  say = toast;
};

/** "Couldn't save your change. Your disk is full.": the core's own reason, when it's a sentence. */
export const notKept = (why: unknown) =>
  `Couldn't save your change.${typeof why === "string" && /^\p{Lu}.*\.$/u.test(why) ? ` ${why}` : ""}`;

/** Runs a write; if it fails, Retry runs it again. It resolves once it's saved. */
export function kept<T>(write: () => Promise<T>): Promise<T> {
  return new Promise((resolve) => {
    const run = () =>
      void write().then(resolve, (why: unknown) =>
        say?.({ text: notKept(why), icon: "error", action: { label: "Retry", run } }),
      );
    run();
  });
}
