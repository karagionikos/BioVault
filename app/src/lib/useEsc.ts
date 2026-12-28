// Esc closes the topmost thing first (D140), wherever the focus is: in the sidebar, or nowhere after a
// click on nothing. What has the focus answers first and marks the key as taken; then what's open over
// the page, then the page's own paper view and list.

import { useEffect, useRef } from "react";

/** The dialog, menu or popover opened last on the page that shows, still open. */
const over = () =>
  [...document.querySelectorAll<HTMLElement>("[aria-modal=true],.menu,.popover")]
    .filter((el) => !el.closest("[data-leaving],[hidden]"))
    .at(-1);

/** The shell's part: sends Esc to what's open over the page, when the focus isn't in it. */
export function escToOver(e: KeyboardEvent) {
  const top = over();
  if (e.defaultPrevented || !top || top.contains(e.target as Node)) return;
  e.preventDefault();
  top.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
}

/** While `on`, Esc runs `close` once nothing above it has taken the key; `false` leaves the key. */
export function useEsc(on: boolean, close: () => void | false) {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    if (!on) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || over()) return;
      if (latest.current() !== false) e.preventDefault();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [on]);
}
