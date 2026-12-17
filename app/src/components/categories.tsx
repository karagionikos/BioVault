// Small parts of step 1.4 (sitting 13): the processing checklist (D184), a name with its path in a
// tooltip only when it's cut off (D182), and the category chip (C5, CategoryChip).

import { useRef, useState, type ReactNode } from "react";
import type { CategoryNode } from "../bindings.gen";
import { checklistWords, pathOf, pathText } from "../lib/processing";
import { Icon } from "./Icon";
import { Tip } from "./overlays";

/**
 * The two things a paper needs to be processed (ProcessingChecklist): in the paper view's header,
 * after Read. Not a control; it's a polite status, so each tick is announced.
 */
export function Checklist({
  takeaway,
  category,
  held,
  leaving,
}: {
  takeaway: boolean;
  category: boolean;
  /** The moment waits for you to leave the takeaway (D184). */
  held?: boolean;
  /** Both met: it shows both ticks, then fades out (`duration-base-exit`). */
  leaving?: boolean;
}) {
  const item = (word: string, met: boolean) => (
    <span className={`check-item${met ? " met" : ""}`} aria-hidden="true">
      <Icon name={met ? "check" : "minus"} />
      {word}
    </span>
  );
  return (
    <span className={`checklist${leaving ? " leaving" : ""}`} role="status">
      {/* In the text, not a label: a live region announces its text when it changes. */}
      <span className="sr-only">{checklistWords(takeaway, category, held)}</span>
      {item("Takeaway", takeaway)}
      {item("Category", category)}
    </span>
  );
}

/**
 * A name that may be cut off with "…": its full path shows in a tooltip only when it is (D182).
 * The path is always its accessible description.
 */
export function CutName({
  text,
  path,
  say,
  className = "cut-name",
}: {
  text: string;
  path: string;
  /** Shown in the tooltip now, whatever the name's width: why a drop is refused (C8). */
  say?: string;
  className?: string;
}) {
  const el = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  const measure = () => {
    const e = el.current;
    setCut(!!e && e.scrollWidth > e.clientWidth + 1);
  };
  return (
    <Tip text={say ?? path} off={!cut && !say} show={!!say} describes>
      <span ref={el} className={className} onPointerEnter={measure} onFocus={measure}>
        {text}
      </span>
    </Tip>
  );
}

/**
 * A category on a paper (CategoryChip): its name only, at most 200 wide; a sub-category's chip is
 * the smaller one. `onRemove` adds its × (in the picker, and on a processed paper, D185).
 */
export function CategoryChip({
  id,
  nodes,
  onRemove,
  onOpen,
  removeOnHover,
}: {
  id: string;
  nodes: CategoryNode[];
  onRemove?: () => void;
  onOpen?: () => void;
  /** On a processed paper the × shows on hover and focus only (D185). */
  removeOnHover?: boolean;
}) {
  const node = nodes.find((n) => n.id === id);
  const path = pathOf(id, nodes);
  const name = node?.name ?? "A category";
  const child = !!node?.parent;
  const label = pathText(path);
  const chip = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  const measure = () => {
    const e = chip.current?.querySelector<HTMLElement>(".chip-name");
    setCut(!!e && e.scrollWidth > e.clientWidth + 1);
  };
  return (
    <span
      ref={chip}
      className={`category-chip${child ? " child" : ""}${removeOnHover ? " hover-remove" : ""}`}
      onPointerEnter={measure}
      onFocus={measure}
    >
      <Tip text={label} off={!cut} describes>
        {onOpen ? (
          <button type="button" className="chip-name" onClick={onOpen} aria-description={label}>
            {name}
          </button>
        ) : (
          <span className="chip-name" aria-description={label}>
            {name}
          </span>
        )}
      </Tip>
      {onRemove && (
        <button
          type="button"
          className="chip-remove"
          aria-label={`Remove category: ${name}`}
          onClick={onRemove}
          onKeyDown={(e) => {
            if (e.key === "Delete" || e.key === "Backspace") {
              e.preventDefault();
              onRemove();
            }
          }}
        >
          <Icon name="close" />
        </button>
      )}
    </span>
  );
}

/** A small caps-free section label inside a pane or the picker ("Sub-categories", "Suggested"). */
export function MiniLabel({ children }: { children: ReactNode }) {
  return <p className="mini-label">{children}</p>;
}
