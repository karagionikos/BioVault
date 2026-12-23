// The Vault's filters (VaultFilterBar), one set for its list and for the map (D195): what is chosen, which
// papers pass, and how the applied ones read. Pure functions, checked by filters.test.ts.

import type { CategoryNode, PaperRow, Species, Status, StudyType } from "../bindings.gen";
import { speciesWords, studyTypeWords } from "./format";
import { subTree } from "./processing";
import { yearError } from "./results";

export type Filters = {
  status: "all" | "inbox" | "processed";
  study: StudyType[];
  species: Species[];
  peer: boolean;
  from: string;
  to: string;
  category: string | null;
  sub: boolean;
};

export const noFilters: Filters = {
  status: "all",
  study: [],
  species: [],
  peer: false,
  from: "",
  to: "",
  category: null,
  sub: true,
};

/** Whether anything is filtered; a year that needs a look counts too. */
export const isFiltered = (f: Filters) =>
  f.status !== "all" ||
  f.study.length + f.species.length > 0 ||
  f.peer ||
  !!f.from ||
  !!f.to ||
  !!f.category;

/** Which papers pass. `status`: what a paper shows, its moment still waiting (D184). */
export function passing(
  f: Filters,
  nodes: CategoryNode[],
  status: (row: PaperRow) => Status,
): (row: PaperRow) => boolean {
  const pick = f.category ? (f.sub ? subTree(f.category, nodes) : new Set([f.category])) : null;
  const years = yearError(f.from, f.to) ? { from: "", to: "" } : f;
  return (p) => {
    if (pick && !p.categories.some((c) => pick.has(c))) return false;
    if (f.status !== "all" && status(p) !== (f.status === "inbox" ? "Inbox" : "Processed"))
      return false;
    if (f.study.length && !f.study.includes(p.labels.study_type)) return false;
    if (f.species.length && !f.species.includes(p.labels.species)) return false;
    if (f.peer && p.labels.peer_review !== "peer_reviewed") return false;
    if (years.from && (p.year ?? 0) < Number(years.from)) return false;
    if (years.to && (p.year ?? 9999) > Number(years.to)) return false;
    return true;
  };
}

/** The filters that are on, as their chips say them, each with the set without it. */
export function applied(f: Filters, nodes: CategoryNode[]): { label: string; without: Filters }[] {
  const out: { label: string; without: Filters }[] = [];
  const add = (label: string, change: Partial<Filters>) =>
    out.push({ label, without: { ...f, ...change } });
  if (f.status !== "all") add(f.status === "inbox" ? "Inbox" : "Processed", { status: "all" });
  f.study.forEach((s) => add(studyTypeWords[s], { study: f.study.filter((x) => x !== s) }));
  f.species.forEach((s) => add(speciesWords[s], { species: f.species.filter((x) => x !== s) }));
  if (f.peer) add("Peer-reviewed only", { peer: false });
  const { from, to } = f;
  if ((from || to) && !yearError(from, to))
    add(from && to ? `${from}–${to}` : from ? `From ${from}` : `Up to ${to}`, { from: "", to: "" });
  if (f.category)
    add(nodes.find((n) => n.id === f.category)?.name ?? "Category", { category: null });
  return out;
}
