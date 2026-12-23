// What Related and vault search say (step 1.6: C12, S8; D201, D211): why something is suggested, where
// your words were found, and how far the reading model has come. Pure functions: the screens use them,
// and lib/related.test.ts checks them.

import type { End, Link, MatchedIn, NodeRef, Piece, Reading, VaultHit, Why } from "../bindings.gen";
import { count, shortName } from "./format";
import { capital, isNear } from "./links";

/** A node as one string, for sets and keys. */
export const keyOf = ({ kind, id }: Pick<NodeRef, "kind" | "id">) => `${kind}-${id}`;

const surname = (name: string) => shortName(name).replace(/ \p{Lu}{1,4}$/u, "");

function reason({ reason, name }: Why): string {
  if (reason === "SimilarMeaning") return "similar meaning";
  if (reason === "CitesThis") return "cites this paper";
  if (reason === "CitedByThis") return "this paper cites it";
  if (reason === "SameCategory") return `same category: ${name ?? ""}`;
  return `shared author: ${surname(name ?? "")}`;
}

/** "Similar meaning · cites this paper · same category: Melatonin": the strongest, then the rest. */
export function whyWords(why: Why[]): { first: string; rest: string } {
  const [first = "", ...rest] = why.map(reason);
  return { first: capital(first), rest: rest.map((r) => ` · ${r}`).join("") };
}

/** The link that joins `paper` (or one of its findings) to a suggestion, if you've made one. */
export function linkTo(end: End, paper: string, links: Link[]): Link | undefined {
  const is = (e: End) => e.kind === end.kind && e.id === end.id;
  const near = (e: End) => isNear(e, { kind: "Paper", id: paper });
  return links.find((l) => (near(l.from) && is(l.to)) || (near(l.to) && is(l.from)));
}

/** "You linked 2 and set 3 aside. …" once every suggestion has its answer. */
export function answered(linked: number, aside: number): string {
  const did = [linked && `linked ${count(linked)}`, aside && `set ${count(aside)} aside`]
    .filter(Boolean)
    .join(" and ");
  return `You ${did}. Papers you save later may bring more.`;
}

const places: Record<MatchedIn, string> = {
  Title: "Title",
  Abstract: "Abstract",
  KeyResult: "Key result",
  Takeaway: "Takeaway",
  Note: "Note",
  Claim: "Claim",
  Authors: "Authors",
  Year: "Year",
  Meaning: "Similar meaning",
};

/** "Finding 2 · Takeaway", "Title", "Similar meaning": where a result matched. */
export const placeOf = ({ matched, number }: Pick<VaultHit, "matched" | "number">) =>
  [number && `Finding ${number}`, places[matched]].filter(Boolean).join(" · ");

/** The authors, whole, as a row writes them: "Riemann D, Espie CA", the matching ones' surnames marked. */
export const authorPieces = (names: Piece[]): Piece[] =>
  names.flatMap(({ text, hit }, i) => {
    const name = surname(text);
    return [
      { text: i ? ", " : "", hit: false },
      { text: name, hit },
      { text: shortName(text).slice(name.length), hit: false },
    ];
  });

/** Your own words, which read in the reading face's italic; a key result is the paper's. */
export const isYours = (matched: MatchedIn) => ["Takeaway", "Note", "Claim"].includes(matched);

/** Whether what's compared by meaning may still be missing something. */
export const isReading = ({ model, read, total }: Reading) => model && read < total;

/**
 * The quiet line where something may be missing (Nikos, D223), under the search results and under
 * Related; `null` when everything has been read.
 */
export function readingLine(reading: Reading | null, where: "search" | "related"): string | null {
  if (!reading) return null;
  if (!reading.model)
    return where === "search"
      ? "Search by meaning is off: its model isn't installed."
      : "Suggestions by meaning are off: their model isn't installed.";
  if (!isReading(reading)) return null;
  const line = `Still reading your vault for meaning: ${count(reading.read)} of ${count(reading.total)} ${reading.total === 1 ? "paper" : "papers"}`;
  return where === "search" ? line : `${line}. More may show here once it's done.`;
}

/** Where the line above was, once it's done: a list you're looking at keeps its place. */
export const readDone = "Your whole vault has been read for meaning.";

/**
 * What a list shows as it's asked again: what's there keeps its place, with its new contents; what's
 * gone leaves; anything new joins the end, up to `most`. So nothing moves under the pointer (D146).
 */
export function settle<T>(before: T[], after: T[], key: (item: T) => string, most = Infinity): T[] {
  const now = new Map(after.map((item) => [key(item), item]));
  const kept = before.flatMap((item) => now.get(key(item)) ?? []);
  const had = new Set(before.map(key));
  return [...kept, ...after.filter((item) => !had.has(key(item)))].slice(0, most);
}
