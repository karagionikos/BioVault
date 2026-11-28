// Pure pieces kept from the Spike 0 map check (D86) for the renderer of step 1.7: camera math,
// plus a synthetic scene and frame statistics for its measurements. The test screen itself is gone.

export type Point = { x: number; y: number };
export type Dot = Point & { cluster: number };
/** screen = world × scale + (x, y) */
export type Camera = Point & { scale: number };

const MIN_SCALE = 0.05;
const MAX_SCALE = 20;

/** Dots in Gaussian clusters on a ring; 4 in 5 lines stay inside a cluster, like a laid-out map. */
export function makeGraph(dotCount: number, lineCount: number, clusters = 8, random = Math.random) {
  const dots: Dot[] = Array.from({ length: dotCount }, (_, i) => {
    const cluster = i % clusters;
    const angle = (2 * Math.PI * cluster) / clusters;
    const r = 60 * Math.sqrt(-2 * Math.log(1 - random())); // Box–Muller: a 2D Gaussian point
    const t = 2 * Math.PI * random();
    return {
      cluster,
      x: 280 * Math.cos(angle) + r * Math.cos(t),
      y: 280 * Math.sin(angle) + r * Math.sin(t),
    };
  });
  const perCluster = Math.floor(dotCount / clusters);
  const lines: [number, number][] = [];
  while (lines.length < lineCount) {
    const a = Math.floor(random() * dotCount);
    const b =
      random() < 0.8
        ? clusters * Math.floor(random() * perCluster) + (a % clusters) // a dot of a's cluster
        : Math.floor(random() * dotCount);
    if (a !== b) lines.push([a, b]);
  }
  return { dots, lines };
}

/** Zoom by `factor`, keeping the world point under screen point (sx, sy) where it is. */
export function zoomAt(cam: Camera, factor: number, sx: number, sy: number): Camera {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, cam.scale * factor));
  const f = scale / cam.scale;
  return { scale, x: sx - (sx - cam.x) * f, y: sy - (sy - cam.y) * f };
}

/**
 * One or two fingers moved from `before` to `after` (one finger: the same point twice).
 * The world point under the old midpoint ends under the new one, zoomed by the change in spread.
 */
export function moveCamera(cam: Camera, before: [Point, Point], after: [Point, Point]): Camera {
  const mid = ([p, q]: [Point, Point]) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  const spread = ([p, q]: [Point, Point]) => Math.hypot(p.x - q.x, p.y - q.y);
  const m0 = mid(before);
  const m1 = mid(after);
  const panned = { ...cam, x: cam.x + m1.x - m0.x, y: cam.y + m1.y - m0.y };
  const d0 = spread(before);
  return d0 > 0 ? zoomAt(panned, spread(after) / d0, m1.x, m1.y) : panned;
}

/** Frame intervals (ms) → average fps, 95th-percentile and worst frame time. */
export function frameStats(intervals: number[]) {
  const sorted = [...intervals].sort((a, b) => a - b);
  const total = sorted.reduce((sum, ms) => sum + ms, 0);
  return {
    fps: (1000 * sorted.length) / total,
    p95: sorted[Math.floor(0.95 * (sorted.length - 1))],
    worst: sorted[sorted.length - 1],
  };
}
