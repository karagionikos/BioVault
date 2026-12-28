// Words and links the interface shows. One wording per thing (D137, D159): every place that
// names a label, a source, a failure or a count goes through here.

import type {
  Failure,
  PeerReview,
  Retraction,
  Source,
  SourceError,
  SourceRecord,
  Species,
  StudyType,
} from "../bindings.gen";
import type { Lookup } from "../state";

export const sourceNames: Record<Source, string> = {
  PubMed: "PubMed",
  EuropePmc: "Europe PMC",
  OpenAlex: "OpenAlex",
  Crossref: "Crossref",
  Unpaywall: "Unpaywall",
};

export const searchedSources: Source[] = ["PubMed", "EuropePmc", "OpenAlex"];

/** Every count in English grouping: "1,284" (D160). */
export const count = (n: number) => new Intl.NumberFormat("en").format(n);

/** "a Sleep", "an Insomnia": a category's name after its article. */
export const an = (name: string) => `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;

/** "1 paper", "66 papers". */
export const some = (n: number, one: string, many = `${one}s`) =>
  `${count(n)} ${n === 1 ? one : many}`;

/** "3 Dec 2026", as the Inbox row says when a paper was saved. (The bindings type a time as
 *  `number | null`, since a JSON number can't be NaN.) */
export const day = (ms: number | null) =>
  ms === null
    ? ""
    : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(
        new Date(ms),
      );

/** "3 Dec" this year, "3 Dec 2025" before it: a recent search's date (RecentSearches, D178). */
export const shortDay = (ms: number | null, now = Date.now()) =>
  ms === null
    ? ""
    : new Date(ms).getFullYear() === new Date(now).getFullYear()
      ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(ms))
      : day(ms);

/** "Good evening, Nikos", by this computer's clock (D235). */
export const greeting = (name: string, hour = new Date().getHours()) =>
  `Good ${hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 18 ? "afternoon" : "evening"}, ${name}`;

/** "PubMed", "PubMed and OpenAlex", "PubMed, Europe PMC and OpenAlex". */
export function list(words: string[]): string {
  if (words.length < 2) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

const particles = new Set([
  "van",
  "von",
  "der",
  "den",
  "de",
  "da",
  "di",
  "du",
  "le",
  "la",
  "dos",
  "del",
  "ten",
  "ter",
]);
const groupWords =
  /\b(group|consortium|collaboration|investigators|society|committee|network|team|association|working|study)\b|\band\b|\bof\b|\bfor\b|\bon\b|\bthe\b/i;

/** "E", "MH", "J.A.": one to three capitals of any alphabet, as the core reads them. */
const initials = (word: string) => /^\p{Lu}{1,3}$/u.test(word.replace(/\./g, ""));

/**
 * A name as rows and the paper view show it, "Surname Initials": the sources' "Eduardo
 * Ferracioli-Oda" and the stored "E Ferracioli-Oda" both read "Ferracioli-Oda E" (D149). A group
 * ("European Sleep Research Society") stays as it is.
 */
export function shortName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 5 || groupWords.test(name)) return words.join(" ");
  let split = words.length - 1;
  while (split > 0 && particles.has(words[split - 1])) split--;
  // "Franco De Crescenzo", but "Di Wang": a capitalised one needs a given name before it.
  // shortcut: a middle name spelled as one ("Hung Van Nguyen") reads as part of the surname; keep
  // the sources' own family name, which PubMed, Europe PMC and Crossref give, if that matters.
  while (split > 1 && particles.has(words[split - 1].toLowerCase())) split--;
  const surname = words.slice(split).join(" ");
  const given = words
    .slice(0, split)
    .flatMap((w) => w.replace(/\./g, "").split("-"))
    .map((w) => (initials(w) ? w : w.charAt(0).toUpperCase()))
    .join("");
  return given ? `${surname} ${given}` : surname;
}

/**
 * A hand-entered name as the manual form asks for it, "Surname Initials" (D149), and nothing of it
 * lost: a first name typed in full stays as it was typed.
 */
export function typedName(name: string): string {
  const words = name.trim().split(/\s+/);
  const given = words.slice(0, -1).findIndex((w) => !initials(w));
  const split = given < 0 ? words.length - 1 : given;
  return [...words.slice(split), ...words.slice(0, split)].join(" ");
}

/** Rows: the first three, then "et al." (D139). */
export function rowAuthors(names: string[]): string {
  const short = names.slice(0, 3).map(shortName);
  return names.length > 3 ? `${short.join(", ")}, et al.` : short.join(", ");
}

/** What two lines of the narrowest list hold beside a journal's start and the year. */
const NAMES = 56;

/** A row's names: very long ones give way, so the year always shows on its two lines (PaperRow). */
export function rowNames(names: string[]): string {
  const whole = rowAuthors(names);
  if (whole.length <= NAMES) return whole;
  for (const some of [2, 1]) {
    const fewer = `${names.slice(0, some).map(shortName).join(", ")}, et al.`;
    if (names.length > some && fewer.length <= NAMES) return fewer;
  }
  return `${whole.slice(0, NAMES).trimEnd()}…`;
}

/**
 * The paper view: up to 5 in full; from 6, the first three, " … ", the last, and the count, which
 * opens every name (D150). `folded` says whether the count is shown.
 */
export function panelAuthors(names: string[], open: boolean): { shown: string[]; folded: boolean } {
  const all = names.map(shortName);
  if (all.length <= 5 || open) return { shown: all, folded: false };
  return { shown: [...all.slice(0, 3), "…", all[all.length - 1]], folded: true };
}

/** Authors · journal · year, with a missing part dropped with its separator (D157). */
export function metadataLine(
  authors: string[],
  journal?: string | null,
  year?: number | null,
): string {
  return [rowAuthors(authors), journal, year?.toString()].filter(Boolean).join(" · ");
}

/** A structured abstract's label in sentence case: "STUDY OBJECTIVES" → "Study objectives". */
export function sentenceCase(label: string): string {
  if (label !== label.toUpperCase()) return label;
  const lower = label.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

// The labels' words (D137), one wording everywhere.
export const studyTypeWords: Record<StudyType, string> = {
  rct: "Randomized trial",
  meta_analysis: "Meta-analysis",
  systematic_review: "Systematic review",
  clinical_trial: "Clinical trial",
  observational: "Observational study",
  case_report: "Case report",
  review: "Review",
  preprint_other: "Preprint or other",
  other: "Other study type",
  unknown: "Study type unknown",
};

export const speciesWords: Record<Species, string> = {
  human: "Human",
  animal: "Animal",
  in_vitro: "In vitro",
  mixed: "Human and other",
  unknown: "Species unknown",
};

export const peerReviewWords: Record<PeerReview, string> = {
  peer_reviewed: "Peer-reviewed",
  preprint: "Not peer-reviewed",
  unknown: "Peer review unknown",
};

export const retractionWords: Record<Retraction, string> = {
  retracted: "Retracted",
  withdrawn_preprint: "Withdrawn preprint",
  expression_of_concern: "Expression of concern",
  correction: "Correction issued",
  none: "No retraction or correction",
  unknown: "Retraction status unknown",
};

/** The words of a retraction badge, for a row's name (D216); `null` when it has none. */
export const noticeWords = (value: Retraction) =>
  ["none", "unknown"].includes(value) ? null : retractionWords[value];

/** Retracted, or a preprint its authors withdrew: the ring around the dot (StatusMark). */
export const isRetracted = (value: Retraction | undefined) =>
  value === "retracted" || value === "withdrawn_preprint";

/** Where each kind of label comes from: one line per kind, since the core doesn't record which source set it (D144). */
export const labelOrigin = {
  study_type: "From the publication types the sources list; the strongest design wins.",
  species: "From the MeSH check tags (Humans, Animals) and cell-culture terms.",
  peer_review: "From whether the sources list it as a preprint.",
  retraction: "From the notices PubMed, Europe PMC, OpenAlex and Crossref report.",
} as const;

/** "Couldn't reach Europe PMC" (D159): one wording for every source that didn't answer. */
export const couldntReach = (source: Source) => `Couldn't reach ${sourceNames[source]}`;

/**
 * A failure you can fix in Sources and keys, worded as its fix (D159). Others read as
 * "Couldn't reach <source>".
 */
export function needsYou(error: SourceError): string | null {
  if (error.kind === "NoEmail") return "Free copies need a contact email";
  if (error.kind !== "Rejected") return null;
  if (error.source === "Unpaywall") return "Unpaywall didn't accept your email";
  return `${sourceNames[error.source]} didn't accept your key`;
}

/** Where in Settings that fix is (D234): the field it's about. */
export const fixAt = (source: Source) =>
  ({
    section: "sources",
    field: source === "OpenAlex" ? "openalex" : source === "PubMed" ? "ncbi" : "email",
  }) as const;

/** Every failure was no connection: the shell is offline (D145). */
export const allOffline = (failures: { kind: Failure }[]) =>
  failures.length > 0 && failures.every((f) => f.kind === "Offline");

/** Where a trial number opens, by its form (D160, D164). */
export function trialLink(id: string): { url: string; tooltip: string } {
  const at = (url: string, tooltip: string) => ({ url, tooltip });
  if (/^NCT\d{8}$/.test(id))
    return at(`https://clinicaltrials.gov/study/${id}`, "Open on ClinicalTrials.gov");
  if (/^ISRCTN\d{8}$/.test(id)) return at(`https://www.isrctn.com/${id}`, "Open on ISRCTN");
  if (/^\d{4}-\d{6}-\d{2}$/.test(id))
    return at(
      `https://www.clinicaltrialsregister.eu/ctr-search/search?query=${id}`,
      "Search the EU Clinical Trials Register",
    );
  if (/^DRKS\d{8}$/.test(id)) return at(`https://drks.de/search/en/trial/${id}`, "Open on DRKS");
  return at(
    `https://trialsearch.who.int/Trial2.aspx?TrialID=${encodeURIComponent(id)}`,
    "Open on the WHO trial registry platform",
  );
}

/** More › Open in: only the sites that have the paper (D150). */
export function openIn(r: SourceRecord): { label: string; url: string }[] {
  const sites: { label: string; url: string }[] = [];
  if (r.pmid) sites.push({ label: "PubMed", url: `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/` });
  if (r.sources.includes("EuropePmc") && (r.pmid || r.pmcid))
    sites.push({
      label: "Europe PMC",
      url: r.pmid
        ? `https://europepmc.org/article/MED/${r.pmid}`
        : `https://europepmc.org/article/PMC/${r.pmcid}`,
    });
  if (r.openalex_id)
    sites.push({ label: "OpenAlex", url: `https://openalex.org/${r.openalex_id}` });
  if (r.doi) sites.push({ label: "The publisher's page", url: `https://doi.org/${r.doi}` });
  return sites;
}

/** The retraction banner's link (D144): the publisher, else PubMed, else Europe PMC, else none. */
export function noticeLink(r: SourceRecord): string | null {
  if (r.doi) return `https://doi.org/${r.doi}`;
  if (r.pmid) return `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/`;
  if (r.pmcid) return `https://europepmc.org/article/PMC/${r.pmcid}`;
  return null;
}

/** F-02: the current query in Google Scholar. */
export const scholarLink = (query: string) =>
  `https://scholar.google.com/scholar?q=${encodeURIComponent(query)}`;

/** "Ferracioli-Oda 2013", for "May be the same as …" (C5). */
export const firstAuthorYear = (r: { authors: { name: string }[]; year?: number | null }) =>
  [
    r.authors[0] ? shortName(r.authors[0].name).replace(/\s+[A-Z]{1,4}$/, "") : "",
    r.year?.toString(),
  ]
    .filter(Boolean)
    .join(" ");

/**
 * An email's form (D151, D178), by the core's rule (`settings::valid_email`): one @, a name, a domain of dot-separated parts that ends in letters
 * ("name@example.org"), no spaces and no "..". Whether the address exists, no app can tell.
 */
export const validEmail = (email: string) => {
  const [name, domain, extra] = email.split("@");
  if (extra !== undefined || !name || !domain || /\s/.test(email) || email.includes(".."))
    return false;
  const parts = domain.split(".");
  return (
    parts.length > 1 &&
    parts.every((p) => /^[a-z0-9-]+$/i.test(p) && !p.startsWith("-") && !p.endsWith("-")) &&
    /^[a-z]{2,}$/i.test(parts[parts.length - 1]) &&
    !name.startsWith(".") &&
    !name.endsWith(".")
  );
};

/**
 * Read appears once Unpaywall has answered, so its words never change under the pointer, or when
 * the lookup ends if Unpaywall failed or couldn't be asked (D153).
 */
export function readReady(lookup: Lookup | null): boolean {
  if (!lookup || lookup.done) return true;
  const asked = lookup.asked.includes("Unpaywall");
  return (
    asked &&
    !lookup.pending.includes("Unpaywall") &&
    !lookup.failed.some((f) => f.source === "Unpaywall")
  );
}
