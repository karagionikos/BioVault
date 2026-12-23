// What Related and vault search say (step 1.6: D201, D211, D223).

import { describe, expect, it } from "vitest";
import type { End, Link, LinkType } from "../bindings.gen";
import { answered, linkTo, placeOf, readingLine, settle, whyWords } from "./related";

const end = (kind: End["kind"], id: string, paper: string | null): End => ({
  kind,
  id,
  paper,
  text: "",
  number: null,
  authors: [],
  year: null,
  status: null,
  retraction: "none",
  lead: null,
  resolved_by: null,
});
const link = (id: string, kind: LinkType, from: End, to: End): Link => ({
  id,
  kind,
  from,
  to,
  note: "",
  note_version: "v1",
  created_at: 0,
});

describe("why something is suggested", () => {
  it("reads as one line, the strongest reason first", () => {
    expect(
      whyWords([
        { reason: "SimilarMeaning", name: null },
        { reason: "CitesThis", name: null },
        { reason: "SameCategory", name: "Melatonin" },
      ]),
    ).toEqual({
      first: "Similar meaning",
      rest: " · cites this paper · same category: Melatonin",
    });
    expect(whyWords([{ reason: "CitedByThis", name: null }])).toEqual({
      first: "This paper cites it",
      rest: "",
    });
  });

  it("names a shared author by surname, however the source wrote it", () => {
    const by = (name: string) => whyWords([{ reason: "SharedAuthor", name }]).first;
    expect(by("Michael H Bloch")).toBe("Shared author: Bloch");
    expect(by("Eduardo Ferracioli-Oda")).toBe("Shared author: Ferracioli-Oda");
  });
});

describe("a suggestion's own link", () => {
  const paper = end("Paper", "p1", "p1");
  const mine = end("Finding", "f1", "p1");
  const other = end("Paper", "p2", "p2");
  const theirs = end("Finding", "f9", "p2");
  it("joins this paper, or a finding of it, to that very item, either way round", () => {
    const links = [link("k1", "Supports", mine, other), link("k2", "Related", theirs, paper)];
    expect(linkTo(other, "p1", links)?.id).toBe("k1");
    expect(linkTo(theirs, "p1", links)?.id).toBe("k2");
  });
  it("isn't a link to another finding of the same paper", () => {
    expect(linkTo(other, "p1", [link("k", "Supports", paper, theirs)])).toBeUndefined();
  });
});

it("says what you did with the suggestions", () => {
  expect(answered(2, 3)).toBe(
    "You linked 2 and set 3 aside. Papers you save later may bring more.",
  );
  expect(answered(0, 1)).toBe("You set 1 aside. Papers you save later may bring more.");
  expect(answered(5, 0)).toBe("You linked 5. Papers you save later may bring more.");
});

it("says where a result matched", () => {
  expect(placeOf({ matched: "Takeaway", number: 2 })).toBe("Finding 2 · Takeaway");
  expect(placeOf({ matched: "Title", number: null })).toBe("Title");
  expect(placeOf({ matched: "Meaning", number: null })).toBe("Similar meaning");
  expect(placeOf({ matched: "Authors", number: null })).toBe("Authors");
});

it("says how far the vault has been read, and nothing once it's done", () => {
  const at = (read: number, total = 66, model = true) => ({ model, read, total });
  expect(readingLine(at(40), "search")).toBe(
    "Still reading your vault for meaning: 40 of 66 papers",
  );
  expect(readingLine(at(40), "related")).toBe(
    "Still reading your vault for meaning: 40 of 66 papers. More may show here once it's done.",
  );
  expect(readingLine(at(0, 1), "search")).toContain("0 of 1 paper");
  expect(readingLine(at(66), "search")).toBeNull();
  expect(readingLine(null, "search")).toBeNull();
  expect(readingLine(at(0, 66, false), "search")).toBe(
    "Search by meaning is off: its model isn't installed.",
  );
});

it("a list asked again keeps its order: what's gone leaves, what's new joins the end", () => {
  const key = (s: string) => s[0];
  expect(settle(["a1", "b1", "c1"], ["d2", "c2", "a2"], key)).toEqual(["a2", "c2", "d2"]);
  expect(settle(["a1"], ["b2", "a2", "c2"], key, 2)).toEqual(["a2", "b2"]);
});
