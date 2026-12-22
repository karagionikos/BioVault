// The app's own window (C7, D192), for the title bar and the sidebar's head.

import type { MouseEvent, PointerEvent } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

/** False in a browser, which has a title bar of its own. */
export const inApp = () => "__TAURI_INTERNALS__" in window;

const onButton = (e: MouseEvent) => (e.target as Element).closest("button") !== null;

/**
 * Makes an element move the window, its buttons aside; a double-click maximises or restores it.
 * Not Tauri's `data-tauri-drag-region`, which starts the move on the press: when the button is
 * already up by then (a touchpad's tap), tao 0.38 keeps waiting for that move to end and ignores
 * every later one (D214). Here a move starts only once the pointer moves.
 */
export const movesWindow = {
  onPointerDown: (e: PointerEvent) => {
    if (inApp() && e.button === 0 && !onButton(e)) e.currentTarget.setPointerCapture(e.pointerId);
  },
  onPointerMove: (e: PointerEvent) => {
    if (!inApp() || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    void getCurrentWindow().startDragging();
  },
  onDoubleClick: (e: MouseEvent) => {
    if (inApp() && !onButton(e)) void getCurrentWindow().toggleMaximize();
  },
};
