// The map's arithmetic (D169–D171, D194).

import { describe, expect, it } from "vitest";
import {
  centerOn,
  frame,
  keepInside,
  line,
  nextIn,
  onScreen,
  paperRadius,
  slots,
  toMap,
  toScreen,
  widestGap,
  zoomAt,
} from "./geometry";

const seen = { left: 0, top: 0, right: 1000, bottom: 600 };
const deg = (angle: number) => Math.round((angle * 180) / Math.PI);

describe("the camera", () => {
  it("keeps what is under the pointer where it is while it zooms", () => {
    const cam = { x: 40, y: -30, zoom: 1 };
    const at = { x: 300, y: 200 };
    const before = toMap(cam, at);
    expect(toMap(zoomAt(cam, 1.5, at), at)).toEqual(before);
  });
  it("stays between a quarter and four times", () => {
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, 100, { x: 0, y: 0 }).zoom).toBe(4);
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, 0.001, { x: 0, y: 0 }).zoom).toBe(0.25);
  });
  it("frames every dot in what no pane covers, and never past twice", () => {
    const right = { ...seen, left: 400 };
    const dots = [
      { x: -500, y: -100 },
      { x: 900, y: 400 },
    ];
    const cam = frame(dots, right);
    for (const at of dots.map((d) => toScreen(cam, d))) {
      expect(at.x).toBeGreaterThanOrEqual(400 + 48);
      expect(at.x).toBeLessThanOrEqual(1000 - 48);
      expect(at.y).toBeGreaterThanOrEqual(48);
      expect(at.y).toBeLessThanOrEqual(600 - 48);
    }
    expect(frame([{ x: 7, y: 7 }], seen)).toEqual({ zoom: 2, x: 500 - 14, y: 300 - 14 });
    expect(frame([], seen).zoom).toBe(2);
  });
  it("centres a dot at the same zoom", () => {
    expect(
      toScreen(centerOn({ x: 9, y: 9, zoom: 1.5 }, { x: 20, y: 30 }, seen), { x: 20, y: 30 }),
    ).toEqual({ x: 500, y: 300 });
  });
  it("moves only as much as a dot near an edge needs", () => {
    const cam = { x: 0, y: 0, zoom: 1 };
    expect(keepInside(cam, { x: 500, y: 300 }, seen, 64)).toBe(cam);
    expect(keepInside(cam, { x: 990, y: 300 }, seen, 64)).toEqual({ x: -54, y: 0, zoom: 1 });
  });
});

describe("a dot's size", () => {
  it("grows with its links up to a soft cap, and not in the Inbox", () => {
    expect(paperRadius(0, false)).toBe(6);
    expect(paperRadius(40, true)).toBe(6);
    const sizes = [1, 5, 20, 100, 1000].map((n) => paperRadius(n, false));
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
    expect(sizes.at(-1)).toBeLessThan(14);
    expect(sizes.at(-1)).toBeGreaterThan(13);
  });
  it("scales with the zoom up to twice, and never gets too small to see", () => {
    expect(onScreen(6, 3, 1)).toBe(6);
    expect(onScreen(6, 3, 4)).toBe(12);
    expect(onScreen(6, 3, 0.25)).toBe(3);
  });
});

describe("the slots of findings and notes", () => {
  it("start in the middle of the widest gap between the links", () => {
    expect(deg(widestGap([0, Math.PI / 2]))).toBe(225);
    expect(deg(widestGap([]))).toBe(-45);
  });
  it("then go 45° either side", () => {
    expect(slots([], 3).map(deg)).toEqual([-45, 0, -90]);
  });
  it("skip a direction that is taken, and share once all are", () => {
    expect(slots([], 2, [-Math.PI / 4]).map(deg)).toEqual([0, -90]);
    expect(slots([], 20)).toHaveLength(20);
  });
});

describe("a link's line", () => {
  it("stops short of both ends", () => {
    const at = line({ x: 0, y: 0 }, 6, { x: 100, y: 0 }, 10, 0)!;
    expect(at.from.x).toBeGreaterThan(6);
    expect(at.to.x).toBeLessThan(90);
    expect(at.angle).toBe(0);
  });
  it("moves sideways beside a second one, and isn't drawn between dots that touch", () => {
    expect(line({ x: 0, y: 0 }, 6, { x: 100, y: 0 }, 6, 4)!.from.y).toBe(4);
    expect(line({ x: 0, y: 0 }, 6, { x: 12, y: 0 }, 6, 0)).toBeNull();
  });
});

describe("the arrows", () => {
  const dots = [
    { id: "far", x: 100, y: 0 },
    { id: "near", x: 40, y: 30 },
    { id: "steep", x: 5, y: 30 },
  ];
  it("go to the nearest dot within 45° of the direction", () => {
    expect(nextIn({ x: 0, y: 0 }, "right", dots)?.id).toBe("near");
    expect(nextIn({ x: 0, y: 0 }, "down", dots)?.id).toBe("steep");
    expect(nextIn({ x: 0, y: 0 }, "left", dots)).toBeNull();
  });
});
