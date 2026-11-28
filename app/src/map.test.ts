import { describe, expect, it } from "vitest";
import { frameStats, makeGraph, moveCamera, zoomAt, type Camera, type Point } from "./map.ts";

const toWorld = (cam: Camera, p: Point) => ({
  x: (p.x - cam.x) / cam.scale,
  y: (p.y - cam.y) / cam.scale,
});

describe("map check", () => {
  it("builds the requested dots and lines, without self-loops", () => {
    const { dots, lines } = makeGraph(1000, 3000);
    expect(dots).toHaveLength(1000);
    expect(lines).toHaveLength(3000);
    for (const [a, b] of lines) {
      expect(a).not.toBe(b);
      expect(dots[a]).toBeDefined();
      expect(dots[b]).toBeDefined();
    }
  });

  it("zooms around the cursor and clamps the scale", () => {
    const cam = { x: 100, y: 50, scale: 1 };
    const cursor = { x: 300, y: 200 };
    const zoomed = zoomAt(cam, 2.5, cursor.x, cursor.y);
    expect(toWorld(zoomed, cursor).x).toBeCloseTo(toWorld(cam, cursor).x);
    expect(toWorld(zoomed, cursor).y).toBeCloseTo(toWorld(cam, cursor).y);
    expect(zoomAt(cam, 1e6, 0, 0).scale).toBe(20);
  });

  it("pinch keeps the world point under the fingers' midpoint", () => {
    const cam = { x: 10, y: 20, scale: 0.5 };
    const before: [Point, Point] = [
      { x: 100, y: 100 },
      { x: 200, y: 100 },
    ];
    const after: [Point, Point] = [
      { x: 120, y: 160 },
      { x: 320, y: 160 },
    ];
    const moved = moveCamera(cam, before, after);
    expect(moved.scale).toBeCloseTo(1); // fingers spread twice as far
    const w0 = toWorld(cam, { x: 150, y: 100 });
    const w1 = toWorld(moved, { x: 220, y: 160 });
    expect(w1.x).toBeCloseTo(w0.x);
    expect(w1.y).toBeCloseTo(w0.y);
  });

  it("one finger pans without zooming", () => {
    const p = { x: 5, y: 5 };
    const q = { x: 25, y: -5 };
    expect(moveCamera({ x: 0, y: 0, scale: 2 }, [p, p], [q, q])).toEqual({
      x: 20,
      y: -10,
      scale: 2,
    });
  });

  it("summarizes frame times", () => {
    const s = frameStats([...Array(19).fill(10), 50]);
    expect(s.fps).toBeCloseTo(1000 / 12);
    expect(s.p95).toBe(10);
    expect(s.worst).toBe(50);
  });
});
