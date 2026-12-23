// The vault as the map draws it (D32, D96): dots (papers and leads), the small nodes around them
// (findings and notes), and the links as lines. Pure functions, checked by graph.test.ts.

import type {
  CategoryNode,
  End,
  LinkType,
  MapLead,
  PaperRow,
  Place,
  Status,
  VaultMap,
} from "../bindings.gen";
import { isRetracted } from "../lib/format";
import { slots, paperRadius, type Point } from "./geometry";
import type { LayoutTask } from "./layout";
import { num } from "./tokens";

export type Dot = Point & {
  id: string;
  kind: "paper" | "lead";
  pinned: boolean;
  /** Its radius at zoom 1. */
  radius: number;
  /** How many typed links it has. */
  links: number;
  inbox: boolean;
  retracted: boolean;
  resolved: boolean;
  row: PaperRow | null;
  lead: MapLead | null;
};

/** A finding or a note, in its slot around what it belongs to. */
export type Small = {
  id: string;
  kind: "finding" | "note";
  /** The dot, or the small node, it hangs off. */
  parent: string;
  /** Its paper, and the finding it is or is in. */
  paper: string;
  finding: string;
  number: number;
  text: string;
  radius: number;
  /** Its direction from its parent. */
  angle: number;
};

export type Line = {
  id: string;
  kind: LinkType;
  /** Its ends: a dot, or a finding. */
  from: string;
  to: string;
  /** The dots those ends belong to. */
  fromDot: string;
  toDot: string;
  /** Sideways, for two links between one pair. */
  aside: number;
};

export type Graph = {
  dots: Map<string, Dot>;
  /** Parents before what hangs off them. */
  smalls: Map<string, Small>;
  lines: Line[];
  /** The dots each dot is linked to. */
  near: Map<string, Set<string>>;
  /** A dot's small nodes. */
  around: Map<string, Small[]>;
};

/** The lead you're writing, until its claim has text (D210). */
export const NEW_LEAD = "new-lead";

export const noGraph: Graph = {
  dots: new Map(),
  smalls: new Map(),
  lines: [],
  near: new Map(),
  around: new Map(),
};

const angleTo = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
/** The direction in the middle of several. */
const between = (angles: number[]) =>
  Math.atan2(
    angles.reduce((sum, a) => sum + Math.sin(a), 0),
    angles.reduce((sum, a) => sum + Math.cos(a), 0),
  );

/**
 * `status`: what a paper shows, with its moment still waiting (D184). `leads`: the Leads layer; off,
 * every ◇ and its links stay out (D195). `placeOf`: where a dot sits; one with no place yet stays out
 * until the layout has found it one (D73).
 */
export function buildGraph(
  data: VaultMap,
  status: (row: PaperRow) => Status,
  leads: boolean,
  placeOf: (id: string) => Place | null,
): Graph {
  const dots = new Map<string, Dot>();
  for (const { row } of data.papers) {
    const place = placeOf(row.id);
    if (!place) continue;
    const inbox = status(row) === "Inbox";
    dots.set(row.id, {
      id: row.id,
      kind: "paper",
      ...place,
      radius: paperRadius(row.links, inbox),
      links: row.links,
      inbox,
      retracted: isRetracted(row.labels.retraction),
      resolved: false,
      row,
      lead: null,
    });
  }
  if (leads)
    for (const lead of data.leads) {
      const place = placeOf(lead.id);
      if (!place) continue;
      dots.set(lead.id, {
        id: lead.id,
        kind: "lead",
        ...place,
        radius: num("map-lead-radius"),
        links: lead.links,
        inbox: false,
        retracted: false,
        resolved: lead.state === "Resolved",
        row: null,
        lead,
      });
    }

  const findings = data.findings.filter((f) => dots.has(f.paper));
  const paperOf = new Map(findings.map((f) => [f.id, f.paper]));
  const dotOf = (id: string) => (dots.has(id) ? id : paperOf.get(id));

  const near = new Map<string, Set<string>>();
  const lines: Line[] = [];
  const pairs = new Map<string, Line[]>();
  for (const { id, kind, from, to } of data.links) {
    const fromDot = dotOf(from.id);
    const toDot = dotOf(to.id);
    if (!fromDot || !toDot) continue;
    const line = { id, kind, from: from.id, to: to.id, fromDot, toDot, aside: 0 };
    lines.push(line);
    const pair = [from.id, to.id].sort().join(" ");
    pairs.set(pair, [...(pairs.get(pair) ?? []), line]);
    if (fromDot === toDot) continue;
    near.set(fromDot, (near.get(fromDot) ?? new Set()).add(toDot));
    near.set(toDot, (near.get(toDot) ?? new Set()).add(fromDot));
  }
  for (const pair of pairs.values())
    pair.forEach((line, i) => {
      // Sideways of the line's own direction, so one that points the other way swaps sides.
      const side = (i - (pair.length - 1) / 2) * num("map-link-pair-gap");
      line.aside = line.from < line.to ? side : -side;
    });

  const graph: Graph = { dots, smalls: new Map(), lines, near, around: new Map() };
  const byPaper = new Map<string, Finding[]>();
  for (const f of findings) byPaper.set(f.paper, [...(byPaper.get(f.paper) ?? []), f]);
  const byEnd = new Map<string, Line[]>();
  for (const line of lines)
    for (const end of new Set([line.from, line.to]))
      byEnd.set(end, [...(byEnd.get(end) ?? []), line]);
  for (const [paper, own] of byPaper) placeAround(graph, byEnd, paper, own);
  return graph;
}

type Finding = VaultMap["findings"][number];

/** A paper's findings and notes in their slots (D96, D169). */
function placeAround(graph: Graph, byEnd: Map<string, Line[]>, paper: string, findings: Finding[]) {
  const { dots, smalls, around } = graph;
  const dot = dots.get(paper)!;
  const linksOf = (id: string) =>
    (byEnd.get(id) ?? []).flatMap((line) => {
      const other = dots.get(line.from === id ? line.toDot : line.fromDot)!;
      return other === dot ? [] : [angleTo(dot, other)];
    });
  const mine: Small[] = [];
  const put = (small: Small) => {
    smalls.set(small.id, small);
    mine.push(small);
  };
  // A finding with links of its own faces them, so its line never crosses its paper.
  const facing = new Map(
    findings.flatMap((f) => {
      const own = linksOf(f.id);
      return own.length ? [[f.id, between(own)] as const] : [];
    }),
  );
  // With one finding, its notes sit around the paper beside it; with several, around their finding.
  const alone = findings.length === 1;
  const notesHere = alone ? findings[0].notes.filter((n) => !n.parent) : [];
  const free = slots(linksOf(paper), findings.length - facing.size + notesHere.length, [
    ...facing.values(),
  ]);
  const note = (n: Finding["notes"][number], f: Finding, parent: string, angle: number) =>
    put({
      id: n.id,
      kind: "note",
      parent,
      paper,
      finding: f.id,
      number: f.number,
      text: n.text,
      radius: num("map-note-radius"),
      angle,
    });
  for (const f of findings) {
    const angle = facing.get(f.id) ?? free.shift()!;
    put({
      id: f.id,
      kind: "finding",
      parent: paper,
      paper,
      finding: f.id,
      number: f.number,
      text: f.text,
      radius: num("map-finding-radius"),
      angle,
    });
    const own = f.notes.filter((n) => !n.parent);
    const back = [angle + Math.PI, ...linksOf(f.id)];
    const angles = alone ? own.map(() => free.shift()!) : slots(back, own.length);
    own.forEach((n, i) => {
      note(n, f, alone ? paper : f.id, angles[i]);
      const under = f.notes.filter((sub) => sub.parent === n.id);
      const out = slots([angles[i] + Math.PI], under.length);
      under.forEach((sub, j) => note(sub, f, n.id, out[j]));
    });
  }
  around.set(paper, mine);
}

/** What stays bright around a dot in focus mode (D33): itself and what it's linked to. */
export const nearby = (graph: Graph, id: string): Set<string> =>
  new Set([id, ...(graph.near.get(id) ?? [])]);

/** The dot a small node, or a dot itself, belongs to. */
export const dotFor = (graph: Graph, id: string): Dot | undefined =>
  graph.dots.get(graph.smalls.get(id)?.paper ?? id);

/** What the layout needs to place dots: all of them, or `only` some around the others. */
export function layoutTask(
  data: VaultMap,
  categories: CategoryNode[],
  placeOf: (id: string) => Place | null,
  status: (row: PaperRow) => Status,
  only?: string[],
): LayoutTask {
  const parents = new Map(categories.map((c) => [c.id, c.parent]));
  /** Its first category's top level: what it gathers with. */
  const top = (id: string | undefined): string | null => {
    let at = id;
    for (let i = 0; at && parents.get(at) && i < 100; i++) at = parents.get(at)!;
    return at && parents.has(at) ? at : null;
  };
  const withNodes = new Set(data.findings.map((f) => f.paper));
  const paperOf = new Map(data.findings.map((f) => [f.id, f.paper]));
  const node = (id: string, radius: number, group: string | null) => {
    const place = placeOf(id);
    return {
      id,
      x: place?.x ?? 0,
      y: place?.y ?? 0,
      radius,
      room: withNodes.has(id),
      group,
      unplaced: !place,
      pinned: !!place?.pinned,
    };
  };
  return {
    nodes: [
      ...data.papers.map(({ row }) =>
        node(row.id, paperRadius(row.links, status(row) === "Inbox"), top(row.categories[0])),
      ),
      ...data.leads.map((lead) => node(lead.id, num("map-lead-radius"), null)),
    ],
    links: data.links.map(({ from, to }) => ({
      from: paperOf.get(from.id) ?? from.id,
      to: paperOf.get(to.id) ?? to.id,
    })),
    only,
  };
}

/** A dot or a finding as the linking popovers name it (D199). */
export function endOf(data: VaultMap, id: string): End | null {
  const finding = data.findings.find((f) => f.id === id);
  const row = data.papers.find((p) => p.row.id === (finding?.paper ?? id))?.row;
  const lead = data.leads.find((l) => l.id === id);
  if (!row && !lead) return null;
  return {
    kind: lead ? "Lead" : finding ? "Finding" : "Paper",
    id,
    text: lead?.text ?? finding?.text ?? row!.title,
    paper: row?.id ?? null,
    number: finding?.number ?? null,
    authors: row?.authors ?? [],
    year: row?.year ?? null,
    status: row?.status ?? null,
    retraction: row?.labels.retraction ?? "none",
    lead: lead?.state ?? null,
    resolved_by: null,
  };
}

/** The types two ends already share, of links other than `except`. */
export const typesBetween = (data: VaultMap, a: string, b: string, except?: string): LinkType[] =>
  data.links
    .filter((l) => l.id !== except && [a, b].every((id) => id === l.from.id || id === l.to.id))
    .map((l) => l.kind);
