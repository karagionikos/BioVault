// The window's own title bar (C7, D192): a 48 band over the main area with Windows 11's window
// buttons; the sidebar runs to the window's top beside it. The band's empty space moves the window
// and a double-click maximises it, as the sidebar's head does. Drawn only in the app's own window:
// a browser has its own.

import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { inApp, movesWindow } from "../lib/window";
import { closing } from "../state";

/** Windows 11's glyphs: 10 × 10, 1 px lines. */
const glyphs = {
  minimise: "M0 5.5h10",
  maximise:
    "M1 .5h8a.5 .5 0 0 1 .5 .5v8a.5 .5 0 0 1 -.5 .5h-8a.5 .5 0 0 1 -.5 -.5v-8a.5 .5 0 0 1 .5 -.5z",
  restore:
    "M2.5 2.5V1a.5.5 0 0 1 .5-.5h6a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-.5.5H7.5M1 2.5h6a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-.5.5h-6a.5.5 0 0 1-.5-.5v-6a.5.5 0 0 1 .5-.5z",
  close: "M.5 .5l9 9M9.5 .5l-9 9",
};

function Glyph({ name }: { name: keyof typeof glyphs }) {
  return (
    <svg className="window-glyph" viewBox="0 0 10 10" aria-hidden="true">
      <path d={glyphs[name]} fill="none" stroke="currentColor" />
    </svg>
  );
}

export function TitleBar() {
  const [maximised, setMaximised] = useState(false);
  const [behind, setBehind] = useState(false);
  useEffect(() => {
    if (!inApp()) return;
    const win = getCurrentWindow();
    const look = () => void win.isMaximized().then(setMaximised);
    look();
    const off = [
      win.onResized(look),
      win.onFocusChanged(({ payload: focused }) => setBehind(!focused)),
      // Alt F4 and the taskbar's Close leave no field on their own: this does, which saves it (D221).
      win.onCloseRequested(async () => {
        const field = document.activeElement as HTMLElement | null;
        field?.blur();
        // Behind another window, Chromium leaves it without the event.
        if (!document.hasFocus())
          field?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        // A drive that stopped answering doesn't keep the window open.
        const enough = new Promise((r) => setTimeout(r, 10_000));
        await Promise.race([Promise.all([...closing].map((tell) => tell())), enough]);
      }),
    ];
    return () => off.forEach((o) => void o.then((unlisten) => unlisten()));
  }, []);
  const run = (what: "minimize" | "toggleMaximize" | "close") => () => {
    if (inApp()) void getCurrentWindow()[what]();
  };
  // No Tab stops, as in Windows' own apps; Alt Space opens the system menu.
  return (
    <div
      className={`titlebar${behind ? " behind" : ""}`}
      {...movesWindow}
      // An open dialog keeps the focus (D219). Without one a press leaves the field you're in, which
      // saves it before Close closes the window.
      onMouseDown={(e) => document.querySelector(".scrim") && e.preventDefault()}
    >
      <button
        type="button"
        tabIndex={-1}
        className="window-button"
        aria-label="Minimize"
        onClick={run("minimize")}
      >
        <Glyph name="minimise" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        className="window-button"
        aria-label={maximised ? "Restore down" : "Maximize"}
        onClick={run("toggleMaximize")}
      >
        <Glyph name={maximised ? "restore" : "maximise"} />
      </button>
      <button
        type="button"
        tabIndex={-1}
        className="window-button close"
        aria-label="Close"
        onClick={run("close")}
      >
        <Glyph name="close" />
      </button>
    </div>
  );
}
