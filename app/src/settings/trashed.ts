// What Settings › Trash says (S12, TrashRow, D241): each kind of deleted thing in one row, what comes
// back with it, the days it has left, and where a Restore took it.

import type { End, Restored, TrashItem, Trashed, TrashKind } from "../bindings.gen";
import { count, day, list, shortName } from "../lib/format";
import { oneWay, shortRef, typeOf } from "../lib/links";

const DAY = 86_400_000;
const KEPT = 30 * DAY;

const some = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;

/** "28 days left", counted down from 30; at the end, "less than a day left". */
export function daysLeft(deletedAt: number | null, now = Date.now()): string {
  const left = ((deletedAt ?? now) + KEPT - now) / DAY;
  return left < 1 ? "less than a day left" : `${some(Math.round(left), "day")} left`;
}

export const deletedLine = (item: TrashItem, now?: number) =>
  `Deleted ${day(item.deleted_at)} · ${daysLeft(item.deleted_at, now)}`;

const endRef = (end: End) =>
  end.kind === "Finding" ? `finding ${end.number ?? 1} of ${shortRef(end)}` : shortRef(end);

/** A row's own words. `yours`: in your words' style. */
export function words(what: Trashed): { text: string; yours: boolean } {
  switch (what.kind) {
    case "Paper":
      return { text: what.title || "Untitled", yours: false };
    case "Finding":
      return { text: what.text, yours: what.yours };
    case "Link": {
      const [from, to] = [endRef(what.from), endRef(what.to)];
      return {
        text: `${typeOf(what.link).name}: ${from} ${oneWay(what.link) ? "→" : "and"} ${to}`,
        yours: false,
      };
    }
    case "Lead":
      return { text: what.text, yours: true };
    case "Category":
      return { text: what.name, yours: false };
  }
}

const comeBack = (parts: string[], n: number) =>
  parts.length ? `${list(parts)} ${n === 1 ? "comes" : "come"} back with it` : null;

/** The line above its dates: what it belongs to, and what comes back with it. */
export function belongs(what: Trashed): string | null {
  switch (what.kind) {
    case "Paper": {
      const [first] = what.authors;
      const parts = [
        what.findings && some(what.findings, "finding"),
        what.links && some(what.links, "link"),
      ].filter((p): p is string => !!p);
      return [
        first && `${shortName(first)}${what.authors.length > 1 ? ", et al." : ""}`,
        what.year?.toString(),
        what.status === "Inbox" && "was in the Inbox",
        comeBack(parts, what.findings + what.links),
      ]
        .filter(Boolean)
        .join(" · ");
    }
    case "Finding": {
      const paper = shortRef({ authors: what.authors, year: what.year ?? null, text: "" });
      return what.paper_trashed
        ? `From ${paper}, which is in Trash too and comes back with it`
        : `From ${paper}`;
    }
    case "Link": {
      const ends = [what.from_trashed && what.from, what.to_trashed && what.to]
        .filter((e): e is End => !!e)
        .map(endRef);
      return ends.length ? `Comes back with ${list(ends)}` : null;
    }
    case "Lead":
      return comeBack(what.links ? [some(what.links, "link")] : [], what.links);
    case "Category": {
      const holds = [
        what.papers && some(what.papers, "paper"),
        what.categories && some(what.categories, "sub-category", "sub-categories"),
      ].filter((p): p is string => !!p);
      return (
        [
          what.parent &&
            (what.parent_trashed
              ? `In ${what.parent}, which is in Trash too and comes back with it`
              : `In ${what.parent}`),
          holds.length && list(holds),
        ]
          .filter(Boolean)
          .join(" · ") || null
      );
    }
  }
}

const own: Record<TrashKind, string> = {
  Paper: "the paper",
  Finding: "the finding",
  Link: "the link",
  Lead: "the lead",
  Category: "the category",
};
const others: Record<TrashKind, string> = {
  Paper: "its paper",
  Finding: "its finding",
  Link: "its link",
  Lead: "its lead",
  Category: "the category it's in",
};

/** "Restored the finding and its paper": what the toast says (Trash). */
export function restoredWords(item: TrashItem, back: Extract<Restored, { kind: "Back" }>): string {
  const { what } = item;
  if (back.renamed && what.kind === "Category")
    return `Restored ${what.name} as “${back.renamed}”: there's already a ${what.name} here.`;
  if (what.kind === "Paper")
    return back.status === "Inbox" ? "Restored to the Inbox" : "Restored to your vault";
  const with_ = back.brought.filter((b) => b.id !== item.id);
  const papers = with_.filter((b) => b.kind === "Paper").length;
  const kinds = [...new Set(with_.map((b) => b.kind))];
  return `Restored ${list([
    what.kind === "Category" ? what.name : own[what.kind],
    ...kinds.map((kind) => (kind === "Paper" && papers > 1 ? "both papers" : others[kind])),
  ])}`;
}
