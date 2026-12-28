// A change that couldn't be saved (D159, D267): what failed, then the core's reason, or else "Nothing
// changed.", then Retry whenever the same thing can be tried again. A text you wrote says it beside
// the text instead (FindingEditor).

import type { Toast } from "../components/feedback";

let say: ((toast: Toast) => void) | null = null;
/** The shell's toast, once it's there. */
export const whenNotKept = (toast: ((toast: Toast) => void) | null) => {
  say = toast;
};

const CHANGE = "Couldn't save your change.";
/** Of the core's reasons, the one that may be over by the next try. */
const FULL = "Your disk is full.";

/** The core's own reason, when it's a sentence; a technical error isn't one. */
export const reasonOf = (why: unknown) =>
  typeof why === "string" && /^\p{Lu}.*\.$/u.test(why) ? why : null;

/** "Couldn't swap the link. Nothing changed.", "Couldn't save your change. Your disk is full." */
export const notKept = (why: unknown, what = CHANGE, safe = "Nothing changed.") =>
  `${what} ${reasonOf(why) ?? safe}`;

/**
 * Its toast, with Retry. Not after a refusal ("These two already have a Supports link."): the same
 * again would be refused too. `safe`: what stands without a reason ("Your words are still here.").
 */
export const failure = (why: unknown, what: string, retry: () => void, safe?: string): Toast => ({
  text: notKept(why, what, safe),
  icon: "error",
  action:
    reasonOf(why) && reasonOf(why) !== FULL
      ? undefined
      : { label: "Retry", run: () => void retry() },
});

/** Runs a write; if it fails, Retry runs it again. It resolves once it's saved. */
export function kept<T>(write: () => Promise<T>, what = CHANGE): Promise<T> {
  return new Promise((resolve) => {
    const run = () => void write().then(resolve, (why: unknown) => say?.(failure(why, what, run)));
    run();
  });
}

/** An Undo's write: it brings back what a toast offered (D259). */
export const undone = <T>(write: () => Promise<T>) => kept(write, "Couldn't undo that.");

/** Something opened outside the app, a link or an image: if it can't be, a toast says so. */
export const opened = (open: Promise<unknown>, what = "Couldn't open the link.") =>
  open.then(
    () => {},
    () => say?.({ text: what, icon: "error" }),
  );
