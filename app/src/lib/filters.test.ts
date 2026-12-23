// The Vault's filters, one set for its list and for the map (D195).

import { describe, expect, it } from "vitest";
import { categories, row } from "../map/vault.fake";
import { applied, isFiltered, noFilters, passing, type Filters } from "./filters";

const rows = [
  row("a", { year: 2013, categories: ["melatonin"] }),
  row("b", { year: null, status: "Inbox", categories: [] }),
  row("c", { year: 2020, categories: ["caffeine"] }),
];
const pass = (f: Partial<Filters>) =>
  rows.filter(passing({ ...noFilters, ...f }, categories, (r) => r.status)).map((r) => r.id);

describe("which papers pass", () => {
  it("all of them with nothing chosen", () => {
    expect(isFiltered(noFilters)).toBe(false);
    expect(pass({})).toEqual(["a", "b", "c"]);
  });
  it("by status, category with what is under it, and year", () => {
    expect(pass({ status: "inbox" })).toEqual(["b"]);
    expect(pass({ category: "sleep" })).toEqual(["a"]);
    expect(pass({ category: "sleep", sub: false })).toEqual([]);
    expect(pass({ from: "2015" })).toEqual(["c"]);
    expect(pass({ to: "2015" })).toEqual(["a"]);
  });
  it("years the wrong way round hide nothing, and still count as filtering", () => {
    const wrong = { from: "2020", to: "2010" };
    expect(pass(wrong)).toEqual(["a", "b", "c"]);
    expect(isFiltered({ ...noFilters, ...wrong })).toBe(true);
    expect(applied({ ...noFilters, ...wrong }, categories)).toEqual([]);
  });
});

describe("what is applied", () => {
  const f: Filters = {
    ...noFilters,
    status: "processed",
    peer: true,
    from: "2010",
    category: "sleep",
  };
  it("reads as chips, each with the set without it", () => {
    const on = applied(f, categories);
    expect(on.map((x) => x.label)).toEqual([
      "Processed",
      "Peer-reviewed only",
      "From 2010",
      "Sleep",
    ]);
    expect(on[1].without).toEqual({ ...f, peer: false });
  });
});
