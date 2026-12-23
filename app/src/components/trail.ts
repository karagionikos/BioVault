// The links you followed in the paper view, and the way back (D200).

import { useRef, useState } from "react";
import type { End, NodeKind } from "../bindings.gen";

/** Where a link led, or where you came from: a paper (at a finding) or a lead, and its scroll. */
export type Stop = {
  kind: Exclude<NodeKind, "Finding">;
  id: string;
  finding?: string;
  /** Its title or claim, for "Back to …". */
  name: string;
  scroll: number;
};

/**
 * The links you followed from what a list or the map opened. `root` names that opening: when it
 * changes, the way back is a new one.
 */
export function useTrail(root: string) {
  const [trail, setTrail] = useState<{ root: string; stops: Stop[]; n: number }>({
    root,
    stops: [],
    n: 0,
  });
  if (trail.root !== root) setTrail({ root, stops: [], n: trail.n });
  const stops = trail.root === root ? trail.stops : [];
  const scroll = useRef(0);
  /** `here`: what you leave; `from`: its title or claim. */
  const follow = (here: Pick<Stop, "kind" | "id">, from: string, end: End) => {
    const left = { kind: here.kind, id: here.id, name: from, scroll: scroll.current };
    const kind = end.kind === "Lead" ? "Lead" : "Paper";
    const id = end.kind === "Finding" ? end.paper! : end.id;
    scroll.current = 0;
    setTrail((t) => ({
      ...t,
      n: t.n + 1,
      stops: [
        ...(t.stops.length ? t.stops.slice(0, -1) : []),
        left,
        { kind, id, name: "", scroll: 0, finding: end.kind === "Finding" ? end.id : undefined },
      ],
    }));
  };
  const back = () => {
    scroll.current = 0;
    // The first stop is what the list opened: back there, the trail is over.
    setTrail((t) => ({ ...t, n: t.n + 1, stops: t.stops.slice(0, -1) }));
  };
  const at = stops.at(-1) ?? null;
  const before = stops.at(-2) ?? null;
  return {
    /** Where you are, once you've followed a link or come back from one. */
    at,
    /** Changes with every step, for the focus. */
    n: trail.n,
    back: before && { to: before.name, go: back },
    follow,
    onScroll: (top: number) => void (scroll.current = top),
  };
}
