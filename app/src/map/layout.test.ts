// Where the layout puts the dots (D72, D73).

import { describe, expect, it } from "vitest";
import { layout, type LayoutNode } from "./layout";

const node = (id: string, more: Partial<LayoutNode> = {}): LayoutNode => ({
  id,
  x: 0,
  y: 0,
  radius: 6,
  room: false,
  group: null,
  unplaced: true,
  pinned: false,
  ...more,
});
const far = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

describe("all of them", () => {
  const nodes = [
    ...Array.from({ length: 12 }, (_, i) => node(`s${i}`, { group: "sleep" })),
    ...Array.from({ length: 12 }, (_, i) => node(`c${i}`, { group: "caffeine" })),
    node("inbox"),
  ];
  const links = [1, 2, 3, 4, 5].flatMap((i) => [
    { from: "s0", to: `s${i}` },
    { from: "c0", to: `c${i}` },
  ]);
  const at = layout({ nodes, links });
  const ids = Object.keys(at);

  it("have a place in whole pixels, and none overlap", () => {
    expect(ids).toHaveLength(nodes.length);
    for (const id of ids) expect([at[id].x, at[id].y].every(Number.isInteger)).toBe(true);
    for (const a of ids)
      for (const b of ids) if (a < b) expect(far(at[a], at[b])).toBeGreaterThan(12);
  });
  it("gather by category", () => {
    const middle = (group: string) => {
      const own = ids.filter((id) => id.startsWith(group)).map((id) => at[id]);
      return {
        x: own.reduce((n, p) => n + p.x, 0) / own.length,
        y: own.reduce((n, p) => n + p.y, 0) / own.length,
      };
    };
    const [s, c] = [middle("s"), middle("c")];
    const own = ids.filter((id) => id !== "inbox");
    const right = own.filter(
      (id) => far(at[id], id[0] === "s" ? s : c) < far(at[id], id[0] === "s" ? c : s),
    );
    expect(right.length).toBeGreaterThan(own.length * 0.9);
  });
  it("the same vault gets the same map", () => {
    expect(layout({ nodes, links })).toEqual(at);
  });
  it("leave a pinned dot out", () => {
    const pinned = [...nodes, node("pin", { x: 500, y: 500, pinned: true, unplaced: false })];
    expect(layout({ nodes: pinned, links })).not.toHaveProperty("pin");
  });
});

describe("only new ones", () => {
  const still = [
    node("a", { x: 0, y: 0, unplaced: false, group: "sleep" }),
    node("b", { x: 300, y: 0, unplaced: false, group: "caffeine" }),
  ];
  it("go beside what they're linked to, else among their category, and nothing else moves", () => {
    const at = layout({
      nodes: [...still, node("n"), node("m", { group: "sleep" })],
      links: [{ from: "n", to: "b" }],
      only: ["n", "m"],
    });
    expect(Object.keys(at).sort()).toEqual(["m", "n"]);
    expect(far(at.n, still[1])).toBeLessThan(90);
    expect(far(at.m, still[0])).toBeLessThan(90);
  });
  it("go to the edge with nothing to sit beside", () => {
    const at = layout({ nodes: [...still, node("n")], links: [], only: ["n"] });
    expect(Math.min(...still.map((s) => far(at.n, s)))).toBeGreaterThan(20);
  });
  it("have a place in an empty vault", () => {
    const at = layout({ nodes: [node("n")], links: [], only: ["n"] });
    expect(Number.isFinite(at.n.x + at.n.y)).toBe(true);
  });
});
