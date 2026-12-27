// Settings' three figures (C21, S14, D240): worked out from the core's counts, and what each says.

import type { Stats } from "../bindings.gen";
import { count } from "../lib/format";

export type Figure = {
  name: string;
  /** `null`: no data yet. */
  value: string | null;
  line: string;
};

/** Whole percent, never 0% or 100% unless it is. */
export function percent(part: number, whole: number): string {
  if (part === 0) return "0%";
  if (part >= whole) return "100%";
  const p = (part / whole) * 100;
  return p < 1 ? "<1%" : p > 99 ? ">99%" : `${Math.round(p)}%`;
}

const papers = (n: number) => `${count(n)} ${n === 1 ? "paper" : "papers"}`;

export function figures(s: Stats): Figure[] {
  const waiting = s.papers - s.processed;
  return [
    {
      name: "Papers processed",
      value: s.papers ? percent(s.processed, s.papers) : null,
      line: !s.papers
        ? "Shows once you've saved a paper."
        : !s.processed
          ? s.papers === 1
            ? "Your one paper waits in the Inbox."
            : `None of your ${papers(s.papers)} yet. They wait in the Inbox.`
          : !waiting
            ? s.papers === 1
              ? "Your one paper."
              : `All ${count(s.papers)} of your papers.`
            : `${count(s.processed)} of your ${papers(s.papers)}. The other ${
                waiting === 1 ? "one waits" : `${count(waiting)} wait`
              } in the Inbox.`,
    },
    {
      name: "Links per processed paper",
      value: s.processed ? (s.links / s.processed).toFixed(1) : null,
      line: s.processed
        ? `On average, across ${papers(s.processed)}, ${
            s.processed === 1 ? "its" : "their"
          } findings' links included.`
        : "Shows once you've processed a paper.",
    },
    {
      name: "Suggestions linked",
      value: s.suggested ? percent(s.linked, s.suggested) : null,
      line: !s.suggested
        ? "Shows once you've seen a related suggestion."
        : s.suggested === 1
          ? `${s.linked ? "The" : "Not the"} one related suggestion you've seen.`
          : `${s.linked ? count(s.linked) : "None"} of the ${count(s.suggested)} related suggestions you've seen.`,
    },
  ];
}
