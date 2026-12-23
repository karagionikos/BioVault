// @vitest-environment jsdom
// What the map draws and finds (D169–D172, D194, D195), with a pen that writes it down.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VaultMap } from "../bindings.gen";
import { Engine } from "./engine";
import { toScreen } from "./geometry";
import { buildGraph } from "./graph";
import { Pencil } from "./stage.fake";
import { categories, finding, places, vault } from "./vault.fake";

const still = { on: false };
vi.mock("./motion", async (real) => ({
  ...(await real<typeof import("./motion")>()),
  reducedMotion: () => still.on,
}));

let now = 0;
let pen: Pencil;
let engine: Engine;
const build = (data: VaultMap) => buildGraph(data, (row) => row.status, true, places(data));
const at = (id: string) => toScreen(engine.cam, engine.graph.dots.get(id)!);
/** Lets `ms` pass, with its frames. */
const pass = (ms: number) => {
  vi.advanceTimersByTime(ms);
};

beforeEach(() => {
  vi.useFakeTimers();
  still.on = false;
  now = 0;
  vi.stubGlobal("requestAnimationFrame", (f: () => void) =>
    setTimeout(() => ((now += 16), f()), 16),
  );
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  pen = new Pencil();
  engine = new Engine(
    () => 80,
    () => now,
  );
  engine.attach(pen);
  engine.resize(1000, 600);
  engine.see({ left: 0, top: 0, right: 1000, bottom: 600 });
  engine.setGraph(build(vault()), categories);
  engine.frameAll(true);
  pass(500);
  return () => {
    engine.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  };
});

describe("the picture", () => {
  it("has the papers, the finding and its note, the lead and the links", () => {
    const kinds = pen.picture.shapes.map((s) => s.kind);
    for (const kind of ["paper", "inbox", "finding", "note", "lead"]) expect(kinds).toContain(kind);
    expect(new Set(pen.picture.lines.map((l) => l.stroke))).toContain("single");
    expect(pen.picture.pins).toBe(0);
  });
  it("rests: nothing is drawn while nothing changes, and a small pan moves the same picture", () => {
    const { pictures } = pen;
    pass(1000);
    expect(pen.pictures).toBe(pictures);
    engine.pan(50, 0);
    pass(16);
    expect(pen.pictures).toBe(pictures);
  });
  it("shows a dot's pin while you point at it", () => {
    engine.point({ hovered: "c" });
    pass(16);
    expect(pen.picture.pins).toBe(1);
  });
  it("behind Home it has no labels", () => {
    expect(pen.picture.labels.length).toBeGreaterThan(0);
    engine.behind(true);
    pass(16);
    expect(pen.picture.labels).toEqual([]);
  });
});

describe("focus mode and matches", () => {
  const alphas = () =>
    pen.picture.shapes.filter((s) => s.kind === "paper" || s.kind === "inbox").map((s) => s.alpha);
  it("dims all but the open dot and its neighbors, and back", () => {
    engine.select("a");
    pass(1000);
    expect(["a", "b", "c", "l"].map((id) => engine.isBright(id))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(Math.min(...alphas())).toBeLessThan(0.5);
    engine.select(null);
    pass(1000);
    expect(Math.min(...alphas())).toBe(1);
  });
  it("an open paper goes before a filter's matches", () => {
    engine.light(new Set(["c"]));
    expect(engine.isBright("a")).toBe(false);
    engine.select("a");
    expect(engine.isBright("b")).toBe(true);
    expect(engine.isBright("c")).toBe(false);
  });
});

describe("what is under the pointer", () => {
  it("a dot, before the line that ends there; the line in between; or the ground", () => {
    const [a, b] = [at("a"), at("b")];
    expect(engine.hit(a)).toMatchObject({ kind: "dot", dot: { id: "a" } });
    expect(engine.hit({ x: (a.x + b.x) / 2, y: a.y })).toMatchObject({
      kind: "line",
      line: { id: "ab" },
    });
    expect(engine.hit({ x: 5, y: 5 })).toBeNull();
  });
  it("a line you're drawing can end on a finding, never on a note or a line", () => {
    const [a, b] = [at("a"), at("b")];
    expect(engine.hit(engine.spot("f")!, true)).toMatchObject({
      kind: "small",
      small: { id: "f" },
    });
    expect(engine.hit(engine.spot("n")!)).toMatchObject({ small: { id: "n" } });
    expect(engine.hit(engine.spot("n")!, true)).not.toMatchObject({ small: { id: "n" } });
    expect(engine.hit({ x: (a.x + b.x) / 2, y: a.y }, true)).toBeNull();
  });
});

describe("the keyboard", () => {
  it("goes from dot to dot, and with a paper open stays among what is bright", () => {
    engine.point({ focused: "a" });
    expect(engine.next("right")).toBe("b");
    expect(engine.next("down")).toBe("c");
    engine.select("a");
    expect(engine.next("down")).toBeNull();
    // Its finding and its note are stops now.
    expect(["f", "n"]).toContain(engine.next("left"));
  });
});

describe("the camera", () => {
  it("eases to a dot, or cuts there", () => {
    engine.center("a");
    pass(32);
    expect(at("a").x).toBeLessThan(499);
    pass(1000);
    expect(at("a")).toEqual({ x: 500, y: 300 });
    engine.center("b", true);
    expect(at("b")).toEqual({ x: 500, y: 300 });
  });
  it("the sidebar moves the ground's edge, not the dots, also while it eases (D134)", () => {
    const before = at("a").x;
    engine.shift(184);
    expect(at("a").x).toBe(before + 184);
    engine.center("b");
    pass(32);
    engine.shift(-184);
    pass(1000);
    expect(at("b").x).toBe(500 - 184);
  });
  it("panes and the window change what you see, never the scale or where a dot is (D134)", () => {
    const [cam, before] = [engine.cam, at("a")];
    engine.see({ left: 320, top: 0, right: 600, bottom: 600 });
    engine.resize(1400, 900);
    pass(100);
    expect(engine.cam).toBe(cam);
    expect(at("a")).toEqual(before);
  });
});

describe("what changes", () => {
  it("a new paper arrives and a processed one fills, once", () => {
    const next = vault();
    next.papers[2].row.status = "Processed";
    const [fourth] = vault().papers;
    fourth.row.id = "d";
    fourth.place = { x: 50, y: 50, pinned: false };
    next.papers.push(fourth as never);
    expect(engine.setGraph(build(next), categories)).toEqual({ arrived: ["d"], processed: ["c"] });
    expect(engine.setGraph(build(next), categories)).toEqual({ arrived: [], processed: [] });
  });
  it.each([false, true])(
    "a new dot and a new finding fade in from nothing (reduced motion: %s)",
    (reduced) => {
      still.on = reduced;
      const next = vault();
      const [fourth] = vault().papers;
      fourth.row.id = "d";
      fourth.place = { x: 50, y: 50, pinned: false };
      next.papers.push(fourth as never);
      next.findings.push(finding("g", "b"));
      engine.setGraph(build(next), categories);
      const newest = (kind: string) => pen.picture.shapes.filter((s) => s.kind === kind).at(-1)!;
      pass(16);
      const [dot, small] = [newest("paper"), newest("finding")];
      expect(dot.alpha).toBeLessThan(0.3);
      expect(small.alpha).toBeLessThan(0.3);
      pass(1000);
      expect(newest("paper").alpha).toBe(1);
      expect(newest("finding").alpha).toBe(1);
      // It grows too, unless the system asks for less motion (D124).
      expect(newest("paper").r > dot.r).toBe(!reduced);
    },
  );
  const moved = () => {
    const next = vault();
    next.papers[0].place = { x: -300, y: 0, pinned: false };
    return build(next);
  };
  it("Tidy up glides the dots to their places", () => {
    engine.setGraph(moved(), categories, { glide: true });
    pass(100);
    const x = engine.graph.dots.get("a")!.x;
    expect(x).toBeLessThan(0);
    expect(x).toBeGreaterThan(-300);
    pass(2000);
    expect(engine.graph.dots.get("a")!.x).toBe(-300);
  });
  it("after Tidy up the labels are chosen for where the dots came to rest", () => {
    const next = vault();
    const c = next.papers[2].place!;
    // a comes to rest right beside c, whose title then has no room.
    next.papers[0].place = { x: c.x - 25, y: c.y, pinned: false };
    engine.setGraph(build(next), categories, { glide: true });
    pass(3000);
    const { labels } = pen.picture;
    engine.zoom(1);
    pass(1000);
    expect(labels).toEqual(pen.picture.labels);
  });
  it("Frame all during Tidy up frames where the dots come to rest", () => {
    engine.setGraph(moved(), categories, { glide: true });
    pass(100);
    engine.frameAll();
    pass(3000);
    const framed = engine.cam;
    engine.frameAll(true);
    expect(framed).toEqual(engine.cam);
  });
  it("with reduced motion they are simply there", () => {
    still.on = true;
    engine.setGraph(moved(), categories, { glide: true });
    expect(engine.graph.dots.get("a")!.x).toBe(-300);
  });
  it("a dragged dot keeps its retracted ring", () => {
    const next = vault();
    next.papers[0].row.labels.retraction = "retracted";
    engine.setGraph(build(next), categories);
    engine.hold({ dragged: "a" });
    pass(16);
    expect(pen.picture.rings).toEqual(["retracted"]);
  });
  it("a dot you take while it glides stays in your hand", () => {
    const moved = vault();
    moved.papers[1].place = { x: 300, y: 0, pinned: false };
    engine.setGraph(build(moved), categories, { glide: true });
    pass(100);
    engine.hold({ dragged: "b" });
    engine.put("b", { x: 50, y: 50 });
    pass(1000);
    expect(engine.graph.dots.get("b")).toMatchObject({ x: 50, y: 50 });
  });
  it("draws a dragged dot where you hold it", () => {
    engine.hold({ dragged: "a" });
    engine.put("a", { x: 60, y: 60 });
    pass(16);
    expect(engine.graph.dots.get("a")).toMatchObject({ x: 60, y: 60 });
  });
});
