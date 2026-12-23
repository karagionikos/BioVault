// The Find papers page's results: filters over everything loaded (D146), and the counts the
// source chips and the announcement give (D160). Pure functions, so the tests need no DOM.

import type { Source, SourceRecord, Species, StudyType } from "../bindings.gen";
import { isRetracted } from "./format";

export type Filters = {
  source: Source | "All";
  from: string;
  to: string;
  studyTypes: StudyType[];
  species: Species[];
  peerReviewedOnly: boolean;
  hideRetracted: boolean;
};

export const noFilters: Filters = {
  source: "All",
  from: "",
  to: "",
  studyTypes: [],
  species: [],
  peerReviewedOnly: false,
  hideRetracted: false,
};

/** The sources that found a result, its look-alikes' included (the chips count them too, D90). */
export function foundBy(r: SourceRecord): Set<Source> {
  return new Set([...r.sources, ...r.likely.flatMap((l) => l.sources)]);
}

/** The year filter's two messages (D159), or none. */
export function yearError(from: string, to: string, now = new Date()): string | null {
  const last = now.getFullYear() + 1;
  const bad = (y: string) => y !== "" && !(/^\d{4}$/.test(y) && +y >= 1800 && +y <= last);
  if (bad(from) || bad(to)) return `Use a year from 1800 to ${last}.`;
  if (from && to && +from > +to) return "From must come before To.";
  return null;
}

/** Whether any filter narrows the list (the source chips aside). */
export const narrowed = (f: Filters) =>
  !!(
    f.from ||
    f.to ||
    f.studyTypes.length ||
    f.species.length ||
    f.peerReviewedOnly ||
    f.hideRetracted
  );

/** The results that pass, with their place in the whole list. An invalid year range filters nothing. */
export function applyFilters(
  results: SourceRecord[],
  f: Filters,
): { record: SourceRecord; index: number }[] {
  const years = yearError(f.from, f.to) ? { from: "", to: "" } : f;
  return results
    .map((record, index) => ({ record, index }))
    .filter(({ record: r }) => {
      if (f.source !== "All" && !foundBy(r).has(f.source)) return false;
      if (years.from && (r.year ?? 0) < +years.from) return false;
      if (years.to && (r.year ?? Infinity) > +years.to) return false;
      if (f.studyTypes.length && !f.studyTypes.includes(r.labels.study_type)) return false;
      if (f.species.length && !f.species.includes(r.labels.species)) return false;
      if (f.peerReviewedOnly && r.labels.peer_review !== "peer_reviewed") return false;
      const retracted = isRetracted(r.labels.retraction);
      if (f.hideRetracted && retracted) return false;
      return true;
    });
}

/** How many results each source found, and how many more than one found (D160). */
export function sourceCounts(results: SourceRecord[]): {
  bySource: Record<Source, number>;
  overlap: number;
} {
  const bySource = { PubMed: 0, EuropePmc: 0, OpenAlex: 0, Crossref: 0, Unpaywall: 0 };
  let overlap = 0;
  for (const r of results) {
    const found = foundBy(r);
    found.forEach((s) => bySource[s]++);
    if (found.size > 1) overlap++;
  }
  return { bySource, overlap };
}
