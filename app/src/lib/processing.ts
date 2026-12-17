// What step 1.4's screens say and sort (S5, S6, S8; D173–D186): the category tree, names and
// their rules, a paper's needs, and the suggestions' words. Pure functions: the screens use them,
// and lib/processing.test.ts checks them.

import type { CategoryNode, Status, Suggestion } from "../bindings.gen";

export type TreeNode = CategoryNode & { depth: number; children: TreeNode[] };

/** Names sort alphabetically at every level, in any case, in the locale's order (D173). */
export const byName = new Intl.Collator(undefined, { sensitivity: "base", numeric: true }).compare;

/** The category tree, alphabetical at every level. A category whose parent is gone sits at the top. */
export function buildTree(nodes: CategoryNode[]): TreeNode[] {
  const ids = new Set(nodes.map((n) => n.id));
  const kids = new Map<string | null, CategoryNode[]>();
  for (const n of nodes) {
    const parent = n.parent && ids.has(n.parent) ? n.parent : null;
    kids.set(parent, [...(kids.get(parent) ?? []), n]);
  }
  const grow = (parent: string | null, depth: number): TreeNode[] =>
    (kids.get(parent) ?? [])
      .sort((a, b) => byName(a.name, b.name))
      .map((n) => ({ ...n, depth, children: grow(n.id, depth + 1) }));
  return grow(null, 0);
}

/** The tree as rows, top to bottom: every category, or only those whose parents are open. */
export function flatten(tree: TreeNode[], open?: Set<string>): TreeNode[] {
  return tree.flatMap((n) => [n, ...(!open || open.has(n.id) ? flatten(n.children, open) : [])]);
}

/** The names from the top down to `id`, itself included: ["Sleep", "Circadian rhythm"]. */
export function pathOf(id: string, nodes: CategoryNode[]): string[] {
  const all = new Map(nodes.map((n) => [n.id, n]));
  const path: string[] = [];
  const seen = new Set<string>();
  for (let n = all.get(id); n && !seen.has(n.id); n = n.parent ? all.get(n.parent) : undefined) {
    seen.add(n.id);
    path.unshift(n.name);
  }
  return path;
}

/**
 * A path as a tooltip shows it (D173): "Sleep › Circadian rhythm › Melatonin". Past about two
 * lines of the tooltip the middle levels give way to "…".
 */
export function pathText(path: string[], room = 80): string {
  const whole = path.join(" › ");
  if (whole.length <= room || path.length <= 3) return whole;
  return [...path.slice(0, 2), "…", ...path.slice(-2)].join(" › ");
}

/** A category and everything under it. */
export function subTree(id: string, nodes: CategoryNode[]): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of nodes)
      if (n.parent && out.has(n.parent) && !out.has(n.id)) {
        out.add(n.id);
        grew = true;
      }
  }
  return out;
}

/**
 * D174's name rules, as the field says them: 1 to 60 characters once trimmed, and no other
 * category with the same name under the same parent, in any case. The core checks them too.
 */
export function nameProblem(
  name: string,
  parent: string | null,
  nodes: CategoryNode[],
  self?: string,
): string | null {
  const t = name.trim();
  if (!t) return "A category needs a name.";
  if ([...t].length > 60) return "Use 60 characters or fewer.";
  const clash = nodes.find(
    (n) => n.id !== self && (n.parent ?? null) === parent && byName(n.name, t) === 0,
  );
  return clash ? `There's already a category called ${clash.name} here.` : null;
}

/** "Sleep (2)": a restored category's name when its own is taken (D181), within 60 characters. */
export function freeName(name: string, taken: string[]): string {
  const used = new Set(taken.map((t) => t.toLocaleLowerCase()));
  if (!used.has(name.toLocaleLowerCase())) return name;
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`;
    const base = [...name]
      .slice(0, 60 - suffix.length)
      .join("")
      .trimEnd();
    const candidate = base + suffix;
    if (!used.has(candidate.toLocaleLowerCase())) return candidate;
  }
}

/** What an Inbox paper still lacks, in the Inbox row's words (D149): "needs a category". */
export function needs(takeaway: boolean, category: boolean): string {
  if (takeaway && category) return "";
  if (!takeaway && !category) return "needs a takeaway and a category";
  return takeaway ? "needs a category" : "needs a takeaway";
}

/** The checklist's words for screen readers (ProcessingChecklist). */
export function checklistWords(takeaway: boolean, category: boolean): string {
  if (takeaway && category) return "Processed.";
  if (takeaway) return "Takeaway written. Category still needed.";
  if (category) return "Category chosen. Takeaway still needed.";
  return "Takeaway and category still needed.";
}

/** "1 finding", "2 findings" (PaperRow's vault item). */
export const findingsWord = (n: number) => `${n} ${n === 1 ? "finding" : "findings"}`;

/** Where a suggestion goes, or where its category is (CategoryPicker). */
export function suggestionPlace(s: Suggestion, nodes: CategoryNode[]): string {
  if (s.category) return pathOf(s.category, nodes).slice(0, -1).join(" › ") || "Top level";
  if (!s.parent) return "New, at the top level";
  return `New, under ${pathOf(s.parent, nodes).at(-1) ?? "your category"}`;
}

/** A suggestion's name: its learned category's, or the topic's or heading's. */
export function suggestionName(s: Suggestion, nodes: CategoryNode[]): string {
  return (s.category && nodes.find((n) => n.id === s.category)?.name) || s.label;
}

/** Why it's suggested (CategoryPicker): "Used 4× for the MeSH heading Melatonin", "OpenAlex topic". */
export function suggestionWhy(s: Suggestion): string {
  const what = s.source === "Mesh" ? "the MeSH heading" : "the topic";
  if (s.category) return `Used ${s.uses}× for ${what} ${s.label}`;
  return s.source === "Mesh" ? "MeSH heading" : "OpenAlex topic";
}

/** Typing filters by words from their start, in any case (D175). */
export function matches(query: string, name: string): boolean {
  const words = name.toLocaleLowerCase().split(/[\s\-/(),]+/);
  return query
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((q) => words.some((w) => w.startsWith(q)));
}

export type Sort = "saved" | "year" | "title";
export const sortWords: Record<Sort, string> = {
  saved: "newest saved first",
  year: "newest year first",
  title: "by title",
};

/** The status a list shows: a paper whose moment hasn't played yet still shows Inbox (D184). */
export const shownStatus = (status: Status, held: boolean): Status => (held ? "Inbox" : status);
