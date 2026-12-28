// Related (C12, D201, D223): what your vault has that belongs with this paper, each with why, so you link
// instead of forgetting. Up to five papers, findings and open leads. Link opens the type picker on the
// row, Not related folds it away. The app suggests; you decide every link (D41).

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  commands,
  type End,
  type Link,
  type LinkType,
  type RelatedItem,
  type Shown,
  type SuggestedIn,
} from "../bindings.gen";
import { count, day, isRetracted } from "../lib/format";
import { duration } from "../lib/dom";
import { findingRef, leadLine, typeOf, wordsFrom } from "../lib/links";
import { answered, keyOf, linkTo, readingLine, settle, whyWords } from "../lib/related";
import { closing, leaveRelated, leftRelated, useReading, useShell } from "../state";
import { RetractionBadge, RowLabels, StatusDot } from "./badges";
import { Empty } from "./feedback";
import { Section } from "./Frame";
import { Icon } from "./Icon";
import { LeadMark } from "./LeadView";
import { LinkSuggested } from "./LinkTo";
import { MetaLine } from "./PaperList";
import { useRowGrid } from "./rowGrid";
import { failure, undone } from "../lib/kept";

const MOST = 5;
/** On the screen this long, at least half of it, a suggestion counts as seen (D66). */
const SEEN = 1000;

export function RelatedSection({
  from,
  links,
  processed,
  reveal = 0,
  onOpen,
}: {
  /** This paper, as a link's end. */
  from: End;
  links: Link[];
  /** It was processed when it opened: the section waits, folded. */
  processed: boolean;
  /** Goes up when the hint at save opened the paper: it unfolds, and takes the focus. */
  reveal?: number;
  onOpen: (end: End) => void;
}) {
  const shell = useShell();
  const paper = from.id;
  const [items, setItems] = useState<RelatedItem[] | null>(() => leftRelated.get(paper) ?? null);
  /** Shown from before: the first answer may take away what's gone since. */
  const old = useRef(leftRelated.has(paper));
  const [failed, setFailed] = useState(false);
  /** Marked not related, and those among them still folding away. */
  const [aside, setAside] = useState<ReadonlySet<string>>(new Set());
  const [folding, setFolding] = useState<ReadonlySet<string>>(new Set());
  const [linking, setLinking] = useState<{
    item: RelatedItem;
    shown: Shown;
    at: { current: HTMLElement | null };
  } | null>(null);
  const context: SuggestedIn = reveal ? "OnSave" : "Processing";

  const load = useCallback(() => {
    let current = true;
    commands.related(paper).then(
      (found) => {
        if (!current) return;
        setFailed(false);
        const again = old.current;
        old.current = false;
        // Asked again, what's there keeps its place, answered or not; more joins the end.
        setItems((had) => {
          const before = had ?? [];
          if (again) return settle(before, found, (i) => keyOf(i.end), MOST);
          const known = new Set(before.map((i) => keyOf(i.end)));
          const more = found.filter((i) => !known.has(keyOf(i.end)));
          return [...before, ...more].slice(0, Math.max(MOST, before.length));
        });
      },
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [paper]);
  // Once when the paper opens, and again when the model has read the rest of the vault.
  const { reading, busy } = useReading();
  const wasBusy = useRef(false);
  useEffect(load, [load]);
  useEffect(() => {
    const done = wasBusy.current && !busy;
    wasBusy.current = busy;
    if (done) return load();
  }, [load, busy]);

  const all = (items ?? []).map((item, i) => {
    const key = keyOf(item.end);
    return { item, key, rank: i + 1, link: linkTo(item.end, paper, links) };
  });
  const rows = all.filter((r) => !aside.has(r.key) || folding.has(r.key));
  const open = all.filter((r) => !aside.has(r.key) && !r.link);
  const linked = all.filter((r) => r.link).length;
  const shownOf = (r: (typeof all)[number]): Shown => ({
    node: { kind: r.item.end.kind, id: r.item.end.id },
    rank: r.rank,
  });

  const setSide = (key: string, on: boolean) =>
    setAside((had) => {
      const next = new Set(had);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  const grid = useRowGrid({
    open: (key) => {
      const row = rows.find((r) => r.key === key);
      if (row) onOpen(row.item.end);
    },
  });
  const notRelated = (row: (typeof all)[number]) => {
    const { key } = row;
    grid.remove(key);
    setSide(key, true);
    setFolding((had) => new Set(had).add(key));
    window.setTimeout(
      () => setFolding((had) => new Set([...had].filter((k) => k !== key))),
      duration("base"),
    );
    void commands.dismissRelated(paper, context, shownOf(row)).then(
      () =>
        shell.toast({
          text: "Marked not related",
          action: {
            label: "Undo",
            undo: true,
            run: () => {
              setSide(key, false);
              return undone(() => commands.restoreRelated(paper, shownOf(row).node));
            },
          },
        }),
      (why: unknown) => {
        setSide(key, false);
        shell.toast(failure(why, "Couldn't mark it not related.", () => notRelated(row)));
      },
    );
  };

  // Which suggestions you've had on the screen, so only those count as left unanswered (D223).
  const seen = useRef(new Set<string>());
  const keys = rows.map((r) => r.key).join(" ");
  useEffect(() => {
    const at = grid.ref.current;
    if (!at || typeof IntersectionObserver === "undefined") return;
    const timers = new Map<Element, number>();
    const watch = new IntersectionObserver(
      (entries) =>
        entries.forEach(({ target, isIntersecting }) => {
          window.clearTimeout(timers.get(target));
          const { key } = (target as HTMLElement).dataset;
          if (isIntersecting && key)
            timers.set(
              target,
              window.setTimeout(() => seen.current.add(key), SEEN),
            );
        }),
      { root: at.closest(".paper-body"), threshold: 0.5 },
    );
    at.querySelectorAll("[role=row]").forEach((row) => watch.observe(row));
    return () => {
      watch.disconnect();
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [keys, grid.ref]);
  // Leaving the paper, or closing the window, logs them as ignored (D66).
  const unanswered = useRef<{
    context: SuggestedIn;
    shown: { key: string; shown: Shown }[];
    items: RelatedItem[];
  }>({ context, shown: [], items: [] });
  useEffect(() => {
    unanswered.current = {
      context,
      shown: open.map((r) => ({ key: r.key, shown: shownOf(r) })),
      items: open.map((r) => r.item),
    };
  });
  useEffect(() => {
    const tell = () => {
      const unsaid = unanswered.current.shown.filter((r) => seen.current.has(r.key));
      seen.current.clear();
      if (unsaid.length)
        void commands
          .ignoreRelated(
            paper,
            unanswered.current.context,
            unsaid.map((r) => r.shown),
          )
          .catch(() => {});
    };
    closing.add(tell);
    return () => {
      closing.delete(tell);
      tell();
      leaveRelated(paper, unanswered.current.items);
    };
  }, [paper]);

  // From the hint at save: in view, and the first suggestion has the focus.
  const root = useRef<HTMLDivElement>(null);
  const reached = useRef(0);
  useLayoutEffect(() => {
    if (!reveal || !(items || failed) || reached.current === reveal) return;
    reached.current = reveal;
    const section = root.current?.closest<HTMLElement>(".paper-section");
    section?.scrollIntoView?.({ block: "start" });
    (
      section?.querySelector<HTMLElement>("[role=row]") ??
      section?.querySelector<HTMLElement>(".section-toggle")
    )?.focus({ preventScroll: true });
  });

  // Suggestions that arrive while you're at work under them push nothing from under the pointer or
  // the caret: the paper scrolls by as much as they grew (D146).
  const said = readingLine(reading, "related");
  const before = useRef<{ items: RelatedItem[] | null; said: string | null; height: number }>({
    items: null,
    said: null,
    height: 0,
  });
  useLayoutEffect(() => {
    const section = root.current?.closest<HTMLElement>(".paper-section");
    const body = section?.closest<HTMLElement>(".paper-body");
    if (!section || !body) return;
    const { height } = section.getBoundingClientRect();
    const grew = height - before.current.height;
    const arrived = items !== before.current.items || said !== before.current.said;
    before.current = { items, said, height };
    if (!arrived || !grew) return;
    const below = (at: Element | null | undefined) =>
      !!at &&
      body.contains(at) &&
      !!(section.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_FOLLOWING) &&
      !section.contains(at);
    // Above the view, the browser keeps the place itself.
    const inView = section.getBoundingClientRect().bottom > body.getBoundingClientRect().top;
    if (
      inView &&
      (below([...body.querySelectorAll(":hover")].at(-1)) || below(document.activeElement))
    )
      body.scrollTop += grew;
  });

  // An answer takes its buttons away, and the last one takes the rows: the focus stays near (D220).
  const had = useRef<{ at: HTMLElement; key?: string } | null>(null);
  useLayoutEffect(() => {
    if (!had.current || had.current.at.isConnected) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    const { key } = had.current;
    had.current = null;
    const section = root.current?.closest(".paper-section");
    const row = [...(section?.querySelectorAll<HTMLElement>("[role=row]") ?? [])].find(
      (r) => r.dataset.key === key,
    );
    (row ?? section?.querySelector<HTMLElement>(".section-toggle"))?.focus({ preventScroll: true });
  });

  const line = said && <p className="reading-line">{said}</p>;
  return (
    <Section
      kind={processed ? "related-processed" : "related"}
      label="Related"
      count={open.length}
      closed={processed}
      open={reveal > 0}
      reveal={reveal}
    >
      <div
        ref={root}
        aria-busy={!items && !failed}
        onFocus={({ target }) => {
          const row = target.closest<HTMLElement>("[role=row]");
          had.current = { at: target as HTMLElement, key: row?.dataset.key };
        }}
      >
        <p className="sr-only" role="status">
          {items && open.length > 0 && `${count(open.length)} related in your vault`}
        </p>
        {!items && !failed && <Loading />}
        {!items && failed && (
          <Empty
            compact
            error
            icon="error"
            title="Couldn't look through your vault"
            actions={
              <button type="button" className="button secondary small" onClick={load}>
                Retry
              </button>
            }
          />
        )}
        {items?.length === 0 && (
          <Empty compact icon="no-results" title="Nothing related yet">
            {said ??
              "As your vault grows, earlier papers, findings and leads like this one will show here."}
          </Empty>
        )}
        {!!items?.length && !open.length && !folding.size && (
          <Empty compact icon="check" title="Nothing more to suggest">
            {answered(linked, all.length - linked)}
          </Empty>
        )}
        {(open.length > 0 || folding.size > 0) && (
          <>
            <div role="grid" aria-label="Related" className="related-rows" {...grid.props}>
              {rows.map((row) => (
                <RelatedRow
                  key={row.key}
                  id={row.key}
                  item={row.item}
                  link={row.link}
                  paper={paper}
                  leaving={folding.has(row.key)}
                  onOpen={() => onOpen(row.item.end)}
                  onLink={(button) =>
                    setLinking({ item: row.item, shown: shownOf(row), at: { current: button } })
                  }
                  onAside={() => notRelated(row)}
                />
              ))}
            </div>
            {line}
          </>
        )}
      </div>
      {linking && (
        <LinkSuggested
          anchor={linking.at}
          from={from}
          to={linking.item.end}
          onClose={() => setLinking(null)}
          onLink={(kind: LinkType, swap, note) =>
            commands.linkRelated(paper, context, linking.shown, kind, swap, note)
          }
        />
      )}
    </Section>
  );
}

function RelatedRow({
  id,
  item: { end, paper: row, lead, why },
  link,
  paper,
  leaving,
  onOpen,
  onLink,
  onAside,
}: {
  id: string;
  item: RelatedItem;
  /** The link you made to it: the row says so, and its actions are done. */
  link?: Link;
  paper: string;
  leaving: boolean;
  onOpen: () => void;
  onLink: (button: HTMLElement) => void;
  onAside: () => void;
}) {
  const { first, rest } = whyWords(why);
  const out = link?.from.id !== end.id;
  const resolved = !!link && end.kind === "Lead" && farOf(link, paper).resolved_by === link.id;
  return (
    <div
      role="row"
      data-key={id}
      tabIndex={-1}
      aria-label={
        end.kind === "Paper"
          ? undefined
          : `${end.kind === "Lead" ? `Lead, ${resolved ? "resolved" : "open"}` : "Finding"}: ${end.text}`
      }
      className={`paper-row related-row quiet-actions${end.kind === "Lead" ? " lead" : ""}${leaving ? " leaving" : ""}${resolved ? " resolved" : ""}`}
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest(".row-actions")) onOpen();
      }}
    >
      <div role="gridcell" className="row-main">
        <span className="row-mark">
          {end.kind === "Paper" ? (
            <StatusDot
              status={row?.status ?? end.status ?? "Inbox"}
              retracted={isRetracted(end.retraction)}
            />
          ) : end.kind === "Lead" ? (
            <LeadMark resolved={resolved} />
          ) : (
            <span className="finding-dot" />
          )}
        </span>
        <span className={`row-title${end.kind === "Paper" ? "" : " yours"}`}>
          {end.text || "Untitled"}
        </span>
        {end.kind === "Paper" && row && (
          <>
            <MetaLine authors={row.authors} journal={row.journal} year={row.year} />
            <span className="row-labels">
              <RowLabels labels={row.labels} />
            </span>
          </>
        )}
        {end.kind === "Finding" && (
          <span className="row-meta">
            <RetractionBadge value={end.retraction} />
            <span>
              {findingRef(end)}
              {row?.journal && (
                <>
                  <span className="meta-dot"> · </span>
                  {row.journal}
                </>
              )}
            </span>
          </span>
        )}
        {lead && (
          <span className="row-lines">
            <span className="caption">
              {resolved ? `Lead · resolved ${day(link.created_at)}` : leadLine(lead)}
            </span>
          </span>
        )}
        <span className="row-lines">
          {link ? (
            <span className={`related-linked${out ? "" : " back"}`}>
              <Icon name={typeOf(link.kind).icon} />
              Linked · {wordsFrom(link.kind, out)}
              {resolved && " · resolved this lead"}
            </span>
          ) : (
            <span className="related-why">
              <span className="stronger">{first}</span>
              {rest}
            </span>
          )}
        </span>
      </div>
      <div role="gridcell" className="row-actions">
        {!link && (
          <>
            <button
              type="button"
              className="button secondary small"
              onClick={(e) => onLink(e.currentTarget)}
            >
              Link
            </button>
            <button type="button" className="button quiet small" onClick={onAside}>
              Not related
            </button>
          </>
        )}
      </div>
    </div>
  );
}

const farOf = (link: Link, paper: string): End =>
  link.from.paper === paper || link.from.id === paper ? link.to : link.from;

/** Three still rows, no shimmer: the answer comes within a second. */
function Loading() {
  return (
    <div className="related-loading" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i}>
          <span />
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}
