// Paper rows (C6, D139) in a grid (D156): one row per paper. ↑ ↓ move between papers (Home, End,
// Page Up and Page Down too), → and Tab reach the row's actions, ← and Shift Tab go back, Enter
// opens. With the paper view open, ↑ ↓ swap it at once and focus stays in the list. From step 1.5 a
// lead is a row too (D206): its claim in your words where a paper has its title.

import {
  Fragment,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import type { Labels } from "../bindings.gen";
import { metadataLine, rowAuthors } from "../lib/format";
import { RowLabels } from "./badges";

export type Row = {
  key: string;
  title: string;
  /** The title with a search's words marked (D211). */
  marked?: ReactNode;
  /** A lead's row (PaperRow's lead variant): `title` is its claim, and it has no labels. */
  lead?: { resolved: boolean };
  /** What stands above this row in the list: a group's label, "Show 7 more". */
  above?: ReactNode;
  authors: string[];
  journal?: string | null;
  year?: number | null;
  labels?: Labels;
  /** The leading mark: the status dot, or nothing for a result you don't have. */
  mark?: ReactNode;
  /** Badges that go first on the label line (Details unverified). */
  before?: ReactNode;
  /** The variant's lines under the labels. */
  lines?: ReactNode;
  /** Buttons beside the title; `always` stays visible, the rest show on hover, focus and selection. */
  actions?: ReactNode;
  always?: boolean;
  draft?: boolean;
  /** "back": a paper that came back to the Inbox, faint (D148); "leaving": a processed row folding away. */
  tone?: "back" | "leaving";
  /** A new result's place in the batch it arrived with: it enters with that much stagger (D146). */
  enter?: number;
};

export function PaperGrid({
  label,
  rows,
  selected,
  panelOpen,
  onSelect,
  onOpen,
  onPointer,
  onAbove,
  end,
  onKey,
}: {
  label: string;
  rows: Row[];
  selected: number | null;
  panelOpen: boolean;
  /** ↑ ↓ with the paper view open: swap its content, keep focus here. */
  onSelect: (index: number) => void;
  /** Enter or a click: open the paper; `click` moves focus to its title, Enter into the panel. */
  onOpen: (index: number, how: "click" | "enter") => void;
  /** The pointer is over a row (or `null`): a result there waits to grow until it leaves (D146). */
  onPointer?: (index: number | null) => void;
  /** ↑ on the first row: what sits above the grid in the same list (a category's sub-categories). */
  onAbove?: () => void;
  /** After the last row: an empty group. */
  end?: ReactNode;
  /** A row's own keys (a lead's F2 and Del); `true` when it took the key. */
  onKey?: (index: number, key: string) => boolean;
}) {
  const [active, setActive] = useState(0);
  const grid = useRef<HTMLDivElement>(null);
  const at = Math.min(selected ?? active, Math.max(rows.length - 1, 0));

  // Roving focus: one row is a Tab stop, with its actions; the others' actions aren't.
  useLayoutEffect(() => {
    grid.current?.querySelectorAll<HTMLElement>("[role=row]").forEach((row, i) => {
      row
        .querySelectorAll<HTMLElement>(".row-actions button")
        .forEach((b) => (b.tabIndex = i === at ? 0 : -1));
    });
  });

  const rowAt = (i: number) => grid.current?.querySelectorAll<HTMLElement>("[role=row]")[i];
  const moveTo = (i: number) => {
    const next = Math.max(0, Math.min(rows.length - 1, i));
    setActive(next);
    rowAt(next)?.focus();
    if (panelOpen) onSelect(next);
  };

  const keys = (e: KeyboardEvent) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>("[role=row]");
    if (!row) return;
    const i = Number(row.dataset.index);
    const onRow = e.target === row;
    const page = Math.max(
      1,
      Math.floor((grid.current?.clientHeight ?? 600) / (row.offsetHeight || 96)),
    );
    const go: Record<string, () => void> = {
      ArrowDown: () => moveTo(i + 1),
      ArrowUp: () => (i === 0 && onAbove ? onAbove() : moveTo(i - 1)),
      Home: () => moveTo(0),
      End: () => moveTo(rows.length - 1),
      PageDown: () => moveTo(i + page),
      PageUp: () => moveTo(i - page),
      ArrowRight: () => onRow && row.querySelector<HTMLElement>(".row-actions button")?.focus(),
      ArrowLeft: () => !onRow && row.focus(),
      Enter: () => onRow && onOpen(i, "enter"),
    };
    if (onRow && onKey?.(i, e.key)) e.preventDefault();
    else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      // Shift F10 opens the row's More, once it has loaded what it needs.
      const more = row.querySelector<HTMLElement>(".row-actions [aria-haspopup=menu]");
      if (!more) return;
      e.preventDefault();
      more.focus();
      window.setTimeout(() => more.click(), 60);
    } else if (go[e.key] && !(e.key === "Enter" && !onRow)) {
      e.preventDefault();
      go[e.key]();
    }
  };

  return (
    <div
      ref={grid}
      role="grid"
      aria-label={label}
      aria-rowcount={rows.length}
      className="paper-grid"
      onKeyDown={keys}
      onMouseLeave={() => onPointer?.(null)}
    >
      {rows.map((row, i) => (
        <Fragment key={row.key}>
          {row.above}
          <div
            role="row"
            data-index={i}
            data-key={row.key}
            aria-rowindex={i + 1}
            aria-selected={selected === i}
            aria-label={
              row.lead && !row.draft
                ? `Lead, ${row.lead.resolved ? "resolved" : "open"}: ${row.title}`
                : undefined
            }
            tabIndex={i === at ? 0 : -1}
            className={`paper-row${row.lead ? ` lead${row.lead.resolved ? " resolved" : ""}` : ""}${selected === i ? " selected" : ""}${row.always ? "" : " quiet-actions"}${row.draft ? " draft" : ""}${row.tone ? ` ${row.tone}` : ""}${row.enter === undefined ? "" : " enter"}`}
            style={{ "--enter": row.enter ?? 0 } as React.CSSProperties}
            onFocus={(e) => e.target === e.currentTarget && setActive(i)}
            onMouseEnter={() => onPointer?.(i)}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest(".row-actions")) return;
              setActive(i);
              onOpen(i, "click");
            }}
          >
            <div role="gridcell" className="row-main">
              <span className="row-mark">{row.mark}</span>
              <span className="row-title">{row.marked ?? (row.title || "Untitled")}</span>
              {!row.lead && (
                <>
                  <MetaLine authors={row.authors} journal={row.journal} year={row.year} />
                  <span className="row-labels">
                    {row.before}
                    {!row.draft && row.labels && <RowLabels labels={row.labels} />}
                  </span>
                </>
              )}
              {row.lines && <span className="row-lines">{row.lines}</span>}
            </div>
            <div role="gridcell" className="row-actions">
              {row.actions}
            </div>
          </div>
        </Fragment>
      ))}
      {end}
    </div>
  );
}

/**
 * Authors · journal · year, clamped to 2 lines (D160): the journal and year never wrap, so the
 * journal truncates first and the year stays. The whole line is in the tooltip and the paper view.
 */
export function MetaLine({
  authors,
  journal,
  year,
}: {
  authors: string[];
  journal?: string | null;
  year?: number | null;
}) {
  const line = metadataLine(authors, journal, year);
  if (!line) return null;
  const names = rowAuthors(authors);
  const tail = [journal, year?.toString()].filter(Boolean);
  return (
    <span className="row-meta" title={line}>
      {names}
      {names && tail.length > 0 && <span className="meta-dot"> · </span>}
      {tail.length > 0 && (
        <span className="meta-tail">
          {journal && <span className="meta-journal">{journal}</span>}
          {journal && year && <span className="meta-dot">&nbsp;·&nbsp;</span>}
          {year && <span>{year}</span>}
        </span>
      )}
    </span>
  );
}
