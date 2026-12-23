// Where the dots go (D72, D73): links pull, dots repel, each top category gathers weakly, and
// nothing overlaps. All of them, for the first time and Tidy up, or only those that are new, around the
// others, which stay where they are. Runs in `layout.worker.ts`; checked by layout.test.ts.

import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
} from "d3-force";
import type { Point } from "./geometry";

export type LayoutNode = Point & {
  id: string;
  radius: number;
  /** Has findings or notes around it: they need room. */
  room: boolean;
  /** Its top category; `null` for an Inbox paper or a lead. */
  group: string | null;
  /** It has no place yet. */
  unplaced: boolean;
  pinned: boolean;
};
export type LayoutLink = { from: string; to: string };
export type LayoutTask = {
  nodes: LayoutNode[];
  links: LayoutLink[];
  /** Only these move; without it, everything but the pinned. */
  only?: string[];
};
export type Places = Record<string, Point>;

type Node = SimulationNodeDatum & {
  id: string;
  x: number;
  y: number;
  radius: number;
  room: boolean;
  home: Point | null;
};

// Sitting 10's values, from the density studies the boards are drawn on.
const DISTANCE = 34;
const LINK = 0.35;
const REPEL = -38;
/** Among dots that stay: enough to find room, not to be pushed away. */
const NUDGE = -6;
const REACH = 400;
const GATHER = 0.045;
const SLOTS = 16;
const APART = 4;
/** From the last dot out to a new one that has nothing to sit beside. */
const EDGE = 44;

/** The same vault always gets the same map. */
function seeded() {
  let seed = 12345;
  return () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
}
/** A direction of its own for an id, so new dots spread along the edge. */
const angleOf = (id: string) => {
  let hash = 0;
  for (const letter of id) hash = (hash * 31 + letter.codePointAt(0)!) >>> 0;
  return ((hash % 3600) / 3600) * 2 * Math.PI;
};
const mean = (points: Point[]): Point => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
});

/**
 * Each top category's place: where its dots are now, so Tidy up keeps the map you know (D73), or at
 * first on a ring that grows with the vault; then moved apart until none lies on another.
 */
function homes(nodes: LayoutNode[]): Map<string, Point> {
  const groups = [...new Set(nodes.flatMap((n) => n.group ?? []))].sort();
  const spread = 46 * Math.sqrt(nodes.length);
  const at = groups.map((group, i) => {
    const own = nodes.filter((n) => n.group === group);
    const placed = own.filter((n) => !n.unplaced);
    const angle = (2 * Math.PI * i) / groups.length;
    const start = placed.length
      ? mean(placed)
      : groups.length <= 2
        ? { x: groups.length === 1 ? 0 : (i - 0.5) * 120, y: 0 }
        : { x: spread * 0.9 * Math.cos(angle), y: spread * 0.6 * Math.sin(angle) };
    return { group, radius: 24 * Math.sqrt(own.length), ...start };
  });
  if (at.length > 2)
    forceSimulation(at)
      .force("apart", forceCollide<(typeof at)[number]>((g) => g.radius).strength(0.7))
      .randomSource(seeded())
      .stop()
      .tick(60);
  return new Map(at.map(({ group, x, y }) => [group, { x, y }]));
}

/** Just outside the dots, in a direction. */
function edge(dots: Point[], angle: number): Point {
  if (!dots.length) return { x: 0, y: 0 };
  const center = mean(dots);
  const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
  let out = 0;
  for (const d of dots) {
    const [dx, dy] = [d.x - center.x, d.y - center.y];
    const along = dx * ux + dy * uy;
    // Only what lies that way, so a long arm of the map doesn't push the whole edge out.
    if (along > 0 && Math.abs(dx * uy - dy * ux) <= Math.max(along * 0.3, EDGE))
      out = Math.max(out, along);
  }
  return { x: center.x + ux * (out + EDGE), y: center.y + uy * (out + EDGE) };
}

function run(nodes: Node[], links: LayoutLink[], ticks: number, repel = REPEL) {
  const ids = new Set(nodes.map((n) => n.id));
  forceSimulation(nodes)
    .force(
      "link",
      forceLink<Node, { source: string | Node; target: string | Node }>(
        links
          .filter((l) => ids.has(l.from) && ids.has(l.to) && l.from !== l.to)
          .map((l) => ({ source: l.from, target: l.to })),
      )
        .id((n) => n.id)
        .distance((l) => DISTANCE + (l.source as Node).radius + (l.target as Node).radius)
        .strength(LINK),
    )
    .force("repel", forceManyBody<Node>().strength(repel).distanceMax(REACH))
    .force(
      "x",
      forceX<Node>((n) => n.home?.x ?? 0).strength((n) => (n.home ? GATHER : 0)),
    )
    .force(
      "y",
      forceY<Node>((n) => n.home?.y ?? 0).strength((n) => (n.home ? GATHER : 0)),
    )
    .force("collide", forceCollide<Node>((n) => n.radius + (n.room ? SLOTS : APART)).strength(0.9))
    .randomSource(seeded())
    .stop()
    .tick(ticks);
}

const hold = (n: Node): Node => ({ ...n, fx: n.x, fy: n.y });

/** Whole pixels: what the vault keeps (`Place`). */
const placesOf = (nodes: Node[]): Places =>
  Object.fromEntries(
    nodes
      .filter((n) => n.fx == null)
      .map((n) => [n.id, { x: Math.round(n.x), y: Math.round(n.y) }]),
  );

export function layout({ nodes, links, only }: LayoutTask): Places {
  const linked = new Set(links.flatMap((l) => (l.from === l.to ? [] : [l.from, l.to])));
  const node = ({ id, x, y, radius, room }: LayoutNode, home: Point | null): Node => ({
    id,
    x,
    y,
    radius,
    room,
    home,
  });
  if (only) {
    const moving = new Set(only);
    const still = nodes.filter((n) => !moving.has(n.id) && !n.unplaced);
    const placed = new Map<string, Point>(still.map((n) => [n.id, n]));
    const out: Node[] = [];
    // One after another: a new dot can sit beside another new one.
    for (const n of nodes.filter((n) => moving.has(n.id))) {
      const beside = links.flatMap((l) => {
        const other = l.from === n.id ? l.to : l.to === n.id ? l.from : null;
        const at = other && placed.get(other);
        return at ? [at] : [];
      });
      const same = n.group ? still.filter((s) => s.group === n.group) : [];
      const angle = angleOf(n.id);
      const near = beside.length ? mean(beside) : same.length ? mean(same) : null;
      const at = near
        ? { x: near.x + Math.cos(angle) * DISTANCE, y: near.y + Math.sin(angle) * DISTANCE }
        : edge([...placed.values()], angle);
      placed.set(n.id, at);
      out.push(node({ ...n, ...at }, at));
    }
    run([...still.map((n) => hold(node(n, null))), ...out], links, 120, NUDGE);
    return placesOf(out);
  }

  const home = homes(nodes);
  const random = seeded();
  const jitter = () => (random() - 0.5) * 40;
  // Everything with a category or a link first; then the rest along the edge of what that made.
  const inside = (n: LayoutNode) => linked.has(n.id) || n.group !== null || n.pinned;
  const first = nodes.filter(inside).map((n) => {
    const at = (n.group && home.get(n.group)) || { x: 0, y: 0 };
    const start = n.unplaced ? { x: at.x + jitter(), y: at.y + jitter() } : n;
    const made = node({ ...n, x: start.x, y: start.y }, at);
    return n.pinned ? hold(made) : made;
  });
  run(first, links, 300);
  const settled = first.map((n) => ({ x: n.x, y: n.y }));
  const alone = nodes.filter((n) => !inside(n));
  // Scattered along the edge, wider the more there are, so they never line up.
  const wide = Math.min(90, 8 * Math.sqrt(alone.length));
  const loners = alone.map((n, i) => {
    const angle = (2 * Math.PI * (i + random() * 0.8)) / alone.length + 0.4;
    const at = edge(settled, angle);
    const [out, along] = [random() * wide, (random() - 0.5) * wide];
    const place = {
      x: at.x + Math.cos(angle) * out - Math.sin(angle) * along,
      y: at.y + Math.sin(angle) * out + Math.cos(angle) * along,
    };
    return node({ ...n, ...place }, place);
  });
  if (loners.length) run([...first.map(hold), ...loners], [], 120, NUDGE);
  return placesOf([...first, ...loners]);
}
