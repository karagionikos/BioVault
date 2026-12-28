// The map's labels (C19, D194): what each says at each zoom, and which ones have room. A label never
// moves to make room: one that would touch another or cover a big dot waits for you to zoom in.
// Pure functions, checked by labels.test.ts.

import type { CategoryNode } from "../bindings.gen";
import { shortRef } from "../lib/links";
import { pathOf } from "../lib/processing";
import type { Box, Point } from "./geometry";
import type { Dot } from "./graph";
import { num, style } from "./tokens";

export type LabelLine = { text: string; as: "category" | "title" | "author" };

const TITLE = 40;
const WORDS = 32;

/** Cut at a word, or inside one that is longer than the room: "Meta-analysis: melatonin for the…". */
export function short(text: string, room = TITLE): string {
  const whole = text.replace(/\s+/g, " ").trim();
  const letters = [...whole];
  if (letters.length <= room) return whole;
  const head = letters.slice(0, room).join("");
  const word = head.lastIndexOf(" ");
  const cut = word > room / 2 ? head.slice(0, word) : letters.slice(0, room - 1).join("");
  return `${cut.replace(/[\s.,:;–-]+$/, "")}…`;
}

export const wordsOf = (text: string) => short(text, WORDS);

/**
 * A paper's first category's deepest level over its title; from zoom 2, or while it's open, the first
 * author and the year. An Inbox paper has its title alone, a lead its claim.
 */
export function labelOf(dot: Dot, categories: CategoryNode[], detail: boolean): LabelLine[] {
  if (dot.lead) return [{ text: short(dot.lead.text), as: "title" }];
  const row = dot.row!;
  const lines: LabelLine[] = [{ text: short(row.title) || "Untitled", as: "title" }];
  const category = !dot.inbox && row.categories.length && pathOf(row.categories[0], categories);
  if (category && category.length)
    lines.unshift({ text: category.at(-1)!.toLocaleUpperCase(), as: "category" });
  if (detail && row.authors.length)
    lines.push({
      text: shortRef({ authors: row.authors, year: row.year ?? null, text: "" }),
      as: "author",
    });
  return lines;
}

export const styleOf = (line: LabelLine) =>
  style(line.as === "category" ? "map-label-category" : "map-label-title");

export type Measure = (line: LabelLine) => number;

/** A label's size: its letters and the halo at each side. */
export const sizeOf = (lines: LabelLine[], measure: Measure) => ({
  width: Math.max(...lines.map(measure)) + 2 * num("map-label-halo-width"),
  height: lines.reduce((sum, line) => sum + styleOf(line).lineHeight, 0),
});

/** What may carry a label: a dot, or an open paper's finding or note. */
export type Candidate = Point & {
  id: string;
  /** Its drawn radius, and from its edge to its label. */
  r: number;
  gap: number;
  lines: LabelLine[];
  /** Hovered, focused or selected: its label always shows. */
  always?: boolean;
  /** Beside a finding or a note: to its left when its right is taken, and never over its paper. */
  beside?: string;
  /** The papers with the most links first, the Inbox last. */
  order: number;
};

export type Label = {
  id: string;
  lines: LabelLine[];
  left: boolean;
  width: number;
  height: number;
  /** Under its dot, or over it, when neither side has room (D262): where, from the dot. */
  off?: Point;
};

const touch = (a: Box, b: Box, x = 0, y = 0) =>
  a.right + x >= b.left && a.left - x <= b.right && a.bottom + y >= b.top && a.top - y <= b.bottom;

/** A dot drawn this big or bigger is never covered. */
const BIG = 7;
const EDGE = 4;

/** Which candidates get a label. `dots`: the bright dots, as drawn. */
export function chooseLabels(
  candidates: Candidate[],
  dots: (Point & { id: string; r: number })[],
  seen: Box,
  zoom: number,
  measure: Measure,
): Label[] {
  const near = zoom >= num("map-zoom-labels-all");
  const [padX, padY] = near ? [8, 4] : [24, 14];
  const big = dots.filter((d) => d.r >= BIG);
  const placed: Box[] = [];
  const out: Label[] = [];
  const covers = (box: Box, { id, beside }: Candidate) =>
    (beside ? dots.filter((d) => d.r >= BIG || d.id === beside) : big).some(
      (d) =>
        d.id !== id &&
        touch(box, { left: d.x - d.r, right: d.x + d.r, top: d.y - d.r, bottom: d.y + d.r }),
    );
  const inOrder = [...candidates].sort(
    (a, b) => Number(!!b.always) - Number(!!a.always) || a.order - b.order,
  );
  for (const c of inOrder) {
    const { width, height } = sizeOf(c.lines, measure);
    const gap = c.r + c.gap;
    const box = (left: boolean): Box => ({
      left: left ? c.x - gap - width : c.x + gap,
      right: left ? c.x - gap : c.x + gap + width,
      top: c.y - height / 2,
      bottom: c.y + height / 2,
    });
    const free = (b: Box) =>
      !placed.some((other) => touch(b, other, c.beside ? 0 : padX, c.beside ? 0 : padY)) &&
      !covers(b, c) &&
      b.left >= seen.left + EDGE &&
      b.right <= seen.right - EDGE &&
      b.top >= seen.top + EDGE &&
      b.bottom <= seen.bottom - EDGE;
    // One that always shows is never cut (D262): on its left when its right has no room, and under its
    // dot, inside what you see, when neither side has.
    const roomRight = seen.right - EDGE - (c.x + gap);
    const roomLeft = c.x - gap - (seen.left + EDGE);
    if (c.always && Math.max(roomRight, roomLeft) < width) {
      const inside = Math.min(c.x - width / 2, seen.right - EDGE - width);
      const x = Math.max(seen.left + EDGE, inside);
      const y = c.y + gap + height <= seen.bottom - EDGE ? c.y + gap : c.y - gap - height;
      placed.push({ left: x, right: x + width, top: y, bottom: y + height });
      const off = { x: x - c.x, y: y - c.y };
      out.push({ id: c.id, lines: c.lines, left: false, width, height, off });
      continue;
    }
    const sides = c.beside ? [false, true] : [false];
    const left = c.always ? roomRight < width : sides.find((side) => free(box(side)));
    if (left === undefined) continue;
    placed.push(box(left));
    out.push({ id: c.id, lines: c.lines, left, width, height });
  }
  return out;
}

/** Whether a dot may have a label at this zoom, before there's room for it (D194). */
export function labelled(dot: Dot, zoom: number): boolean {
  if (zoom < num("map-zoom-labels")) return false;
  if (zoom >= num("map-zoom-labels-all")) return true;
  return dot.kind === "paper" && dot.links >= num("map-label-mid-min-links");
}
