// Vault search in the list pane (S8, F-10, D211): its field, your words marked, and the line that says
// where they were found. `searching.ts` asks.

import type { RefObject } from "react";
import type { Piece, VaultHit } from "../bindings.gen";
import { authorPieces, isYours, placeOf } from "../lib/related";
import { Icon } from "./Icon";

/** The pane's field (SearchField): × and Esc clear it; ↓, or Esc again, goes on to the list. */
export function VaultField({
  field,
  value,
  label,
  onChange,
  onLeave,
}: {
  field: RefObject<HTMLInputElement | null>;
  value: string;
  /** "Search your vault", "Search Recovery": its placeholder and its name. */
  label: string;
  onChange: (value: string) => void;
  /** To the list's first row, or the open one's. */
  onLeave: (how: "down" | "escape") => void;
}) {
  return (
    <div className="pane-search" role="search">
      <Icon name="search" />
      <input
        ref={field}
        type="search"
        className="search-input"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            if (value) onChange("");
            else onLeave("escape");
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            onLeave("down");
          }
        }}
      />
      {value && (
        <button
          type="button"
          className="button quiet icon-only small"
          aria-label="Clear the search"
          onClick={() => {
            onChange("");
            field.current?.focus();
          }}
        >
          <Icon name="close" />
        </button>
      )}
    </div>
  );
}

/** Text with the words that matched marked. */
export function Marked({ pieces }: { pieces: Piece[] }) {
  return pieces.map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text));
}

/**
 * Where a result matched, and its words there: "Finding 2 · Takeaway · Light training eases…". Your
 * own words read in the reading face. A title's words show here only where the row cuts it.
 */
export function MatchLine({ hit }: { hit: VaultHit }) {
  const { matched, snippet } = hit;
  return (
    <span className={`match-line${matched === "Title" ? " of-title" : ""}`}>
      <span className="match-place">{placeOf(hit)}</span>
      {snippet.length > 0 && (
        <span className="match-snippet">
          {" · "}
          <span className={isYours(matched) ? "yours" : undefined}>
            <Marked pieces={matched === "Authors" ? authorPieces(snippet) : snippet} />
          </span>
        </span>
      )}
    </span>
  );
}
