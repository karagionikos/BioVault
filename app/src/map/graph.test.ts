// The vault as dots, nodes and lines (D32, D33, D96, D195, D210).

import { describe, expect, it } from "vitest";
import type { VaultMap } from "../bindings.gen";
import { buildGraph, dotFor, endOf, layoutTask, nearby, typesBetween } from "./graph";
import { categories, F, finding, mapLink, P, places, vault } from "./vault.fake";

const build = (data: VaultMap, leads = true) =>
  buildGraph(data, (row) => row.status, leads, places(data));

describe("the dots", () => {
  it("are the papers and leads that have a place", () => {
    const data = vault();
    data.papers[0].place = null;
    expect([...build(data).dots.keys()]).toEqual(["b", "c", "l"]);
  });
  it("say what they are: Inbox, retracted, resolved, pinned", () => {
    const data = vault();
    data.papers[1].row.labels.retraction = "retracted";
    const { dots } = build(data);
    expect(dots.get("c")).toMatchObject({ inbox: true, pinned: true, radius: 6 });
    expect(dots.get("b")).toMatchObject({ inbox: false, retracted: true });
    expect(dots.get("l")).toMatchObject({ kind: "lead", resolved: true });
  });
  it("follow what the lists show of a paper whose moment still waits (D184)", () => {
    const data = vault();
    const graph = buildGraph(data, () => "Inbox", true, places(data));
    expect(graph.dots.get("a")!.inbox).toBe(true);
  });
});

describe("the Leads layer", () => {
  it("off, takes the leads and their links with it", () => {
    const { dots, lines, near } = build(vault(), false);
    expect(dots.has("l")).toBe(false);
    expect(lines.map((l) => l.id)).toEqual(["ab"]);
    expect([...near.get("b")!]).toEqual(["a"]);
  });
});

describe("the lines", () => {
  it("run from a finding when the link is the finding's, and count for its paper", () => {
    const data = vault();
    data.links = [mapLink("fb", F("f"), P("b"))];
    const { lines, near } = build(data);
    expect(lines[0]).toMatchObject({ from: "f", fromDot: "a", to: "b", toDot: "b" });
    expect([...near.get("a")!]).toEqual(["b"]);
  });
  it("sit side by side between one pair, whichever way each points", () => {
    const data = vault();
    data.links = [mapLink("1", P("a"), P("b")), mapLink("2", P("b"), P("a"), "Contradicts")];
    const [one, two] = build(data).lines;
    // Each is sideways of its own direction, so equal numbers are opposite sides.
    expect(one.aside).toBe(two.aside);
    expect(one.aside).not.toBe(0);
  });
});

describe("findings and notes", () => {
  it("one finding's notes sit around the paper; with several, around their own finding", () => {
    const data = vault();
    expect(build(data).smalls.get("n")!.parent).toBe("a");
    data.findings.push(finding("g", "a"));
    expect(build(data).smalls.get("n")!.parent).toBe("f");
  });
  it("a subnote hangs off its note", () => {
    const data = vault();
    data.findings[0].notes.push({ id: "s", text: "Which dose?", parent: "n" });
    expect(build(data).smalls.get("s")!.parent).toBe("n");
  });
  it("sit away from the paper's links, and a linked finding faces its link", () => {
    const data = vault();
    // a's link goes right, so its finding goes left.
    expect(Math.cos(build(data).smalls.get("f")!.angle)).toBeCloseTo(-1);
    data.links = [mapLink("fb", F("f"), P("b"))];
    expect(build(data).smalls.get("f")!.angle).toBeCloseTo(0);
  });
});

describe("focus mode", () => {
  it("keeps the paper and what it's linked to", () => {
    const graph = build(vault());
    expect([...nearby(graph, "b")].sort()).toEqual(["a", "b", "l"]);
    expect([...nearby(graph, "c")]).toEqual(["c"]);
    expect(dotFor(graph, "n")!.id).toBe("a");
  });
});

describe("for the layout and the linking popovers", () => {
  it("gathers papers by their first category's top level, and links by papers", () => {
    const data = vault();
    data.links = [mapLink("fb", F("f"), P("b"))];
    const task = layoutTask(data, categories, places(data), (row) => row.status);
    expect(task.nodes.map((n) => n.group)).toEqual(["sleep", "sleep", null, null]);
    expect(task.links).toEqual([{ from: "a", to: "b" }]);
    expect(task.nodes.find((n) => n.id === "c")).toMatchObject({ pinned: true, unplaced: false });
  });
  it("knows the types two ends share, whichever way they point, and not one end's other links", () => {
    const data = vault();
    data.links.push(mapLink("ba", P("b"), P("a"), "Extends"), mapLink("bc", P("b"), P("c")));
    expect(typesBetween(data, "a", "b")).toEqual(["Supports", "Extends"]);
    expect(typesBetween(data, "a", "b", "ab")).toEqual(["Extends"]);
  });
  it("names an end as the core does", () => {
    const data = vault();
    expect(endOf(data, "f")).toMatchObject({ kind: "Finding", paper: "a", number: 1 });
    expect(endOf(data, "l")).toMatchObject({ kind: "Lead", lead: "Resolved", paper: null });
    expect(endOf(data, "gone")).toBeNull();
  });
});
