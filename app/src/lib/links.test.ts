// What links, leads and attachments say (D199–D209).

import { describe, expect, it } from "vitest";
import type { End, Lead, Link, LinkType } from "../bindings.gen";
import {
  address,
  compactMeta,
  endMeta,
  endName,
  fileSize,
  groupLinks,
  isLink,
  leadLine,
  sentence,
  shortRef,
} from "./links";

const end = (over: Partial<End>): End => ({
  kind: "Paper",
  id: "p1",
  text: "Meta-analysis: melatonin for the treatment of primary sleep disorders.",
  paper: "p1",
  number: null,
  authors: ["Eduardo Ferracioli-Oda", "Ahmad Qawasmi", "Michael H Bloch"],
  year: 2013,
  status: "Processed",
  retraction: "none",
  lead: null,
  resolved_by: null,
  ...over,
});
const p1 = end({});
const f3 = end({ kind: "Finding", id: "f3", number: 3, text: "Dose matters less than timing." });
const p2 = end({
  id: "p2",
  paper: "p2",
  authors: ["Fiona Auld", "Emma L Maschauer"],
  year: 2017,
});
const lead = end({
  kind: "Lead",
  id: "l1",
  paper: null,
  authors: [],
  year: null,
  status: null,
  text: "Low doses work as well as high ones.",
  lead: "Open",
});
let at = 0;
const link = (kind: LinkType, from: End, to: End, id = `${kind}-${++at}`): Link => ({
  id,
  kind,
  from,
  to,
  note: "",
  note_version: "v1",
  created_at: ++at,
});

describe("naming an end", () => {
  it("is the first author and the year, or the title's first words", () => {
    expect(shortRef(p1)).toBe("Ferracioli-Oda 2013");
    expect(shortRef(end({ authors: ["Franco Crescenzo"], year: null }))).toBe("Crescenzo");
    expect(shortRef(end({ authors: [], text: "Melatonin in sleep disorders." }))).toBe(
      "“Melatonin in sleep disorders.” 2013",
    );
  });
  it("is compact in rows", () => {
    expect(compactMeta(p2)).toBe("Auld F et al. · 2017");
    expect(endMeta(f3)).toBe("Finding 3 of Ferracioli-Oda 2013");
    expect(endMeta(lead)).toBe("Lead · open");
    const by = link("Supports", f3, { ...lead, lead: "Resolved", resolved_by: "x" }, "x");
    expect(endMeta(by.to, by)).toBe("Lead · resolved by this link");
    expect(endMeta({ ...by.to, resolved_by: "other" }, by)).toBe("Lead · resolved");
  });
});

describe("the picker's sentence (D199)", () => {
  const read = (s: ReturnType<typeof sentence>) => s.before + s.verb + s.after;
  it("reads from where you started", () => {
    expect(sentence("Supports", endName(p1, true), endName(p2, false))).toEqual({
      before: "Ferracioli-Oda 2013 ",
      verb: "supports",
      after: " Auld 2017.",
    });
    expect(read(sentence("Contradicts", endName(f3, true), endName(p2, false)))).toBe(
      "Your finding 3 and Auld 2017 contradict each other.",
    );
    expect(read(sentence(null, endName(p1, true), endName(lead, false)))).toBe(
      "Choose how Ferracioli-Oda 2013 and the lead are linked.",
    );
    expect(read(sentence("Supports", endName(f3, false), endName(lead, true)))).toBe(
      "Finding 3 of Ferracioli-Oda 2013 supports this lead.",
    );
  });
});

describe("a paper's links by type (D200)", () => {
  const node = { kind: "Paper", id: "p1" } as const;
  it("splits the one-way types by direction and leaves empty groups out", () => {
    const groups = groupLinks(
      [link("Related", p1, p2), link("Supports", p2, p1), link("Supports", p1, p2)],
      node,
    );
    expect(groups.map((g) => g.words)).toEqual(["Supports", "Supported by", "Related"]);
    expect(groups[1].back).toBe(true);
  });
  it("puts the paper's own links before its findings', each newest first", () => {
    const [older, finding, newer] = [
      link("Related", p1, p2, "older"),
      link("Related", f3, p2, "finding"),
      link("Related", p2, p1, "newer"),
    ];
    expect(groupLinks([older, finding, newer], node)[0].links.map((l) => l.id)).toEqual([
      "newer",
      "older",
      "finding",
    ]);
  });
});

describe("a lead's line (D206, D208)", () => {
  const base: Lead = {
    id: "l1",
    text: lead.text,
    text_version: "v1",
    state: "Open",
    noted_at: Date.UTC(2026, 11, 3),
    resolved_at: null,
    resolved_by: null,
    attachments: 1,
    deleted: false,
  };
  const done = (l: Link | null): Lead => ({
    ...base,
    state: "Resolved",
    resolved_at: Date.UTC(2026, 11, 4),
    resolved_by: l,
  });
  it("says when it was noted, and in a row its attachments", () => {
    expect(leadLine(base)).toBe("Lead · open · noted 3 Dec 2026");
    expect(leadLine(base, true)).toBe("Lead · open · noted 3 Dec 2026 · 1 attachment");
  });
  it("says how it was resolved and by what, by the link's type and direction", () => {
    expect(leadLine(done(link("Supports", f3, lead)), true)).toBe(
      "Lead · resolved 4 Dec 2026 · supported by your finding 3 of Ferracioli-Oda 2013",
    );
    expect(leadLine(done(link("Contradicts", lead, p2)))).toBe(
      "Lead · resolved 4 Dec 2026 · contradicted by Auld 2017",
    );
    expect(leadLine(done(link("Extends", lead, p2)))).toBe(
      "Lead · resolved 4 Dec 2026 · extends Auld 2017",
    );
    expect(leadLine(done(null))).toBe("Lead · resolved 4 Dec 2026");
  });
});

describe("attachments (D202)", () => {
  it("takes only web addresses", () => {
    expect(isLink("https://www.reddit.com/r/sleep/comments/1b8q2x/")).toBe(true);
    expect(isLink("reddit.com/r/sleep")).toBe(false);
    expect(isLink("ftp://example.org/x")).toBe(false);
    expect(isLink("https://a b.org")).toBe(false);
  });
  it("shows a link as its site and the rest", () => {
    expect(address("https://www.reddit.com/r/sleep/?a=1#b")).toEqual({
      site: "reddit.com",
      rest: "/r/sleep/?a=1#b",
    });
    expect(address("https://osf.io/")).toEqual({ site: "osf.io", rest: "" });
  });
  it("shows sizes as you'd say them", () => {
    expect(fileSize(412 * 1024)).toBe("412 KB");
    expect(fileSize(1.44 * 1024 * 1024)).toBe("1.4 MB");
    expect(fileSize(31 * 1024 * 1024)).toBe("31 MB");
  });
});
