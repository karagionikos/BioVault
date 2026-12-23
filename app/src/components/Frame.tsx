// The paper view's frame (C7, D140) and its sections: a paper's (PaperView) and, from step 1.5, a
// lead's (LeadView, D207) are the same panel.

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { count as countOf } from "../lib/format";
import { Icon } from "./Icon";
import { Tip } from "./overlays";

/** The panel and its header: one sticky row, 48 high, with Close at the right edge (D140). */
export function Frame({
  label = "Paper",
  close = "Close the paper view",
  header,
  back,
  onClose,
  scrolled,
  onKeyDown,
  children,
}: {
  /** What the panel holds, for screen readers: "Paper", or "Lead" (D207). */
  label?: string;
  close?: string;
  header: ReactNode;
  /** You came here by a link: Back, and Alt ← (D200). */
  back?: { to: string; go: () => void } | null;
  onClose: () => void;
  scrolled?: boolean;
  onKeyDown?: (e: KeyboardEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  return (
    <aside
      className="paper-panel"
      aria-label={label}
      data-region="panel"
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (back && e.altKey && e.key === "ArrowLeft" && !e.defaultPrevented) {
          e.preventDefault();
          back.go();
        }
      }}
    >
      <ResizeHandle />
      <div className={`paper-header${scrolled ? " scrolled" : ""}`}>
        {back && (
          <Tip text={`Back to ${back.to}`} keys={["Alt", "←"]}>
            <button
              type="button"
              className="button quiet icon-only back"
              aria-label={`Back to ${back.to}`}
              onClick={back.go}
            >
              <Icon name="back" />
            </button>
          </Tip>
        )}
        {header}
        <Tip text={close} keys={["Esc"]}>
          <button
            type="button"
            className="button quiet icon-only"
            aria-label={close}
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </Tip>
      </div>
      {children}
    </aside>
  );
}

/**
 * A section of the paper view (SectionHeader, C7, D140): the whole row folds it, chevron first, the
 * label, a bare count (none at 0); an action at the row's end. Folding is remembered on this device
 * per kind of section. `open`, when it first shows, and `reveal` changing open it (Process and Add
 * finding need the editor seen; a file dragged over the panel needs somewhere to land).
 */
export function Section({
  kind,
  label,
  count,
  action,
  open,
  closed,
  reveal,
  children,
}: {
  kind:
    | "findings"
    | "related"
    | "related-processed"
    | "categories"
    | "links"
    | "attachments"
    | "abstract";
  label: string;
  count?: number;
  action?: ReactNode;
  open?: boolean;
  /** Folded until you open one of its kind. */
  closed?: boolean;
  reveal?: number;
  children: ReactNode;
}) {
  const key = `folded:${kind}`;
  const [folded, setFolded] = useState(
    () => !open && (localStorage.getItem(key) ?? (closed ? "1" : "0")) === "1",
  );
  const [seen, setSeen] = useState(reveal);
  // Also when `open` turns on later: a finding you came for is never behind a folded header (D200).
  const [wasOpen, setWasOpen] = useState(open);
  if (reveal !== seen || open !== wasOpen) {
    setSeen(reveal);
    setWasOpen(open);
    if (folded && (open || (reveal ?? 0) > (seen ?? 0))) setFolded(false);
  }
  const body = useId();
  const toggle = () => {
    localStorage.setItem(key, folded ? "0" : "1");
    setFolded(!folded);
  };
  return (
    <section className="paper-section" aria-label={label}>
      <h3 className={`section-heading${action ? " with-action" : ""}`}>
        <button
          type="button"
          className="section-toggle"
          aria-expanded={!folded}
          aria-controls={body}
          onClick={toggle}
        >
          <Icon name={folded ? "chevron-right" : "chevron-down"} />
          {label}
          {!!count && <span className="count">{countOf(count)}</span>}
        </button>
        {action}
      </h3>
      <div id={body} className="section-body" hidden={folded}>
        {children}
      </div>
    </section>
  );
}

/**
 * The panel's edge (D140, D121): its hairline at rest, a 2 px line on hover. A focusable separator
 * with its width in pixels: ← and → move it 16 (64 with Shift), Home and End go to the limits, a
 * double-click restores the default share. The share is kept on this device, never synced.
 */
function ResizeHandle() {
  const handle = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const canvas = () => handle.current?.closest<HTMLElement>(".canvas");
  const panel = () => handle.current?.parentElement;
  const apply = (share: number | null) => {
    const c = canvas();
    if (!c) return;
    if (share === null) {
      c.style.removeProperty("--panel-share");
      localStorage.removeItem("panel-share");
    } else {
      c.style.setProperty("--panel-share", String(share));
    }
    // Keep the share it shows, so dragging back answers at once (07).
    const shown = panel()?.getBoundingClientRect().width ?? 0;
    if (share !== null && c.clientWidth) {
      const kept = shown / c.clientWidth;
      c.style.setProperty("--panel-share", String(kept));
      localStorage.setItem("panel-share", String(kept));
    }
    setWidth(Math.round(shown));
  };
  useEffect(() => {
    const saved = localStorage.getItem("panel-share");
    const c = canvas();
    if (saved && c) c.style.setProperty("--panel-share", saved);
    // The value it announces follows the panel, also when the window changes size.
    const p = panel();
    if (!p || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    watch.observe(p);
    return () => watch.disconnect();
  }, []);
  const toWidth = (px: number) => {
    const c = canvas();
    if (c?.clientWidth) apply(px / c.clientWidth);
  };
  return (
    <div
      ref={handle}
      className="resize-handle"
      role="separator"
      aria-orientation="vertical"
      aria-label="Paper view width"
      aria-valuenow={width}
      tabIndex={0}
      onDoubleClick={() => apply(null)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 64 : 16;
        const keys: Record<string, () => void> = {
          ArrowLeft: () => toWidth(width + step),
          ArrowRight: () => toWidth(width - step),
          Home: () => toWidth(0),
          End: () => toWidth(10000),
        };
        if (keys[e.key]) {
          e.preventDefault();
          keys[e.key]();
        }
      }}
      onPointerDown={(e) => {
        const c = canvas();
        if (!c) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.classList.add("dragging");
        // From where you grabbed it: the panel keeps its width until the pointer moves (D178;
        // measuring from the canvas's edge snapped it wider on a page, where the panel ends
        // inside the page's column).
        const startX = e.clientX;
        const startWidth = panel()?.getBoundingClientRect().width ?? 0;
        const move = (m: PointerEvent) => toWidth(startWidth + startX - m.clientX);
        const up = () => {
          handle.current?.classList.remove("dragging");
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      }}
    />
  );
}
