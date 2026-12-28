// The map's labels (C19, D194).

import { describe, expect, it } from "vitest";
import { buildGraph } from "./graph";
import { chooseLabels, labelled, labelOf, short, type Candidate } from "./labels";
import { categories, places, vault } from "./vault.fake";

const data = vault();
const { dots } = buildGraph(data, (row) => row.status, true, places(data));
const words = (id: string, detail = false) =>
  labelOf(dots.get(id)!, categories, detail).map((l) => l.text);

describe("what a label says", () => {
  it("the category's deepest level over the title, and from zoom 2 the author and year", () => {
    expect(words("a")).toEqual(["MELATONIN", "Title of a"]);
    expect(words("a", true)).toEqual(["MELATONIN", "Title of a", "Ferracioli-Oda 2013"]);
    expect(words("c")).toEqual(["Title of c"]);
    expect(words("l")).toEqual(["Low doses work as well"]);
  });
  it("a paper with no title is Untitled, as everywhere", () => {
    const dot = dots.get("c")!;
    expect(labelOf({ ...dot, row: { ...dot.row!, title: " " } }, categories, false)[0].text).toBe(
      "Untitled",
    );
  });
  it("cuts at a word, and inside one that is longer than the room", () => {
    expect(short("Meta-analysis: melatonin for the treatment of primary sleep disorders")).toBe(
      "Meta-analysis: melatonin for the…",
    );
    expect(short("x".repeat(60))).toBe(`${"x".repeat(39)}…`);
    expect(short("  Two\n lines ")).toBe("Two lines");
    // A letter of two halves is never cut in two.
    expect(short("🧠".repeat(60))).toBe(`${"🧠".repeat(39)}…`);
  });
  it("at each zoom", () => {
    const busy = { ...dots.get("a")!, links: 4 };
    expect(labelled(busy, 0.5)).toBe(false);
    expect(labelled(busy, 0.6)).toBe(true);
    expect(labelled(dots.get("a")!, 1)).toBe(false);
    expect(labelled(dots.get("a")!, 1.2)).toBe(true);
    expect(labelled(dots.get("l")!, 1)).toBe(false);
  });
});

describe("which ones have room", () => {
  const seen = { left: 0, top: 0, right: 1000, bottom: 600 };
  const at = (id: string, x: number, y: number, more: Partial<Candidate> = {}): Candidate => ({
    id,
    x,
    y,
    r: 6,
    gap: 4,
    lines: [{ text: id, as: "title" }],
    order: 0,
    ...more,
  });
  const chosen = (list: Candidate[], big: Candidate[] = []) =>
    chooseLabels(list, big, seen, 2, () => 100).map((l) => l.id);

  it("the first in order wins, and the other waits", () => {
    expect(chosen([at("second", 100, 105, { order: 2 }), at("first", 100, 100)])).toEqual([
      "first",
    ]);
  });
  it("none covers a big dot or runs out of what you see", () => {
    const big = at("big", 160, 100, { r: 10 });
    expect(chosen([at("covers", 100, 100)], [big])).toEqual([]);
    expect(chosen([at("out", 950, 100)])).toEqual([]);
  });
  it("the one you point at always shows", () => {
    expect(chosen([at("first", 100, 100), at("hovered", 100, 105, { always: true })])).toEqual([
      "hovered",
    ]);
  });
  it("it's never cut: left when its right has no room, under its dot when neither side has (D262)", () => {
    const show = (x: number, y: number, over = seen) =>
      chooseLabels([at("open", x, y, { always: true })], [], over, 2, () => 300)[0];
    expect(show(500, 100).left).toBe(false);
    expect(show(500, 100).off).toBeUndefined();
    expect(show(800, 100).left).toBe(true);
    // Between two panes, 240 of the map: under it, inside what you see.
    const narrow = { left: 400, top: 0, right: 720, bottom: 600 };
    const { off, width, height } = show(500, 100, narrow);
    expect(500 + off!.x).toBeGreaterThanOrEqual(narrow.left);
    expect(500 + off!.x + width).toBeLessThanOrEqual(narrow.right);
    expect(off!.y).toBe(10);
    // At the bottom of the window, over it.
    expect(show(500, 590, narrow).off!.y).toBe(-10 - height);
  });
  it("a finding's goes to its left when its right is taken", () => {
    const [label] = chooseLabels(
      [at("f", 500, 100, { beside: "p" })],
      [at("p", 520, 100, { id: "p" })],
      seen,
      2,
      () => 100,
    );
    expect(label.left).toBe(true);
  });
});
