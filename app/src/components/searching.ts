// Finding your papers, findings and leads again (S8, F-10, D211). Words and meaning come as one answer,
// so the rows show once; what's on the screen stays until the next answer, and never re-ranks under
// you (D146).

import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { commands, type PaperRow, type VaultHit } from "../bindings.gen";
import { duration } from "../lib/dom";
import { settle } from "../lib/related";

/** The most results a search shows, as Find papers (D178). */
export const MOST_HITS = 200;

export const idOf = (hit: VaultHit) => (hit.lead ?? hit.paper)!.id;

type Found = {
  key: string;
  words: string;
  hits: VaultHit[];
  /** Every match, also those past the most a list shows: the map lights them all (D195). */
  matches: string[];
  more: boolean;
  failed: boolean;
};

/** The matches that pass the filters. A lead has no labels, so any filter leaves it out (`leads`). */
export function passed(
  matches: string[],
  papers: PaperRow[],
  pass: (row: PaperRow) => boolean,
  leads: boolean,
): string[] {
  const rows = new Map(papers.map((row) => [row.id, row]));
  return matches.filter((id) => {
    const row = rows.get(id);
    return row ? pass(row) : leads;
  });
}

/**
 * What `query` finds, in a category or the whole vault. `again` grows when the vault changed or the
 * model has read more: the same search asks again, and its rows keep their order.
 */
export function useVaultSearch(
  query: string,
  within: string | null,
  sub: boolean,
  again: number,
): { found: Found | null; retry: () => void } {
  const [found, setFound] = useState<Found | null>(null);
  const [tries, setTries] = useState(0);
  const words = query.trim();
  const key = [words, within, sub].join("\n");
  useEffect(() => {
    if (!words) return;
    let current = true;
    const ask = () =>
      void commands.searchVault(words, within, sub).then(
        ({ hits, matches, more }) =>
          current &&
          setFound((had) => ({
            key,
            words,
            hits: had?.key === key ? settle(had.hits, hits, idOf, MOST_HITS) : hits,
            matches,
            more,
            failed: false,
          })),
        () => current && setFound({ key, words, hits: [], matches: [], more: false, failed: true }),
      );
    const wait = window.setTimeout(ask, duration("fast"));
    return () => {
      current = false;
      window.clearTimeout(wait);
    };
  }, [key, words, within, sub, again, tries]);
  if (!words && found) setFound(null);
  return { found: words ? found : null, retry: useCallback(() => setTries((n) => n + 1), []) };
}

/** Which titles are cut: only those need their words again on the line below. */
export function useCutTitles(list: RefObject<HTMLElement | null>, on: boolean) {
  useLayoutEffect(() => {
    const at = list.current;
    if (!at || !on) return;
    const measure = () =>
      at.querySelectorAll<HTMLElement>(".match-line.of-title").forEach((line) => {
        const title = line.closest("[role=row]")?.querySelector<HTMLElement>(".row-title");
        line.toggleAttribute("data-cut", !!title && title.scrollHeight > title.clientHeight + 1);
      });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(at);
    return () => watch.disconnect();
  });
}
