// Draws the graph for one camera, in MapNode's order: tethers · links · the active ones · halos ·
// papers · rings · findings and notes · leads · pins · the focus ring · labels · the line being drawn ·
// the dot being dragged. It says what goes where; the pen (`stage.ts`) knows how. Checked by engine.test.ts
// with a pen that only writes down what it's told.

import type { LinkType } from "../bindings.gen";
import { line as lineOf, onScreen, toScreen, type Camera, type Point } from "./geometry";
import { dotFor, type Dot, type Graph } from "./graph";
import type { Label } from "./labels";
import { num } from "./tokens";

/** A line's form: supports and extends share one; far out every link is a hairline. */
export type Stroke = "single" | "double" | "heavy" | "thin" | "hair" | "tether";
export type Shape = "paper" | "inbox" | "halo" | "finding" | "note" | "lead";

export interface Pen {
  /** Everything after this is new; what was drawn before goes. */
  begin(): void;
  line(stroke: Stroke, active: boolean, from: Point, to: Point, alpha: number): void;
  /** An arrowhead with its tip at `at`, or a chevron with its middle there. */
  marker(kind: "arrow" | "chevron", active: boolean, at: Point, angle: number, alpha: number): void;
  shape(kind: Shape, at: Point, radius: number, alpha: number): void;
  /** `radius`: the middle of its line. */
  ring(kind: "retracted" | "focus", at: Point, radius: number, width: number, alpha: number): void;
  pin(at: Point, alpha: number): void;
  label(label: Label, at: Point, alpha: number): void;
  /** What follows goes over the labels. */
  over(): void;
  end(): void;
}

/** How far past the edges the picture goes, so a short pan needs no new one. */
export const MARGIN = 240;

export type Spot = Point & { r: number };

/** How each dot is just now: dimmed, growing in, filling. Without a word on it, it's at rest. */
export type Look = {
  /** The dots that stay bright; `null`: all of them. */
  alpha: (id: string) => number;
  /** A swell or an arrival, times its size. */
  scale: (id: string) => number;
  /** From nothing (0) to there (1), for a dot or a node that is new. */
  arrived: (id: string) => number;
  /** From muted (0) to solid (1), for a paper that is filling; `null`: as it is. */
  fill: (id: string) => number | null;
  /** A lead's own fade as it resolves. */
  resolved: (dot: Dot) => number;
  selected: string | null;
  hovered: string | null;
  focused: string | null;
  /** A link's valid target, while you draw one. */
  target: string | null;
  /** The link hovered, or open in its popover. */
  line: string | null;
  dragged: string | null;
  drawing: { from: string; to: Point } | null;
  labels: Label[];
  labelAlpha: (id: string) => number;
};

const strokes: Record<LinkType, Stroke> = {
  Supports: "single",
  Extends: "single",
  Contradicts: "double",
  SameMechanism: "heavy",
  Related: "thin",
};

/**
 * From a dot's edge to its label: the gap, or past the keyboard's ring or the pin while it has one, so
 * neither is cut by the label's halo.
 */
export function labelGap(dot: Dot | undefined, r: number, ring: boolean, pin: boolean): number {
  const halo = num("map-paper-selected-halo-spread") * (dot ? r / dot.radius : 1);
  const gap = num("map-label-gap");
  return Math.max(
    gap,
    ring ? Math.max(num("map-focus-ring-gap"), halo + 1) + num("map-focus-ring-width") + 1 : 0,
    pin && dot?.pinned ? (r + halo + 1) * Math.SQRT1_2 + num("map-pin-size") - r + 1 : 0,
  );
}

/** Every node's place and radius on screen. */
export function spotsOf(
  graph: Graph,
  cam: Camera,
  scale: (id: string) => number,
): Map<string, Spot> {
  const spots = new Map<string, Spot>();
  const zoom = Math.min(cam.zoom, num("map-node-max-zoom"));
  for (const dot of graph.dots.values()) {
    const { x, y } = toScreen(cam, dot);
    const r = onScreen(dot.radius, num("map-paper-min-screen-radius"), cam.zoom);
    spots.set(dot.id, { x, y, r: r * scale(dot.id) });
  }
  for (const small of graph.smalls.values()) {
    const parent = spots.get(small.parent)!;
    const r = onScreen(small.radius, num("map-node-min-screen-radius"), cam.zoom);
    // From its parent's size at rest, so a swell doesn't push it.
    const from = small.parent === small.paper ? parent.r / (scale(small.paper) || 1) : parent.r;
    const far = from + num("map-node-slot-gap") * zoom + r;
    spots.set(small.id, {
      x: parent.x + far * Math.cos(small.angle),
      y: parent.y + far * Math.sin(small.angle),
      r: r * scale(small.id),
    });
  }
  return spots;
}

export function paint(
  pen: Pen,
  graph: Graph,
  spots: Map<string, Spot>,
  zoom: number,
  size: { width: number; height: number },
  look: Look,
) {
  const visible = (p: Point, r = 0) =>
    p.x > -MARGIN - r &&
    p.y > -MARGIN - r &&
    p.x < size.width + MARGIN + r &&
    p.y < size.height + MARGIN + r;
  const crosses = (a: Point, b: Point) =>
    Math.max(a.x, b.x) > -MARGIN &&
    Math.max(a.y, b.y) > -MARGIN &&
    Math.min(a.x, b.x) < size.width + MARGIN &&
    Math.min(a.y, b.y) < size.height + MARGIN;
  const drawn = [...graph.dots.values()].filter((d) => d.id !== look.dragged);
  const at = (id: string) => spots.get(id)!;
  /** What the drawing has grown by, for what keeps its share of a dot: the halo, the ring. */
  const grown = (dot: Dot) => at(dot.id).r / dot.radius;
  const alive = new Set(
    [look.selected, look.hovered, look.focused].flatMap((id) => {
      const dot = id && dotFor(graph, id);
      return dot ? [dot.id] : [];
    }),
  );
  const seenSmall = [...graph.smalls.values()].filter((s) => visible(at(s.id)));

  pen.begin();
  for (const s of seenSmall) {
    const [a, b] = [at(s.parent), at(s.id)];
    const [ux, uy] = [Math.cos(s.angle), Math.sin(s.angle)];
    pen.line(
      "tether",
      false,
      { x: a.x + ux * a.r, y: a.y + uy * a.r },
      { x: b.x - ux * b.r, y: b.y - uy * b.r },
      look.alpha(s.paper) * look.arrived(s.id),
    );
  }

  const far = zoom < num("map-zoom-links-thin");
  const isActive = (l: Graph["lines"][number]) =>
    l.id === look.line || alive.has(l.fromDot) || alive.has(l.toDot);
  const link = (l: Graph["lines"][number], active: boolean) => {
    const [a, b] = [at(l.from), at(l.to)];
    if (!crosses(a, b)) return;
    const hair = far && !active;
    const path = lineOf(a, a.r, b, b.r, hair ? 0 : l.aside);
    if (!path) return;
    const { from, to, angle } = path;
    const alpha =
      (active ? 1 : Math.min(look.alpha(l.fromDot), look.alpha(l.toDot))) *
      Math.min(look.arrived(l.fromDot), look.arrived(l.toDot));
    if (hair) return pen.line("hair", false, from, to, alpha);
    if (l.kind === "Supports") {
      const back = num("map-link-arrow-length") - 0.5;
      const neck = { x: to.x - Math.cos(angle) * back, y: to.y - Math.sin(angle) * back };
      pen.line("single", active, from, neck, alpha);
      return pen.marker("arrow", active, to, angle, alpha);
    }
    pen.line(strokes[l.kind], active, from, to, alpha);
    if (l.kind === "Extends")
      pen.marker(
        "chevron",
        active,
        { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
        angle,
        alpha,
      );
  };
  const active = graph.lines.filter(isActive);
  for (const l of graph.lines) if (!isActive(l)) link(l, false);
  for (const l of active) link(l, true);

  // Halos: what is selected, and a link's target.
  const halo = num("map-paper-selected-halo-spread");
  for (const id of new Set([look.selected, look.target])) {
    const small = id && graph.smalls.get(id);
    const dot = id && graph.dots.get(id);
    if (!small && !dot) continue;
    const spot = at(id!);
    const spread = halo * (small ? spot.r / small.radius : grown(dot as Dot));
    pen.shape("halo", spot, spot.r + spread, 1);
  }

  const dotShape = (dot: Dot, spot: Spot) => {
    const alpha = look.alpha(dot.id) * look.arrived(dot.id);
    if (dot.kind === "lead")
      // Dimmed or resolved, whichever is fainter: both at once would lose it.
      return pen.shape("lead", spot, spot.r, Math.min(alpha, look.resolved(dot)));
    const fill = look.fill(dot.id) ?? (dot.inbox ? 0 : 1);
    if (fill < 1) pen.shape("inbox", spot, spot.r, alpha);
    if (fill > 0) pen.shape("paper", spot, spot.r, alpha * fill);
  };
  const dotRing = (dot: Dot, spot: Spot) => {
    if (!dot.retracted) return;
    const k = grown(dot);
    const width = Math.max(num("map-paper-retracted-ring-width") * k, 0.75);
    const gap = num("map-paper-retracted-ring-gap") * k;
    const alpha = look.alpha(dot.id) * look.arrived(dot.id);
    pen.ring("retracted", spot, spot.r + gap + width / 2, width, alpha);
  };
  const papers = drawn.filter((d) => visible(at(d.id)));
  for (const dot of papers) if (dot.kind === "paper") dotShape(dot, at(dot.id));
  for (const dot of papers) dotRing(dot, at(dot.id));
  for (const s of seenSmall)
    pen.shape(s.kind, at(s.id), at(s.id).r, look.alpha(s.paper) * look.arrived(s.id));
  for (const dot of papers) if (dot.kind === "lead") dotShape(dot, at(dot.id));

  for (const id of new Set([look.selected, look.hovered])) {
    const dot = id ? graph.dots.get(id) : undefined;
    if (!dot?.pinned || dot.id === look.dragged) continue;
    const spot = at(dot.id);
    const size = num("map-pin-size");
    // At 45° up and right, just outside the halo.
    const out = (spot.r + halo * grown(dot) + 1) * Math.SQRT1_2 + size / 2;
    pen.pin({ x: spot.x + out, y: spot.y - out }, 1);
  }
  if (look.focused && spots.has(look.focused)) {
    const spot = at(look.focused);
    const dot = graph.dots.get(look.focused);
    const width = num("map-focus-ring-width");
    // Its own gap, and always outside the halo, which grows with the dot.
    const gap = Math.max(num("map-focus-ring-gap"), halo * (dot ? grown(dot) : 1) + 1);
    pen.ring("focus", spot, spot.r + gap + width / 2, width, 1);
  }

  for (const label of look.labels) {
    const spot = spots.get(label.id);
    if (!spot || label.id === look.dragged) continue;
    const radius = spot.r / (look.scale(label.id) || 1);
    const held = label.id === look.selected || label.id === look.hovered;
    if (label.off) {
      const under = { x: spot.x + label.off.x, y: spot.y + label.off.y };
      pen.label(label, under, look.labelAlpha(label.id));
      continue;
    }
    const gap =
      radius + labelGap(graph.dots.get(label.id), radius, label.id === look.focused, held);
    const x = label.left ? spot.x - gap - label.width : spot.x + gap;
    pen.label(label, { x, y: spot.y - label.height / 2 }, look.labelAlpha(label.id));
  }

  pen.over();
  if (look.drawing) {
    const from = spots.get(look.drawing.from);
    const target = look.target ? spots.get(look.target) : null;
    const end = target ?? { ...look.drawing.to, r: -num("map-link-end-gap") };
    const path = from && lineOf(from, from.r, end, end.r, 0);
    if (path) pen.line("single", true, path.from, path.to, 1);
  }
  const dragged = look.dragged ? graph.dots.get(look.dragged) : undefined;
  if (dragged) {
    dotShape(dragged, at(dragged.id));
    dotRing(dragged, at(dragged.id));
  }
  pen.end();
}
