// A small vault for the map's tests: two linked papers, one in the Inbox, a finding with a note, a lead.

import type {
  CategoryNode,
  LinkType,
  MapFinding,
  MapLink,
  PaperRow,
  VaultMap,
} from "../bindings.gen";

export const row = (id: string, more: Partial<PaperRow> = {}): PaperRow => ({
  id,
  title: `Title of ${id}`,
  authors: ["E Ferracioli-Oda"],
  journal: "PLoS One",
  year: 2013,
  labels: {
    study_type: "rct",
    species: "human",
    peer_review: "peer_reviewed",
    retraction: "none",
    sample_size: null,
  } as PaperRow["labels"],
  status: "Processed",
  details_verified: true,
  saved_at: 0,
  inbox_since: 0,
  categories: ["melatonin"],
  findings: 1,
  takeaway: true,
  back: false,
  links: 0,
  found_via: null,
  ...more,
});

export const categories: CategoryNode[] = [
  { id: "sleep", name: "Sleep", parent: null },
  { id: "melatonin", name: "Melatonin", parent: "sleep" },
  { id: "caffeine", name: "Caffeine", parent: null },
] as CategoryNode[];

type End = MapLink["from"];
export const P = (id: string): End => ({ kind: "Paper", id });
export const F = (id: string): End => ({ kind: "Finding", id });
export const L = (id: string): End => ({ kind: "Lead", id });
export const mapLink = (id: string, from: End, to: End, kind: LinkType = "Supports"): MapLink => ({
  id,
  kind,
  from,
  to,
});
export const finding = (
  id: string,
  paper: string,
  notes: MapFinding["notes"] = [],
): MapFinding => ({
  id,
  paper,
  number: 1,
  text: "Seven minutes faster",
  notes,
});

/** a and b are linked, c waits in the Inbox, and the lead has a link to b. */
export const vault = (): VaultMap => ({
  papers: [
    { row: row("a", { links: 1 }), place: { x: 0, y: 0, pinned: false } },
    { row: row("b", { links: 2 }), place: { x: 100, y: 0, pinned: false } },
    {
      row: row("c", { status: "Inbox", categories: [], findings: 0 }),
      place: { x: 0, y: 100, pinned: true },
    },
  ],
  leads: [
    {
      id: "l",
      text: "Low doses work as well",
      state: "Resolved",
      resolved_at: 0,
      links: 1,
      place: { x: 200, y: 0, pinned: false },
    },
  ],
  findings: [finding("f", "a", [{ id: "n", text: "Check the dose", parent: null }])],
  links: [mapLink("ab", P("a"), P("b")), mapLink("lb", P("b"), L("l"))],
  leads_shown: true,
});

/** Where the vault says each dot is. */
export const places = (data: VaultMap) => (id: string) =>
  data.papers.find((p) => p.row.id === id)?.place ??
  data.leads.find((l) => l.id === id)?.place ??
  null;
