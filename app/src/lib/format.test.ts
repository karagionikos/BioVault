import { describe, expect, it } from "vitest";
import type { SourceRecord } from "../bindings.gen";
import {
  an,
  count,
  list,
  metadataLine,
  needsYou,
  openIn,
  panelAuthors,
  readReady,
  rowAuthors,
  rowNames,
  sentenceCase,
  shortDay,
  shortName,
  trialLink,
  typedName,
  validEmail,
} from "./format";
import { applyFilters, noFilters, sourceCounts, yearError } from "./results";

describe("names and authors", () => {
  it("shows every name as Surname Initials, typed or from a source (D149)", () => {
    expect(shortName("Eduardo Ferracioli-Oda")).toBe("Ferracioli-Oda E");
    expect(shortName("E Ferracioli-Oda")).toBe("Ferracioli-Oda E");
    expect(shortName("Michael H. Bloch")).toBe("Bloch MH");
    expect(shortName("J.A. van der Berg")).toBe("van der Berg JA");
    expect(shortName("Franco De Crescenzo")).toBe("De Crescenzo F");
    expect(shortName("Eus J.W. Van Someren")).toBe("Van Someren EJW");
    expect(shortName("Di Wang")).toBe("Wang D");
    expect(shortName("Jean-Pierre Dupont")).toBe("Dupont JP");
    expect(shortName("European Sleep Research Society")).toBe("European Sleep Research Society");
    expect(shortName("Cochrane")).toBe("Cochrane");
    expect(shortName("ΑΒ Παπαδόπουλος")).toBe("Παπαδόπουλος ΑΒ");
  });

  it("the manual form gets a name back as it was typed, whole", () => {
    expect(typedName("E Ferracioli-Oda")).toBe("Ferracioli-Oda E");
    expect(typedName("J.A. van der Berg")).toBe("van der Berg J.A.");
    expect(typedName("ΑΒ Παπαδόπουλος")).toBe("Παπαδόπουλος ΑΒ");
    expect(typedName("Maria Papadopoulou")).toBe("Maria Papadopoulou");
    expect(typedName("Cochrane")).toBe("Cochrane");
  });

  it("rows keep the first three, then et al. (D139)", () => {
    expect(rowAuthors(["A One", "B Two", "C Three", "D Four"])).toBe(
      "One A, Two B, Three C, et al.",
    );
    expect(rowAuthors(["A One"])).toBe("One A");
  });

  it("the paper view folds six or more to the first three, … the last, and the count (D150)", () => {
    const five = ["A One", "B Two", "C Three", "D Four", "E Five"];
    expect(panelAuthors(five, false)).toEqual({ shown: five.map(shortName), folded: false });
    const six = [...five, "F Six"];
    expect(panelAuthors(six, false)).toEqual({
      shown: ["One A", "Two B", "Three C", "…", "Six F"],
      folded: true,
    });
    expect(panelAuthors(six, true).shown).toHaveLength(6);
  });

  it("a missing journal or year leaves no stray separator (D157)", () => {
    expect(metadataLine(["A One"], null, 2013)).toBe("One A · 2013");
    expect(metadataLine([], "PLoS One", null)).toBe("PLoS One");
    expect(metadataLine([], null, null)).toBe("");
  });
});

describe("words", () => {
  it("counts in English grouping (D160)", () => {
    expect(count(1284)).toBe("1,284");
    expect(count(7)).toBe("7");
  });

  it("lists, labels and sentence case", () => {
    expect(list(["Europe PMC", "OpenAlex", "Unpaywall"])).toBe(
      "Europe PMC, OpenAlex and Unpaywall",
    );
    expect(list(["PubMed"])).toBe("PubMed");
    expect(sentenceCase("STUDY OBJECTIVES")).toBe("Study objectives");
    expect(sentenceCase("Methods and Analysis")).toBe("Methods and Analysis");
  });

  it("a failure you can fix names its fix (D159)", () => {
    expect(needsYou({ source: "OpenAlex", kind: "Rejected", message: "" })).toBe(
      "OpenAlex didn't accept your key",
    );
    expect(needsYou({ source: "Unpaywall", kind: "Rejected", message: "" })).toBe(
      "Unpaywall didn't accept your email",
    );
    expect(needsYou({ source: "EuropePmc", kind: "TimedOut", message: "" })).toBeNull();
  });

  it("an email by the core's rule", () => {
    for (const good of ["me@example.org", "first.last@uni-x.ac.uk", "n+tag@mail.example.com"]) {
      expect(validEmail(good)).toBe(true);
    }
    // D178: a domain that ends in letters, no "..", no stray dots or dashes.
    for (const bad of [
      "",
      "me",
      "me@x",
      "@x.org",
      "me@x@y.org",
      "me @x.org",
      "me@.org",
      "a@b.c",
      "me@example.123",
      "me@example..org",
      "me.@example.org",
      "me@-example.org",
    ]) {
      expect(validEmail(bad)).toBe(false);
    }
  });
});

describe("links", () => {
  it("each trial number opens its own registry, else WHO ICTRP (D164)", () => {
    expect(trialLink("NCT01234567")).toEqual({
      url: "https://clinicaltrials.gov/study/NCT01234567",
      tooltip: "Open on ClinicalTrials.gov",
    });
    expect(trialLink("ISRCTN12861060").url).toBe("https://www.isrctn.com/ISRCTN12861060");
    expect(trialLink("2004-000123-45").tooltip).toBe("Search the EU Clinical Trials Register");
    expect(trialLink("DRKS00012345").url).toBe("https://drks.de/search/en/trial/DRKS00012345");
    expect(trialLink("ChiCTR-TRC-12002405")).toEqual({
      url: "https://trialsearch.who.int/Trial2.aspx?TrialID=ChiCTR-TRC-12002405",
      tooltip: "Open on the WHO trial registry platform",
    });
  });

  it("Open in lists only the sites that have the paper (D150)", () => {
    const paper = {
      sources: ["PubMed", "OpenAlex"],
      doi: "10.1/x",
      pmid: "1",
      openalex_id: "W1",
    } as unknown as SourceRecord;
    expect(openIn(paper).map((s) => s.label)).toEqual([
      "PubMed",
      "OpenAlex",
      "The publisher's page",
    ]);
  });

  it("Read waits for Unpaywall's answer, or the lookup's end (D153)", () => {
    const lookup = { pending: [], asked: [], failed: [], done: false, refresh: false };
    expect(readReady(null)).toBe(true);
    expect(readReady({ ...lookup, pending: ["Unpaywall"], asked: ["Unpaywall"] })).toBe(false);
    expect(readReady({ ...lookup, asked: ["Unpaywall", "PubMed"], pending: ["PubMed"] })).toBe(
      true,
    );
    const failed = { source: "Unpaywall" as const, kind: "Offline" as const, message: "" };
    expect(readReady({ ...lookup, asked: ["Unpaywall"], failed: [failed] })).toBe(false);
    expect(readReady({ ...lookup, asked: ["Unpaywall"], failed: [failed], done: true })).toBe(true);
    expect(readReady({ ...lookup, asked: ["PubMed"], pending: ["PubMed"] })).toBe(false);
  });
});

describe("results", () => {
  const result = (sources: string[], year: number, retraction = "none", likely: string[] = []) =>
    ({
      sources,
      year,
      labels: {
        study_type: "rct",
        species: "human",
        peer_review: "peer_reviewed",
        retraction,
      },
      likely: likely.length ? [{ sources: likely }] : [],
    }) as unknown as SourceRecord;

  it("the year filter's two messages (D159)", () => {
    const now = new Date("2026-12-10");
    expect(yearError("1799", "", now)).toBe("Use a year from 1800 to 2027.");
    expect(yearError("20", "", now)).toBe("Use a year from 1800 to 2027.");
    expect(yearError("2020", "2010", now)).toBe("From must come before To.");
    expect(yearError("2010", "2020", now)).toBeNull();
  });

  it("filters apply to everything loaded, by source, year and labels (D146)", () => {
    const results = [
      result(["PubMed"], 2010),
      result(["OpenAlex"], 2020, "retracted"),
      result(["PubMed", "EuropePmc"], 2015, "none", ["OpenAlex"]),
    ];
    const shown = (f: Partial<typeof noFilters>) =>
      applyFilters(results, { ...noFilters, ...f }).map((r) => r.index);
    expect(shown({ source: "OpenAlex" })).toEqual([1, 2]); // a look-alike counts for its result
    expect(shown({ from: "2012" })).toEqual([1, 2]);
    expect(shown({ hideRetracted: true })).toEqual([0, 2]);
    expect(shown({ from: "2020", to: "2010" })).toEqual([0, 1, 2]); // an invalid range filters nothing
  });

  it("counts each source and the overlap (D160)", () => {
    const { bySource, overlap } = sourceCounts([
      result(["PubMed"], 2010),
      result(["PubMed", "OpenAlex"], 2011),
      result(["EuropePmc"], 2012, "none", ["PubMed"]),
    ]);
    expect(bySource.PubMed).toBe(3);
    expect(overlap).toBe(2);
  });
});

describe("dates", () => {
  it("drops the year of a recent search made this year (RecentSearches, D178)", () => {
    const now = Date.UTC(2026, 11, 15);
    expect(shortDay(Date.UTC(2026, 11, 3, 12), now)).toBe("3 Dec");
    expect(shortDay(Date.UTC(2025, 10, 28, 12), now)).toBe("28 Nov 2025");
    expect(shortDay(null, now)).toBe("");
  });
});

describe("a row's names (D160)", () => {
  it("three, then et al.; very long ones give way, so the year always shows", () => {
    expect(rowNames(["Elisa Ferracioli-Oda", "Ahmad Qawasmi", "Michael H Bloch"])).toBe(
      "Ferracioli-Oda E, Qawasmi A, Bloch MH",
    );
    const long = [
      "Aleksandra Wiśniewska-Kowalczyk",
      "Anne Baumeister-Sørensen",
      "Wim Kleinhans-Bogaard",
    ];
    expect(rowNames(long)).toBe("Wiśniewska-Kowalczyk A, Baumeister-Sørensen A, et al.");
    const group = "International Consortium for the Study of Sleep and Circadian Rhythms in Adults";
    expect(rowNames([group]).length).toBeLessThanOrEqual(57);
    // The tooltip has them whole.
    expect(metadataLine(long, "J Sleep Res", 2017)).toContain(
      "Kleinhans-Bogaard W · J Sleep Res · 2017",
    );
  });
});

describe("a name after its article", () => {
  it("a Sleep, an Insomnia", () => {
    expect([an("Sleep"), an("Insomnia")]).toEqual(["a Sleep", "an Insomnia"]);
  });
});
