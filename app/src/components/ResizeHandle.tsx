// A pane's edge (D140, D121, D238): the paper view's left one, the list pane's right one.

import { useEffect, useRef, useState } from "react";
import { setShare, type Pane } from "../lib/widths";

const limit = (pane: Pane, end: "min" | "max") => {
  const name = `--size-${pane === "list" ? "list-pane" : pane}-${end}`;
  return parseInt(getComputedStyle(document.documentElement).getPropertyValue(name)) || undefined;
};

/**
 * Its hairline at rest, a 2 px line on hover. A focusable separator with the pane's width in pixels:
 * ← and → move the edge 16 (64 with Shift), Home and End go to the narrowest and the widest, a
 * double-click or Enter restores the default share. The share is kept on this device, never synced.
 */
export function ResizeHandle({ pane: which }: { pane: Pane }) {
  const handle = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const canvas = () => handle.current?.closest<HTMLElement>(".canvas");
  const pane = () => handle.current?.parentElement;
  // The paper view grows to the left, the list to the right.
  const grows = which === "panel" ? -1 : 1;
  const toWidth = (px: number) => {
    const all = canvas()?.clientWidth;
    if (!all) return;
    setShare(which, String(px / all));
    // Keep the share it shows, so dragging back answers at once (07).
    const shown = pane()?.getBoundingClientRect().width ?? 0;
    setShare(which, String(shown / all));
    setWidth(Math.round(shown));
  };
  useEffect(() => {
    // The value it announces follows the pane, also when the window changes size.
    const p = pane();
    if (!p || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => setWidth(Math.round(p.getBoundingClientRect().width)));
    watch.observe(p);
    return () => watch.disconnect();
  }, []);
  return (
    <div
      ref={handle}
      className={`resize-handle${which === "list" ? " end" : ""}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={which === "panel" ? "Resize the paper view" : "Resize the list"}
      aria-valuenow={width}
      aria-valuemin={limit(which, "min")}
      aria-valuemax={limit(which, "max")}
      tabIndex={0}
      onDoubleClick={() => setShare(which, null)}
      onKeyDown={(e) => {
        const step = (e.shiftKey ? 64 : 16) * grows;
        const keys: Record<string, () => void> = {
          ArrowLeft: () => toWidth(width - step),
          ArrowRight: () => toWidth(width + step),
          Home: () => toWidth(0),
          End: () => toWidth(10000),
          Enter: () => setShare(which, null),
        };
        if (keys[e.key]) {
          e.preventDefault();
          keys[e.key]();
        }
      }}
      onPointerDown={(e) => {
        if (!canvas()) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.classList.add("dragging");
        // From where you grabbed it: the pane keeps its width until the pointer moves (D178;
        // measuring from the canvas's edge snapped it wider on a page, where the panel ends
        // inside the page's column).
        const startX = e.clientX;
        const startWidth = pane()?.getBoundingClientRect().width ?? 0;
        const move = (m: PointerEvent) => toWidth(startWidth + (m.clientX - startX) * grows);
        const up = () => {
          handle.current?.classList.remove("dragging");
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          window.removeEventListener("pointercancel", up);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", up);
      }}
    />
  );
}
