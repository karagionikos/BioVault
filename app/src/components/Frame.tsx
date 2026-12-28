// The paper view's frame (C7, D140) and its sections: a paper's (PaperView) and, from step 1.5, a
// lead's (LeadView, D207) are the same panel.

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { count as countOf } from "../lib/format";
import { useLeaving } from "../lib/leaving";
import { Icon } from "./Icon";
import { Tip } from "./overlays";
import { ResizeHandle } from "./ResizeHandle";
import { useSlow } from "./useSlow";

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
  const root = useRef<HTMLElement>(null);
  useLeaving(root, "base-exit", "right");
  return (
    <aside
      ref={root}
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
      <ResizeHandle pane="panel" />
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

/** A paper or a lead on its way (PaperViewFrame): still shapes, once the wait is worth showing. */
export function PanelSkeleton() {
  const slow = useSlow(true);
  return (
    <div className="panel-skeleton" aria-hidden="true">
      {slow && (
        <>
          <span />
          <span />
          <span />
          <span />
          <span />
        </>
      )}
    </div>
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
