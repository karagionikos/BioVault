// What a dot says when the pointer rests on it (MapHoverCard, D195): it only shows, and never takes the
// focus. Below its dot, or above near the map's foot, always inside what you see of the map.

import { useLayoutEffect, useRef } from "react";
import { LeadMark } from "../components/LeadView";
import { RowLabels, StatusDot } from "../components/badges";
import { gap } from "../lib/dom";
import { isRetracted, shortDay } from "../lib/format";
import { linksWord } from "../lib/links";
import type { Engine } from "./engine";
import type { Dot } from "./graph";

/** Its start, before the dot's center. */
const BEFORE = 24;

export function HoverCard({ dot, engine }: { dot: Dot; engine: Engine }) {
  const card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = card.current;
    const spot = engine.spot(dot.id);
    if (!el || !spot) return;
    const { left, right, top, bottom } = engine.seen;
    const [width, height] = [el.offsetWidth, el.offsetHeight];
    const [away, inset] = [gap("space-3"), gap("space-2")];
    const below = spot.y + spot.r + away;
    const fits = below + height <= bottom - inset || spot.y - spot.r - away - height < top + inset;
    const x = Math.max(left + inset, Math.min(spot.x - BEFORE, right - inset - width));
    el.style.setProperty("left", `${Math.round(x)}px`);
    el.style.setProperty("top", `${Math.round(fits ? below : spot.y - spot.r - away - height)}px`);
  }, [dot, engine]);
  const { row, lead } = dot;
  return (
    <div ref={card} className="hover-card" role="tooltip">
      {row ? (
        <>
          <p className="row-title">{row.title || "Untitled"}</p>
          <span className="labels">
            {row.year && <span className="badge">{row.year}</span>}
            <RowLabels labels={row.labels} />
          </span>
          <p className="hover-state">
            <StatusDot
              status={dot.inbox ? "Inbox" : "Processed"}
              retracted={isRetracted(row.labels.retraction)}
            />
            {dot.inbox ? "Inbox" : "Processed"} · {linksWord(dot.links)}
          </p>
        </>
      ) : (
        <>
          <p className={`row-words${dot.resolved ? " resolved" : ""}`}>{lead!.text}</p>
          <p className="hover-state">
            <LeadMark resolved={dot.resolved} />
            Lead ·{" "}
            {dot.resolved
              ? `resolved${lead!.resolved_at ? ` ${shortDay(lead!.resolved_at)}` : ""}`
              : "open"}{" "}
            · {linksWord(dot.links)}
          </p>
        </>
      )}
    </div>
  );
}
