// What arrives and leaves with a move (README § Motion, D162): a pane slides in from its side, and a
// pane, a menu, a popover, a dialog or a toast goes with its own fade. React has let go of a leaving
// element by then: it stays on the screen for its last moment alone, out of reach and unread.

import { useLayoutEffect, type RefObject } from "react";
import { byKeyboard, duration } from "./dom";

type Side = "left" | "right";
/** The pane on a side that went away in this very change: another in its place swaps, unmoved. */
const gone = new Map<Side, { swapped: boolean }>();

/**
 * Lets `ref`'s element leave for `time` once it's removed. `pane`: the side it slides in from, and out
 * to. Not from the keyboard, and not when only its contents change (D156).
 */
export function useLeaving(
  ref: RefObject<HTMLElement | null>,
  time: "fast-exit" | "base-exit",
  pane?: Side,
) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (pane) enter(el, pane);
    return () => leave(el, duration(time), pane);
  }, [ref, time, pane]);
}

function enter(el: HTMLElement, side: Side) {
  const before = gone.get(side);
  if (before) {
    before.swapped = true;
    return;
  }
  const ms = duration("base");
  if (!ms || byKeyboard() || !el.getClientRects().length) return;
  el.dataset.entering = side;
  window.setTimeout(() => delete el.dataset.entering, ms);
}

/** Until this change is done: a pane that comes on `side` in it takes this one's place. */
function letSwap(side: Side, mark: { swapped: boolean }) {
  gone.set(side, mark);
  queueMicrotask(() => gone.get(side) === mark && gone.delete(side));
}

function leave(el: HTMLElement, ms: number, pane?: Side) {
  // A pane goes over the page it was on, whose contents already have its room.
  const home = pane ? el.closest<HTMLElement>(".canvas") : el.parentElement;
  if (!ms || !home || (pane && byKeyboard()) || !el.getClientRects().length) {
    if (pane) letSwap(pane, { swapped: false });
    return;
  }
  const at = el.getBoundingClientRect();
  const from = home.getBoundingClientRect();
  const { boxShadow } = getComputedStyle(el);
  const scrolled = [el, ...el.querySelectorAll<HTMLElement>("*")]
    .filter((x) => x.scrollTop)
    .map((x) => [x, x.scrollTop] as const);
  const mark = { swapped: false };
  if (pane) letSwap(pane, mark);
  // Once React is done with this change.
  queueMicrotask(() => {
    // Still there: not removed (React's development check). Swapped: something else has its place.
    if (el.isConnected || !home.isConnected || mark.swapped) return;
    if (el.matches(".toast") && home.querySelector(":scope > .toast:not([data-leaving])")) return;
    // Nothing finds it as the real one: not F6, a shortcut, a reader or the keyboard.
    for (const x of [el, ...el.querySelectorAll("[id], [data-region], [aria-modal]")])
      for (const a of ["id", "data-region", "aria-modal"]) x.removeAttribute(a);
    el.inert = true;
    el.setAttribute("aria-hidden", "true");
    delete el.dataset.entering;
    el.dataset.leaving = pane ?? "";
    if (pane) {
      el.style.setProperty("left", `${at.left - from.left}px`);
      el.style.setProperty("top", `${at.top - from.top}px`);
      el.style.setProperty("width", `${at.width}px`);
      el.style.setProperty("height", `${at.height}px`);
      el.style.setProperty("box-shadow", boxShadow);
    }
    home.append(el);
    scrolled.forEach(([x, top]) => (x.scrollTop = top));
    window.setTimeout(() => el.remove(), ms);
  });
}
