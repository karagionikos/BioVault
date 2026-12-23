// Where things are on the map, and how big (D169–D171, D194): the camera, a dot's size, the slots
// findings and notes sit in, a link's line, and the next dot in a direction. Pure functions: the
// engine uses them, and geometry.test.ts checks them.

import { num } from "./tokens";

export type Point = { x: number; y: number };
/** On screen = on the map × zoom + (x, y). */
export type Camera = Point & { zoom: number };
export type Box = { left: number; top: number; right: number; bottom: number };

export const toScreen = (cam: Camera, p: Point): Point => ({
  x: p.x * cam.zoom + cam.x,
  y: p.y * cam.zoom + cam.y,
});
export const toMap = (cam: Camera, p: Point): Point => ({
  x: (p.x - cam.x) / cam.zoom,
  y: (p.y - cam.y) / cam.zoom,
});

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
export const clampZoom = (zoom: number) => clamp(zoom, num("map-zoom-min"), num("map-zoom-max"));

/** Zooms by `factor`, keeping what is under `at` (on screen) where it is. */
export function zoomAt(cam: Camera, factor: number, at: Point): Camera {
  const zoom = clampZoom(cam.zoom * factor);
  const f = zoom / cam.zoom;
  return { zoom, x: at.x - (at.x - cam.x) * f, y: at.y - (at.y - cam.y) * f };
}

export const middle = (box: Box): Point => ({
  x: (box.left + box.right) / 2,
  y: (box.top + box.bottom) / 2,
});

/** The camera with `p` in the middle of what you see, at the same zoom (D134). */
export function centerOn(cam: Camera, p: Point, seen: Box): Camera {
  const at = middle(seen);
  return { zoom: cam.zoom, x: at.x - p.x * cam.zoom, y: at.y - p.y * cam.zoom };
}

/** Room around the dots in Frame all, and around them on the map (MapControls). */
const FRAME = 48;
const AROUND = 40;

/** Frame all: every dot in what you see, never past zoom 2 and never under 0.25 (D194). */
export function frame(dots: Point[], seen: Box): Camera {
  const xs = dots.map((d) => d.x);
  const ys = dots.map((d) => d.y);
  const [left, right] = dots.length ? [Math.min(...xs), Math.max(...xs)] : [0, 0];
  const [top, bottom] = dots.length ? [Math.min(...ys), Math.max(...ys)] : [0, 0];
  const zoom = clamp(
    Math.min(
      (seen.right - seen.left - 2 * FRAME) / (right - left + AROUND),
      (seen.bottom - seen.top - 2 * FRAME) / (bottom - top + AROUND),
    ),
    num("map-zoom-min"),
    num("map-node-max-zoom"),
  );
  const center = { x: (left + right) / 2, y: (top + bottom) / 2 };
  return centerOn({ zoom, x: 0, y: 0 }, center, seen);
}

/** The camera moved just enough for `p` (on screen) to be `room` inside what you see, or the same. */
export function keepInside(cam: Camera, p: Point, seen: Box, room: number): Camera {
  const into = (at: number, low: number, high: number) => {
    const r = Math.min(room, (high - low) / 2);
    return clamp(at, low + r, high - r) - at;
  };
  const dx = into(p.x, seen.left, seen.right);
  const dy = into(p.y, seen.top, seen.bottom);
  return dx || dy ? { ...cam, x: cam.x + dx, y: cam.y + dy } : cam;
}

/** A paper's radius at zoom 1: its area grows with its links, up to a soft cap; in the Inbox, the base. */
export function paperRadius(links: number, inbox: boolean): number {
  const base = num("map-paper-radius");
  if (inbox || !links) return base;
  const most = num("map-paper-max-radius");
  const r = base * Math.sqrt(1 + links / num("map-paper-growth-links"));
  return (r * most) / (most ** 4 + r ** 4) ** 0.25;
}

/** On screen: it scales with the zoom up to 2, and is never under `least`. */
export const onScreen = (radius: number, least: number, zoom: number) =>
  Math.min(Math.max(radius * zoom, least), radius * num("map-node-max-zoom"));

const TURN = 2 * Math.PI;
const turn = (angle: number) => ((angle % TURN) + TURN) % TURN;
/** Up and to the right, for a paper with no links. */
const FIRST = -Math.PI / 4;
const STEP = Math.PI / 4;

/** The middle of the widest gap between `angles`. */
export function widestGap(angles: number[]): number {
  if (!angles.length) return FIRST;
  const sorted = angles.map(turn).sort((a, b) => a - b);
  let best = { gap: 0, from: 0 };
  sorted.forEach((from, i) => {
    const gap = i + 1 < sorted.length ? sorted[i + 1] - from : sorted[0] + TURN - from;
    if (gap > best.gap) best = { gap, from };
  });
  return best.from + best.gap / 2;
}

const apart = (a: number, b: number) => Math.abs(turn(a - b + Math.PI) - Math.PI);

/**
 * The directions `n` nodes sit in around their parent: the middle of the widest gap between its links,
 * then 45° either side, and so on (D169), skipping a direction already `taken`.
 */
export function slots(links: number[], n: number, taken: number[] = []): number[] {
  const first = widestGap(links);
  const out: number[] = [];
  for (let i = 0; out.length < n; i++) {
    const angle = first + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * STEP;
    // Past a full turn they share directions.
    if (i >= 8 || !taken.some((t) => apart(t, angle) < STEP / 2)) out.push(angle);
  }
  return out;
}

/**
 * A line between two nodes, stopping `map-link-end-gap` short of each; `aside` moves it sideways, for
 * two links between one pair. `null`: they're too close to draw one.
 */
export function line(
  a: Point,
  aRadius: number,
  b: Point,
  bRadius: number,
  aside: number,
): { from: Point; to: Point; angle: number } | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  const gap = num("map-link-end-gap");
  if (length < aRadius + bRadius + 2 * gap + 1) return null;
  const ux = dx / length;
  const uy = dy / length;
  const at = (from: Point, along: number) => ({
    x: from.x + ux * along - uy * aside,
    y: from.y + uy * along + ux * aside,
  });
  return {
    from: at(a, aRadius + gap),
    to: at(b, -bRadius - gap),
    angle: Math.atan2(dy, dx),
  };
}

/** How far `p` is from the line between `a` and `b`. */
export function fromLine(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

export type Direction = "left" | "right" | "up" | "down";
const ways: Record<Direction, Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};

/** The nearest of `dots` in a direction from `from`, within 45° either side (D171). */
export function nextIn<T extends Point>(from: Point, way: Direction, dots: T[]): T | null {
  const { x, y } = ways[way];
  let best: T | null = null;
  let nearest = Infinity;
  for (const dot of dots) {
    const dx = dot.x - from.x;
    const dy = dot.y - from.y;
    const along = dx * x + dy * y;
    const across = Math.abs(dx * y - dy * x);
    if (along <= 0 || across > along) continue;
    const far = Math.hypot(dx, dy);
    if (far < nearest) {
      nearest = far;
      best = dot;
    }
  }
  return best;
}

export function nearest<T extends Point>(to: Point, dots: T[]): T | null {
  let best: T | null = null;
  let least = Infinity;
  for (const dot of dots) {
    const far = Math.hypot(dot.x - to.x, dot.y - to.y);
    if (far < least) [least, best] = [far, dot];
  }
  return best;
}
