// What links, leads and attachments say (step 1.5: C11, C13, C14; D199–D209): a link's type and how
// it reads from each end, a lead's state in words, an attachment's lines. Pure functions: the
// screens use them, and lib/links.test.ts checks them.

import type { Attachment, End, Lead, Link, LinkType, NodeRef } from "../bindings.gen";
import { count, day, shortName } from "./format";

/** The five types in MapLink's order (D115): keys 1 to 5 in the picker. */
export const linkTypes: {
  kind: LinkType;
  icon: string;
  name: string;
  /** What it means, in the picker. */
  means: string;
  /** Read from the far end: only the one-way types have a direction. */
  reverse?: string;
}[] = [
  {
    kind: "Supports",
    icon: "link-supports",
    name: "Supports",
    means: "backs its claim",
    reverse: "Supported by",
  },
  {
    kind: "Extends",
    icon: "link-extends",
    name: "Extends",
    means: "builds on it",
    reverse: "Extended by",
  },
  {
    kind: "Contradicts",
    icon: "link-contradicts",
    name: "Contradicts",
    means: "disagrees with it",
  },
  {
    kind: "SameMechanism",
    icon: "link-same-mechanism",
    name: "Same mechanism",
    means: "one cause behind both",
  },
  { kind: "Related", icon: "link-related", name: "Related", means: "worth keeping together" },
];
export const typeOf = (kind: LinkType) => linkTypes.find((t) => t.kind === kind)!;
export const oneWay = (kind: LinkType) => !!typeOf(kind).reverse;

/** "Ferracioli-Oda 2013": the first author's surname and the year, as the map's labels (D194). */
export function shortRef({ authors, year, text }: Pick<End, "authors" | "year" | "text">): string {
  const surname = authors[0] ? shortName(authors[0]).replace(/ \p{Lu}{1,4}$/u, "") : "";
  if (surname) return [surname, year].filter(Boolean).join(" ");
  const words = text.trim().split(/\s+/);
  const title = words.length > 5 ? `${words.slice(0, 5).join(" ")}…` : words.join(" ");
  return [title ? `“${title}”` : "Untitled", year].filter(Boolean).join(" ");
}

/** "Auld F et al. · 2017": a paper's line in compact rows (LinkTarget, LinkList). */
export function compactMeta({ authors, year }: Pick<End, "authors" | "year">): string {
  const first = authors[0] && `${shortName(authors[0])}${authors.length > 1 ? " et al." : ""}`;
  return [first, year?.toString()].filter(Boolean).join(" · ") || "No authors listed";
}

/** "Finding 2 of Fatemeh 2022". */
export const findingRef = (end: End) => `Finding ${end.number ?? 1} of ${shortRef(end)}`;

/** An end's line under its words, wherever it's listed: what it is, and where. */
export function endMeta(end: End, link?: Link): string {
  if (end.kind === "Paper") return compactMeta(end);
  if (end.kind === "Finding") return findingRef(end);
  if (end.lead !== "Resolved") return "Lead · open";
  return link && end.resolved_by === link.id ? "Lead · resolved by this link" : "Lead · resolved";
}

/** What resolved a lead: the paper or finding at the other end of that link. */
export const resolver = ({ id, resolved_by: by }: Lead): End | null =>
  by && (by.from.id === id ? by.to : by.from);

/** Whose links a list shows: a paper with its findings', or a lead. */
export const isNear = (end: End, node: NodeRef) =>
  node.kind === "Paper" ? end.paper === node.id : end.kind === node.kind && end.id === node.id;

/** A link as seen from `node`: its own end, the other one, and which way it points. */
export function seenFrom(link: Link, node: NodeRef): { near: End; far: End; out: boolean } {
  const out = isNear(link.from, node);
  return out ? { near: link.from, far: link.to, out } : { near: link.to, far: link.from, out };
}

/** "Supports", "Supported by", "Related": a type's words from this side (LinkList's groups). */
export const wordsFrom = (kind: LinkType, out: boolean) =>
  out ? typeOf(kind).name : (typeOf(kind).reverse ?? typeOf(kind).name);

export type LinkGroup = {
  key: string;
  kind: LinkType;
  /** It points here: "Supported by", its glyph turned round. */
  back: boolean;
  words: string;
  links: Link[];
};

/**
 * A node's links by type (D200, Nikos): MapLink's order, the one-way types split by direction, no
 * empty groups. Inside a group the node's own links come first, then its findings', newest first.
 */
export function groupLinks(links: Link[], node: NodeRef): LinkGroup[] {
  const own = (l: Link) => (seenFrom(l, node).near.kind === node.kind ? 0 : 1);
  return linkTypes.flatMap(({ kind, reverse }) =>
    (reverse ? [false, true] : [false]).flatMap((back) => {
      const here = links
        .filter((l) => l.kind === kind && (!reverse || seenFrom(l, node).out === !back))
        .sort((a, b) => own(a) - own(b) || (b.created_at ?? 0) - (a.created_at ?? 0));
      return here.length
        ? [{ key: kind + back, kind, back, words: wordsFrom(kind, !back), links: here }]
        : [];
    }),
  );
}

/** How the picker's sentence names an end: from where you started, or the other one. */
export function endName(end: End, start: boolean): string {
  if (end.kind === "Lead") return start ? "this lead" : "the lead";
  if (end.kind === "Finding") return start ? `your finding ${end.number ?? 1}` : findingRef(end);
  return shortRef(end);
}

const verbs: Record<LinkType, string> = {
  Supports: "supports",
  Extends: "extends",
  Contradicts: "contradict each other",
  SameMechanism: "share a mechanism",
  Related: "are related",
};
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The link as a sentence (D199): "Ferracioli-Oda 2013 **supports** Auld 2017." Its verb comes apart,
 * for the semibold. No type yet: "Choose how … and … are linked."
 */
export function sentence(
  kind: LinkType | null,
  from: string,
  to: string,
): { before: string; verb: string; after: string } {
  if (!kind) return { before: `Choose how ${from} and ${to} are linked.`, verb: "", after: "" };
  if (oneWay(kind)) return { before: `${capital(from)} `, verb: verbs[kind], after: ` ${to}.` };
  return { before: `${capital(from)} and ${to} `, verb: verbs[kind], after: "." };
}

/**
 * Which end a new link leaves from: where you started, except from a lead, whose one-way links read
 * toward it: "Finding 3 of … supports this lead" (D208).
 */
export const startsBack = (start: End) => start.kind === "Lead";

const resolvedHow: Record<LinkType, string> = {
  Supports: "supported by",
  Extends: "extended by",
  Contradicts: "contradicted by",
  SameMechanism: "same mechanism as",
  Related: "related to",
};

/** "supported by your finding 3 of Ferracioli-Oda 2013" (Nikos, D208). */
export function resolvedBy(link: Link, lead: string): string {
  const out = link.from.kind === "Lead" && link.from.id === lead;
  const far = out ? link.to : link.from;
  const how = out && oneWay(link.kind) ? verbs[link.kind] : resolvedHow[link.kind];
  const by = far.kind === "Finding" ? `your ${findingRef(far).replace("F", "f")}` : shortRef(far);
  return `${how} ${by}`;
}

const attached = (n: number) => `${count(n)} ${n === 1 ? "attachment" : "attachments"}`;

/**
 * A lead's state (D206, D208): "Lead · open · noted 3 Dec 2026", or resolved, when and by what. The
 * row adds how many attachments an open lead has.
 */
export function leadLine(lead: Lead, row = false): string {
  if (lead.state === "Open")
    return [
      "Lead · open",
      `noted ${day(lead.noted_at)}`,
      row && lead.attachments ? attached(lead.attachments) : null,
    ]
      .filter(Boolean)
      .join(" · ");
  return [
    `Lead · resolved ${day(lead.resolved_at)}`.trim(),
    lead.resolved_by ? resolvedBy(lead.resolved_by, lead.id) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "1 finding · 3 links": what the Vault's row counts (D203). */
export const linksWord = (n: number) => `${count(n)} ${n === 1 ? "link" : "links"}`;

/** Whether typed or pasted text is a web address: only http and https, as the core checks too. */
export function isLink(text: string): boolean {
  if (/\s/.test(text.trim())) return false;
  try {
    const url = new URL(text.trim());
    return ["http:", "https:"].includes(url.protocol) && url.hostname.includes(".");
  } catch {
    return false;
  }
}

/** A link's site, without "www.", and the rest of its address (AttachmentRow). */
export function address(url: string): { site: string; rest: string } {
  try {
    const u = new URL(url);
    const rest = `${u.pathname}${u.search}${u.hash}`;
    return { site: u.hostname.replace(/^www\./, ""), rest: rest === "/" ? "" : rest };
  } catch {
    return { site: url, rest: "" };
  }
}

const KB = 1024;
/** Images over 20 MB ask first (D202). */
export const LARGE = 20 * KB * KB;
export const imageTypes: Record<string, string> = {
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/webp": "WebP",
  "image/gif": "GIF",
};

/** "412 KB", "1.4 MB", "31 MB". */
export function fileSize(bytes: number): string {
  if (bytes < KB * KB) return `${Math.max(1, Math.round(bytes / KB))} KB`;
  const mb = bytes / KB / KB;
  return `${mb < 10 ? Math.round(mb * 10) / 10 : Math.round(mb)} MB`;
}

/** "PNG · 412 KB · added 3 Dec 2026"; the viewer adds its size on screen, "1600 × 960". */
export const imageLine = (a: Attachment, pixels?: string | null) =>
  [imageTypes[a.mime] ?? "Image", fileSize(a.size), pixels, `added ${day(a.added_at)}`]
    .filter(Boolean)
    .join(" · ");
