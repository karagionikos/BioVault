// Step 1.4's words and sorting (D173–D186): the tree, the name rules, a restored name, a paper's
// needs, the suggestions' words.

import { describe, expect, it } from "vitest";
import type { CategoryNode, Suggestion } from "../bindings.gen";
import {
  buildTree,
  checklistWords,
  flatten,
  freeName,
  matches,
  nameProblem,
  needs,
  pathOf,
  pathText,
  subTree,
  suggestionPlace,
  suggestionWhy,
} from "./processing";

const n = (id: string, name: string, parent: string | null = null, count = 1): CategoryNode => ({
  id,
  name,
  parent,
  count,
});
const nodes = [
  n("s", "Sleep"),
  n("i", "insomnia", "s"),
  n("c", "Circadian rhythm", "s"),
  n("m", "Melatonin", "c"),
  n("e", "Exercise"),
];

describe("the category tree (D173)", () => {
  it("is alphabetical at every level, in any case", () => {
    expect(flatten(buildTree(nodes)).map((t) => t.name)).toEqual([
      "Exercise",
      "Sleep",
      "Circadian rhythm",
      "Melatonin",
      "insomnia",
    ]);
  });
  it("shows only the open levels when asked", () => {
    expect(flatten(buildTree(nodes), new Set(["s"])).map((t) => t.id)).toEqual([
      "e",
      "s",
      "c",
      "i",
    ]);
  });
  it("knows a category's path and everything under it", () => {
    expect(pathOf("m", nodes)).toEqual(["Sleep", "Circadian rhythm", "Melatonin"]);
    expect([...subTree("s", nodes)].sort()).toEqual(["c", "i", "m", "s"]);
  });
  it("elides the middle of a long path, past two lines of the tooltip", () => {
    const path = [
      "Neuroscience",
      "Neuroplasticity",
      "Synaptic plasticity",
      "NMDA receptors",
      "GluN2B subunit",
      "Ifenprodil and other GluN2B-selective antagonists",
    ];
    expect(pathText(path)).toBe(
      "Neuroscience › Neuroplasticity › … › GluN2B subunit › Ifenprodil and other GluN2B-selective antagonists",
    );
    expect(pathText(["Sleep", "Melatonin"])).toBe("Sleep › Melatonin");
  });
});

describe("names (D174, D181)", () => {
  it("are 1 to 60 characters, trimmed, unique among siblings in any case", () => {
    expect(nameProblem("   ", null, nodes)).toBe("A category needs a name.");
    expect(nameProblem("x".repeat(61), null, nodes)).toBe("Use 60 characters or fewer.");
    expect(nameProblem(" INSOMNIA ", "s", nodes)).toBe(
      "There's already a category called insomnia here.",
    );
    expect(nameProblem("Insomnia", null, nodes)).toBeNull();
    expect(nameProblem("Insomnia", "s", nodes, "i")).toBeNull();
  });
  it('a restored category whose name is taken comes back as "Sleep (2)", within 60', () => {
    expect(freeName("Sleep", ["sleep"])).toBe("Sleep (2)");
    expect(freeName("Sleep", ["Sleep", "Sleep (2)"])).toBe("Sleep (3)");
    expect(freeName("Rest", ["Sleep"])).toBe("Rest");
    const long = "y".repeat(60);
    expect(freeName(long, [long])).toHaveLength(60);
    expect(freeName(long, [long]).endsWith(" (2)")).toBe(true);
  });
});

describe("what a paper needs (D149, D184)", () => {
  it("says it in the Inbox row's words", () => {
    expect(needs(true, false)).toBe("needs a category");
    expect(needs(false, true)).toBe("needs a takeaway");
    expect(needs(false, false)).toBe("needs a takeaway and a category");
    expect(checklistWords(true, false)).toBe("Takeaway written. Category still needed.");
    expect(checklistWords(true, true)).toBe("Processed.");
  });
});

describe("suggestions (D175)", () => {
  const learned: Suggestion = {
    source: "Mesh",
    key: "Melatonin",
    label: "Melatonin",
    category: "m",
    parent: null,
    uses: 4,
  };
  const topic: Suggestion = {
    source: "OpenalexTopic",
    key: "T1",
    label: "Sleep and related disorders",
    category: null,
    parent: null,
    uses: 0,
  };
  it("name where they go, and why", () => {
    expect(suggestionPlace(learned, nodes)).toBe("Sleep › Circadian rhythm");
    expect(suggestionWhy(learned)).toBe("Used 4× for the MeSH heading Melatonin");
    expect(suggestionPlace(topic, nodes)).toBe("New, at the top level");
    expect(suggestionPlace({ ...topic, parent: "s" }, nodes)).toBe("New, under Sleep");
    expect(suggestionWhy(topic)).toBe("OpenAlex topic");
  });
  it("match the words typed from their start, in any case", () => {
    expect(matches("circ", "Circadian rhythm")).toBe(true);
    expect(matches("rhy circ", "Circadian rhythm")).toBe(true);
    expect(matches("adian", "Circadian rhythm")).toBe(false);
  });
});
