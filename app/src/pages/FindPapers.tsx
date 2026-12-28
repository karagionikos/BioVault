// Find papers (S2, F-01, D122, D146, D160): a page of its own. Results stream in source by source
// and nothing moves under the pointer or the focus: rows keep their order of arrival, a later
// source's copy merges into its row in place, and a row under the pointer waits to grow until the
// pointer leaves it. A result opens in the paper view beside the list.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { manualFrom, savedToast, trashedToast } from "../adder";
import { SearchBox } from "../adding";
import {
  commands,
  events,
  type Match,
  type RecentSearch,
  type Source,
  type SourceRecord,
  type SearchUpdate,
  type StudyType,
  type Species,
} from "../bindings.gen";
import { InVault, StatusDot } from "../components/badges";
import { Empty, Notice, SkeletonRows } from "../components/feedback";
import { Icon, Spinner } from "../components/Icon";
import { PaperGrid, type Row } from "../components/PaperList";
import { LinkField } from "../components/Attachments";
import { PaperPanel } from "../components/PaperPanel";
import type { ViewTarget } from "../components/PaperView";
import { MenuButton, Popover, Tip } from "../components/overlays";
import { byKeyboard, duration } from "../lib/dom";
import { Switch, YearRange } from "../components/forms";
import { CompareDialog } from "../dialogs/CompareDialog";
import {
  allOffline,
  count,
  couldntReach,
  firstAuthorYear,
  list,
  fixAt,
  needsYou,
  scholarLink,
  searchedSources,
  shortDay,
  sourceNames,
  speciesWords,
  studyTypeWords,
  some,
} from "../lib/format";
import { address } from "../lib/links";
import {
  applyFilters,
  narrowed,
  noFilters,
  sourceCounts,
  yearError,
  type Filters,
} from "../lib/results";
import { shownStatus } from "../lib/processing";
import { searchesChanged, useMoments, useShell, useVault } from "../state";
import { kept } from "../lib/kept";

// Each search's number, chosen here before the core is asked, so its updates are known however
// fast they come: a search answered from the cache can report before the command returns.
let searchNumbers = 0;
/** The most results a search shows (D178). */
const LIMIT = 200;

type Current = {
  number: number;
  query: string;
  update: SearchUpdate | null;
  marks: (Match | null)[];
};
type Saving = "saving" | "saved" | "failed";

export function FindPapers({
  active,
  request,
  focusKey,
}: {
  active: boolean;
  /** A query from Home's box, run when it arrives. */
  request: { query: string; n: number } | null;
  focusKey: number;
}) {
  const shell = useShell();
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState<Current | null>(null);
  const [shown, setShown] = useState<SourceRecord[]>([]);
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [selected, setSelected] = useState<number | null>(null);
  const [view, setView] = useState<ViewTarget | null>(null);
  const [focusTitle, setFocusTitle] = useState(0);
  const [saving, setSaving] = useState<Record<number, Saving>>({});
  const [ownMarks, setOwnMarks] = useState<Record<number, Match>>({});
  /** "Add where you found it" under a result you just saved (D202): offered, asking, then its site. */
  const [foundAt, setFoundAt] = useState<Record<number, string>>({});
  /** The hint at save (D201): how many in your vault are related to a result you just saved. */
  const [related, setRelated] = useState<Record<number, number>>({});
  /** Goes up when that hint opens the paper, at its Related. */
  const [toRelated, setToRelated] = useState({ on: false, n: 0 });
  const [compare, setCompare] = useState<{
    index: number;
    mine: SourceRecord;
    vault?: string;
  } | null>(null);
  const [recent, setRecent] = useState<RecentSearch[]>([]);
  const [waiting, setWaiting] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const number = useRef(0);
  const hovered = useRef<number | null>(null);
  const latest = useRef<SourceRecord[]>([]);
  const seen = useRef(0);
  const arrival = useRef<number[]>([]);

  // A marked paper may be processed, deleted or restored after the search marked it: read while
  // the page shows a mark, and again when you come back to it.
  const moments = useMoments();
  const marked = active && (Object.keys(ownMarks).length > 0 || !!current?.marks.some(Boolean));
  const refreshMarks = useCallback(() => {
    if (!marked) return;
    void commands.vault().then((papers) => {
      const statuses = new Map(papers.map((p) => [p.id, p.status]));
      const now = (m: Match | null) => {
        if (m?.same !== "Yes") return m;
        const status = statuses.get(m.id);
        return { ...m, status: status ?? m.status, deleted: !status };
      };
      setCurrent((c) => c && { ...c, marks: c.marks.map(now) });
      setOwnMarks((own) =>
        Object.fromEntries(Object.entries(own).map(([i, m]) => [i, now(m) as Match])),
      );
    });
  }, [marked]);
  useVault(refreshMarks);

  const loadRecent = useCallback(() => void commands.recentSearches().then(setRecent), []);
  // Settings can clear it, and bring it back (D236).
  useEffect(() => {
    loadRecent();
    searchesChanged.add(loadRecent);
    return () => void searchesChanged.delete(loadRecent);
  }, [loadRecent]);
  useEffect(() => {
    if (active) input.current?.focus();
  }, [active, focusKey]);

  // Each update replaces the rows, except one under the pointer, which waits (D146).
  // shortcut: D146 also holds a row while it's on screen; only the pointer holds it here. Add an
  // IntersectionObserver if rows growing in view turn out to bother people (the usability test).
  useEffect(() => {
    const off = events.searchEvent.listen(({ payload }) => {
      if (payload.search !== number.current) return;
      const results = payload.update.results;
      latest.current = results;
      setShown((before) =>
        results.map((r, i) => (i === hovered.current && before[i] ? before[i] : r)),
      );
      setCurrent((c) =>
        c && c.number === payload.search
          ? { ...c, update: payload.update, marks: payload.marks }
          : c,
      );
      const done = !payload.update.pending.length;
      if (done && allOffline(payload.update.failed) && payload.update.failed.length === 3)
        shell.reportOffline(true);
      else if (done && payload.update.results.length) shell.reportOffline(false);
      if (done) loadRecent();
    });
    return () => void off.then((unlisten) => unlisten());
  }, [shell, loadRecent]);

  // Clearing the box (its × or Esc) ends the search and brings back recent searches (D178).
  const clear = () => {
    setQuery("");
    setCurrent(null);
    setShown([]);
    setFilters(noFilters);
    setSelected(null);
    setView(null);
    setSaving({});
    setFoundAt({});
    setRelated({});
    setOwnMarks({});
    setWaiting(false);
    loadRecent();
  };

  // A new search: the page starts over at once, and the effect below asks the core.
  const [ask, setAsk] = useState<{ query: string; number: number } | null>(null);
  /** The filters apply to the next search (S2); a recent search runs with them cleared. */
  const run = (q: string, clearFilters = false) => {
    const n = ++searchNumbers;
    setQuery(q);
    if (clearFilters) setFilters(noFilters);
    setSelected(null);
    setView(null);
    setSaving({});
    setFoundAt({});
    setRelated({});
    setOwnMarks({});
    setShown([]);
    // From now on an older search's events are ignored.
    setCurrent({ number: n, query: q, update: null, marks: [] });
    // Offline, a search waits and runs by itself when the connection returns (D145).
    setWaiting(!navigator.onLine);
    if (navigator.onLine) setAsk({ query: q, number: n });
  };
  // Declared before the effect that asks the core, so the number is set before any update comes.
  useEffect(() => {
    number.current = current?.number ?? 0;
  });
  useEffect(() => {
    if (!ask) return;
    latest.current = [];
    seen.current = 0;
    arrival.current = [];
    void commands.search(ask.query, ask.number);
  }, [ask]);

  // A query from Home's box, taken in as it arrives (React's pattern for state that follows a prop).
  const [taken, setTaken] = useState(request);
  if (request !== taken) {
    setTaken(request);
    if (request) run(request.query);
  }
  const waitingFor = waiting ? current?.query : null;
  useEffect(() => {
    if (!waitingFor) return;
    const back = () => run(waitingFor);
    window.addEventListener("online", back, { once: true });
    return () => window.removeEventListener("online", back);
  });

  const update = current?.update ?? null;
  // Load more stops at the 200 best matches (D178): the sources rank their best first.
  const results = shown.length > LIMIT ? shown.slice(0, LIMIT) : shown;
  const capped = shown.length >= LIMIT;
  /** A paper whose moment waits while you type still reads Inbox here too (D184). */
  const marks = (i: number) => {
    const m = ownMarks[i] ?? current?.marks[i] ?? null;
    return m && { ...m, status: shownStatus(m.status, moments.held.has(m.id)) };
  };
  const visible = useMemo(() => applyFilters(results, filters), [results, filters]);
  const { bySource, overlap } = sourceCounts(results);
  const pending = update?.pending ?? (current && !waiting ? searchedSources : []);
  const failed = update?.failed ?? [];
  const done = !!update && !update.pending.length;

  const open = (index: number, how: "click" | "enter" | "keys") => {
    const record = results[index];
    if (!record) return;
    const mark = marks(index);
    setSelected(index);
    setToRelated((r) => ({ ...r, on: false }));
    setView(
      mark && mark.same === "Yes" && !mark.deleted
        ? { kind: "paper", id: mark.id }
        : { kind: "preview", record, match: mark },
    );
    if (how !== "keys") setFocusTitle((n) => n + 1);
  };

  /** `joined`: it became one with a paper you had, so there's no save to undo. */
  const finishSave = (index: number, saved: Promise<string>, joined = false, inPanel = false) =>
    saved.then(
      (id) => {
        // The same toasts as adding by identifier, so every save can be undone (D178).
        if (joined) shell.toast({ text: "Joined with the paper in your vault", icon: "check" });
        else
          savedToast(shell, id, "Saved to the Inbox", () => {
            setSaving((s) => ({ ...s, [index]: undefined as unknown as Saving }));
            setOwnMarks((m) => ({
              ...m,
              [index]: { id, same: "Yes", status: "Inbox", deleted: true },
            }));
            if (selected === index)
              setView({ kind: "preview", record: results[index], match: null });
          });
        setSaving((s) => ({ ...s, [index]: "saved" }));
        // Its line comes whole, once your vault has answered (within a second), so nothing moves.
        const search = number.current;
        const offer = (n: number) => {
          if (search !== number.current) return;
          setRelated((r) => ({ ...r, [index]: n }));
          setFoundAt((f) => ({ ...f, [index]: "offer" }));
        };
        if (!joined)
          void commands.related(id).then(
            (found) => offer(found.length),
            () => offer(0),
          );
        setOwnMarks((m) => ({
          ...m,
          [index]: { id, same: "Yes", status: "Inbox", deleted: false },
        }));
        window.setTimeout(
          () => setSaving((s) => ({ ...s, [index]: undefined as unknown as Saving })),
          duration("toast"),
        );
        if (selected === index) setView({ kind: "paper", id });
        // Its button is gone: from the keyboard, the paper's title is next to Process.
        if (inPanel && byKeyboard()) setFocusTitle((n) => n + 1);
      },
      () => setSaving((s) => ({ ...s, [index]: "failed" })),
    );

  // Saving: a look-alike in the result, or a likely match in your vault, asks first (D142).
  const save = async (index: number, inPanel = false) => {
    const record = results[index];
    if (record.likely.length) return setCompare({ index, mine: record.likely[0] });
    const found = await commands.check(record).catch(() => null);
    if (found && found.same === "Likely") {
      const mine = await commands.paper(found.id);
      return setCompare({ index, mine: mine.record, vault: found.id });
    }
    if (found && !found.deleted) {
      // Added since the search marked it: it opens, as adding by identifier does (D147).
      setOwnMarks((m) => ({ ...m, [index]: found }));
      setSelected(index);
      setView({ kind: "paper", id: found.id });
      setFocusTitle((n) => n + 1);
      return shell.toast({ text: "Already in your vault" });
    }
    setSaving((s) => ({ ...s, [index]: "saving" }));
    void finishSave(index, commands.saveResult(record, false), false, inPanel);
  };

  /** A row's Save (S, secondary), or the paper view's (M, primary: the view's first verb). */
  const saveButton = (index: number, inPanel = false) => {
    const state = saving[index];
    if (state === "saved")
      return (
        <span className="saved">
          <Icon name="check" />
          Saved
        </span>
      );
    if (state === "failed")
      return (
        <span className="save-failed">
          Couldn't save ·{" "}
          <button type="button" className="text-button" onClick={() => void save(index)}>
            Retry
          </button>
        </span>
      );
    return (
      <button
        type="button"
        className={inPanel ? "button primary" : "button secondary small"}
        disabled={state === "saving"}
        onClick={() => void save(index, inPanel)}
      >
        {state === "saving" ? <Spinner /> : <Icon name="add" />}
        {state === "saving" ? "Saving…" : "Save"}
      </button>
    );
  };

  const rows: Row[] = visible.map(({ record, index }) => {
    const mark = marks(index);
    const have = mark && mark.same === "Yes" && !mark.deleted;
    // Its place in the batch it arrived with, fixed once seen: the row enters once (D146).
    const enter = (arrival.current[index] ??= Math.max(0, index - seen.current));
    return {
      key: `r${index}`,
      title: record.title,
      authors: record.authors.map((a) => a.name),
      journal: record.journal,
      year: record.year,
      labels: record.labels,
      mark: have ? <StatusDot status={mark.status} /> : null,
      always: true,
      before: have ? <InVault status={mark.status} /> : undefined,
      lines: (
        <>
          {record.likely.length > 0 && (
            <span className="look-alike">
              <Icon name="copy" />
              May be the same as <strong>{firstAuthorYear(record.likely[0])}</strong>: same title,
              first author and year, and no identifier to tell them apart ·{" "}
              <button
                type="button"
                className="text-button"
                onClick={() => setCompare({ index, mine: record.likely[0] })}
              >
                Compare
              </button>
            </span>
          )}
          <span className="sources-line">
            {[...new Set(record.sources)].map((s) => sourceNames[s]).join(" · ")}
          </span>
          {have && foundAt[index] === "asking" && (
            // Its keys and clicks are the field's, not the row's.
            <div
              className="found-at"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <LinkField
                help="The page where you heard of it: a thread, a podcast's page. It's kept with the paper, as an attachment."
                onAdd={async (url) => {
                  await commands.attachLink({ kind: "Paper", id: mark.id }, url, true);
                  setFoundAt((f) => ({ ...f, [index]: address(url).site }));
                }}
                onCancel={() => setFoundAt((f) => ({ ...f, [index]: "offer" }))}
              />
            </div>
          )}
          {have && (related[index] > 0 || foundAt[index] === "offer") && (
            <span className="row-offers">
              {related[index] > 0 && (
                <button
                  type="button"
                  className="quiet-link"
                  onClick={(e) => {
                    e.stopPropagation();
                    setRelated((r) => ({ ...r, [index]: 0 }));
                    setSelected(index);
                    setView({ kind: "paper", id: mark.id });
                    setToRelated((r) => ({ on: true, n: r.n + 1 }));
                  }}
                >
                  <Icon name="link-related" />
                  {count(related[index])} related in your vault
                </button>
              )}
              {foundAt[index] === "offer" && (
                <button
                  type="button"
                  className="quiet-link"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFoundAt((f) => ({ ...f, [index]: "asking" }));
                  }}
                >
                  <Icon name="attachment" />
                  Add where you found it
                </button>
              )}
            </span>
          )}
          {have && foundAt[index] && !["asking", "offer"].includes(foundAt[index]) && (
            <span className="caption">Found via {foundAt[index]}</span>
          )}
        </>
      ),
      enter,
      // "Saved" with its check for 5 s first (C5), then the row offers Open.
      actions:
        have && saving[index] !== "saved" ? (
          <button
            type="button"
            className="button secondary small"
            onClick={() => open(index, "click")}
          >
            Open
          </button>
        ) : (
          saveButton(index)
        ),
    };
  });
  useEffect(() => {
    seen.current = results.length;
  });

  const retry = (source: Source) => current && void commands.searchRetry(current.number, source);
  const more = () => current && void commands.searchMore(current.number);
  const scholar = () => current && void commands.openLink(scholarLink(current.query));
  const needs = failed.map((f) => ({ f, fix: needsYou(f) })).filter((x) => x.fix);
  const unreachable = failed.filter((f) => !needsYou(f));
  const everyoneFailed = done && failed.length === 3 && !results.length;
  const others = (source: Source) =>
    list(
      searchedSources
        .filter((s) => s !== source && !failed.some((f) => f.source === s))
        .map((s) => sourceNames[s]),
    );
  const moreToLoad = update?.pages.some(
    (p) => p.more && !failed.some((f) => f.source === p.source),
  );
  const yearProblem = yearError(filters.from, filters.to);
  const answered = 3 - pending.length;
  // The open result's row; filtered out, no row is selected and the grid keeps its Tab stop.
  const selectedRow = selected === null ? -1 : visible.findIndex((v) => v.index === selected);

  return (
    <main
      className="page-main"
      hidden={!active}
      data-region="main"
      onKeyDown={(e) => {
        // Esc closes the paper view once nothing above it is open (D140).
        if (e.key === "Escape" && !e.defaultPrevented && view) {
          e.preventDefault();
          setView(null);
          document.querySelector<HTMLElement>(".page-list [role=row][aria-selected=true]")?.focus();
        }
      }}
    >
      <div className="page-column">
        <header className="page-header">
          <h1 className="page-title">Find papers</h1>
          {done && results.length > 0 && <span className="count">{count(results.length)}</span>}
          <div className="page-actions">
            <button type="button" className="button quiet" disabled={!current} onClick={scholar}>
              <Icon name="open-external" />
              Open in Google Scholar
            </button>
          </div>
        </header>
        <SearchBox
          inputRef={input}
          value={query}
          onChange={setQuery}
          onSearch={run}
          onClear={clear}
          placeholder="Search PubMed, Europe PMC and OpenAlex"
          onByHand={(id) => shell.go("inbox", { manual: manualFrom(id) })}
        />
        {!waiting && (
          <FilterBar
            idle={!current}
            filters={filters}
            setFilters={setFilters}
            bySource={bySource}
            total={results.length}
            pending={pending}
            failed={failed.map((f) => f.source)}
            yearProblem={yearProblem}
          />
        )}
        <p className="sr-only" role="status" aria-live="polite">
          {current &&
            !waiting &&
            (done
              ? answeredWords(results.length, 3 - failed.length)
              : `${answered} of 3 sources answered`)}
        </p>
        {/* Above the list, which is a card of its own rows (S2, S3). */}
        {current && !waiting && (
          <>
            {!done && results.length > 0 && (
              <p className="partial-line">
                {count(results.length)} so far · still searching{" "}
                {list(pending.map((s) => sourceNames[s]))}
              </p>
            )}
            {done && overlap > 0 && (
              // Was the All chip's tooltip (D178).
              <p className="partial-line">
                {count(results.length)} papers · {count(overlap)} found by more than one source
              </p>
            )}
            {needs.map(({ f, fix }) => (
              <Notice
                key={`fix-${f.source}`}
                tone="warning"
                actions={
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => shell.openSettings(fixAt(f.source))}
                  >
                    Sources and keys
                  </button>
                }
              >
                {fix}.
              </Notice>
            ))}
            {!everyoneFailed &&
              unreachable.map((f) => (
                <Notice
                  key={`reach-${f.source}`}
                  tone="warning"
                  actions={
                    <button
                      type="button"
                      className="button secondary small"
                      onClick={() => retry(f.source)}
                    >
                      Retry
                    </button>
                  }
                >
                  {couldntReach(f.source)}.
                  {results.length > 0 && ` Results from ${others(f.source)} are below.`}
                </Notice>
              ))}
          </>
        )}
      </div>
      <div className="page-split">
        <div className="page-list">
          {!current && <Before recent={recent} onRun={(q) => run(q, true)} onChange={loadRecent} />}
          {waiting && (
            <Empty
              icon="offline"
              title="You're offline"
              actions={
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => current && run(current.query)}
                >
                  Retry
                </button>
              }
            >
              Your vault works. Searching waits for the internet.
            </Empty>
          )}
          {current && !waiting && (
            <>
              {!update && <SkeletonRows />}
              {everyoneFailed &&
                (allOffline(failed) ? (
                  // Windows may say it's online with no internet behind it (a router down, a
                  // hotel's login page): then no "online" signal ever comes, so Retry is here.
                  <Empty
                    icon="offline"
                    title="You're offline"
                    actions={
                      <button type="button" className="button secondary" onClick={more}>
                        Retry
                      </button>
                    }
                  >
                    Your vault works. Searching waits for the internet.
                  </Empty>
                ) : (
                  <Empty
                    icon="error"
                    error
                    title="Couldn't reach the sources"
                    actions={
                      <>
                        <button type="button" className="button primary" onClick={more}>
                          Retry
                        </button>
                        <button type="button" className="button secondary" onClick={scholar}>
                          Open in Google Scholar
                        </button>
                      </>
                    }
                  >
                    Couldn't reach PubMed, Europe PMC or OpenAlex. Your vault still works.
                  </Empty>
                ))}
              {done && !results.length && !failed.length && (
                <Empty
                  icon="no-results"
                  title={`No papers found for “${current?.query ?? ""}”`}
                  actions={
                    <button type="button" className="button secondary" onClick={scholar}>
                      Open in Google Scholar
                    </button>
                  }
                >
                  Try fewer words, or look in Google Scholar.
                </Empty>
              )}
              {results.length > 0 && !visible.length && (
                <Empty
                  icon="filter"
                  title="No results match your filters"
                  actions={
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => setFilters(noFilters)}
                    >
                      Clear filters
                    </button>
                  }
                >
                  All {count(results.length)} results are hidden by {chosenFilters(filters)}.
                </Empty>
              )}
              {visible.length > 0 && (
                <PaperGrid
                  label="Results"
                  rows={rows}
                  selected={selectedRow < 0 ? null : selectedRow}
                  panelOpen={!!view}
                  onSelect={(i) => open(visible[i].index, "keys")}
                  onOpen={(i, how) => open(visible[i].index, how)}
                  onPointer={(i) => {
                    const left = hovered.current;
                    hovered.current = i === null ? null : visible[i].index;
                    if (left !== null && left !== hovered.current && latest.current[left])
                      setShown((s) => s.map((r, j) => (j === left ? latest.current[j] : r)));
                  }}
                />
              )}
              {done && visible.length > 0 && (
                <div className="list-end">
                  {capped ? (
                    <p className="caption-line">
                      That's the {count(LIMIT)} best matches. Narrow your search to see others.
                    </p>
                  ) : moreToLoad ? (
                    <button
                      type="button"
                      className="button secondary"
                      onClick={more}
                      disabled={!!pending.length}
                    >
                      {pending.length ? <Spinner /> : null}
                      Load 25 more
                    </button>
                  ) : (
                    <p className="caption-line">
                      That's everything the sources found · {some(results.length, "paper")}
                    </p>
                  )}
                </div>
              )}
              {!done &&
                results.length > 0 &&
                pending.length > 0 &&
                update &&
                update.pages.length > 0 && (
                  <div className="list-end">
                    <Spinner />
                  </div>
                )}
            </>
          )}
        </div>
        {view && (
          <PaperPanel
            // A hand-entered paper's details are edited on the Inbox page.
            editing={null}
            onEditing={(paper) => paper && shell.go("inbox", { paper: paper.id, edit: paper })}
            target={view}
            focusKey={focusTitle}
            related={toRelated.on ? toRelated.n : 0}
            onClose={() => {
              setView(null);
              const row = document.querySelector<HTMLElement>(
                `.page-list [role=row][aria-selected=true]`,
              );
              row?.focus();
            }}
            save={
              view.kind === "preview" && selected !== null ? saveButton(selected, true) : undefined
            }
            onDeleted={(id) => {
              setView(null);
              document
                .querySelector<HTMLElement>(".page-list [role=row][aria-selected=true]")
                ?.focus();
              trashedToast(shell, id, () => {
                setView({ kind: "paper", id });
                setFocusTitle((n) => n + 1);
              });
            }}
          />
        )}
      </div>
      {compare && (
        <CompareDialog
          left={compare.mine}
          right={results[compare.index]}
          leftLabel={compare.vault ? "In your vault" : "Look-alike"}
          rightLabel="This result"
          onCancel={() => setCompare(null)}
          onDifferent={() => {
            const { index } = compare;
            setCompare(null);
            setSaving((s) => ({ ...s, [index]: "saving" }));
            void finishSave(index, commands.saveResult(results[index], false));
          }}
          onSame={() => {
            const { index, vault } = compare;
            setCompare(null);
            setSaving((s) => ({ ...s, [index]: "saving" }));
            const record = results[index];
            void finishSave(
              index,
              vault
                ? commands.joinResult(vault, record).then(() => vault)
                : commands.saveResult(record, true),
              !!vault,
            );
          }}
        />
      )}
    </main>
  );
}

/** Before a query: your recent searches, with the tip under them; before your first, the tip alone (D146). */
function Before({
  recent,
  onRun,
  onChange,
}: {
  recent: RecentSearch[];
  onRun: (q: string) => void;
  onChange: () => void;
}) {
  const tip =
    "Type a topic or a question. To add a paper you already know, paste its DOI, PMID or PMCID.";
  if (!recent.length)
    return (
      <Empty icon="find-papers" title="Search PubMed, Europe PMC and OpenAlex at once">
        {tip}
      </Empty>
    );
  return (
    <section className="recent" aria-label="Recent searches">
      <div className="recent-header">
        <h2 className="section-label">Recent searches</h2>
        <button
          type="button"
          className="button quiet small"
          onClick={() =>
            void kept(() => commands.clearSearches(), "Couldn't clear your search history.").then(
              onChange,
            )
          }
        >
          Clear
        </button>
      </div>
      <ul>
        {recent.map((r) => (
          <li key={r.query} className="recent-row">
            <button
              type="button"
              className="recent-query"
              aria-label={`Search again: ${r.query}`}
              onClick={() => onRun(r.query)}
            >
              <Icon name="search" />
              <span className="recent-words">{r.query}</span>
              <span className="recent-meta">
                {count(r.count)} {r.count === 1 ? "result" : "results"} · {shortDay(r.at)}
              </span>
            </button>
            <Tip text="Remove this search">
              <button
                type="button"
                className="button quiet icon-only small remove"
                aria-label={`Remove this search: ${r.query}`}
                onClick={() =>
                  void kept(
                    () => commands.forgetSearch(r.query),
                    "Couldn't remove the search.",
                  ).then(onChange)
                }
              >
                <Icon name="close" />
              </button>
            </Tip>
          </li>
        ))}
      </ul>
      <p className="tip">
        <Icon name="info" />
        {tip}
      </p>
    </section>
  );
}

/** "All sources answered, 67 papers from 3 sources", and without the start when one failed (Progress). */
const answeredWords = (papers: number, sources: number) =>
  `${sources === 3 ? "All sources answered, " : ""}${some(papers, "paper")} from ${some(sources, "source")}`;

/** "the year, study type and species you chose", or "your filters" with a switch on (EmptyState). */
function chosenFilters(f: Filters): string {
  const named = [
    f.from || f.to ? "year" : null,
    f.studyTypes.length ? "study type" : null,
    f.species.length ? "species" : null,
  ].filter((x): x is string => !!x);
  return named.length && !f.peerReviewedOnly && !f.hideRetracted
    ? `the ${list(named)} you chose`
    : "your filters";
}

/**
 * The filter bar (C3, D146): the source chips with their counts and states, then year, study type,
 * species, peer-reviewed only and hide retracted. Under 400 wide the chips become a Select.
 */
function FilterBar({
  idle,
  filters,
  setFilters,
  bySource,
  total,
  pending,
  failed,
  yearProblem,
}: {
  /** Before a query: no counts on the segments (FindPapersFilterBar). */
  idle: boolean;
  filters: Filters;
  setFilters: (f: Filters) => void;
  bySource: Record<Source, number>;
  total: number;
  pending: Source[];
  failed: Source[];
  yearProblem: string | null;
}) {
  const set = (patch: Partial<Filters>) => setFilters({ ...filters, ...patch });
  const chips: (Source | "All")[] = ["All", ...searchedSources];
  const chipCount = (c: Source | "All") => (c === "All" ? total : bySource[c]);
  const chipLabel = (c: Source | "All") => (c === "All" ? "All" : sourceNames[c]);
  const toggle = <T,>(all: T[], v: T) =>
    all.includes(v) ? all.filter((x) => x !== v) : [...all, v];
  // In a column under 560 all but the sources fold behind one button (D264): the same fields, each
  // under its label.
  const fold = useRef<HTMLButtonElement>(null);
  const [folded, setFolded] = useState(false);
  const on = [
    filters.from || filters.to,
    filters.studyTypes.length,
    filters.species.length,
    filters.peerReviewedOnly,
    filters.hideRetracted,
  ].filter(Boolean).length;
  const chosen = (name: string, n: number, form: boolean) =>
    n ? `${name} · ${n}` : form ? "Any" : name;
  const row = (name: string, form: boolean, field: ReactNode) =>
    form ? (
      <div className="form-row">
        <span className="form-label">{name}</span>
        {field}
      </div>
    ) : (
      field
    );
  const fields = (form: boolean) => (
    <>
      {row(
        "Year",
        form,
        <YearRange
          label={!form}
          from={filters.from}
          to={filters.to}
          invalid={!!yearProblem}
          onChange={set}
        />,
      )}
      {row(
        "Study type",
        form,
        <MenuButton
          label="Study type"
          text={chosen("Study type", filters.studyTypes.length, form)}
          className={`button select field-select wide${filters.studyTypes.length ? " chosen" : ""}`}
          trailing="chevron-down"
          align="start"
          items={(Object.keys(studyTypeWords) as StudyType[]).map((t) => ({
            label: studyTypeWords[t],
            checked: filters.studyTypes.includes(t),
            stay: true,
            onSelect: () => set({ studyTypes: toggle(filters.studyTypes, t) }),
          }))}
        />,
      )}
      {row(
        "Species",
        form,
        <MenuButton
          label="Species"
          text={chosen("Species", filters.species.length, form)}
          className={`button select field-select${filters.species.length ? " chosen" : ""}`}
          trailing="chevron-down"
          align="start"
          items={(Object.keys(speciesWords) as Species[]).map((t) => ({
            label: speciesWords[t],
            checked: filters.species.includes(t),
            stay: true,
            onSelect: () => set({ species: toggle(filters.species, t) }),
          }))}
        />,
      )}
      <Switch
        label="Peer-reviewed only"
        checked={filters.peerReviewedOnly}
        onChange={(on) => set({ peerReviewedOnly: on })}
      />
      <Switch
        label="Hide retracted"
        checked={filters.hideRetracted}
        onChange={(on) => set({ hideRetracted: on })}
      />
      {narrowed(filters) && (
        <button
          type="button"
          className="button quiet small"
          onClick={() => setFilters({ ...noFilters, source: filters.source })}
        >
          Clear all
        </button>
      )}
      {yearProblem && (
        <p className="form-note error year-message" role="alert">
          <Icon name="error" />
          {yearProblem}
        </p>
      )}
    </>
  );
  return (
    <div className="filter-bar">
      <div className="segmented" role="radiogroup" aria-label="Sources">
        {chips.map((c) => {
          const state =
            c === "All" ? null : pending.includes(c) ? (
              <Spinner label="Searching" />
            ) : failed.includes(c) ? (
              <Icon name="warning" label="Failed" />
            ) : null;
          const chip = (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={filters.source === c}
              className="segment"
              onClick={() => set({ source: c })}
            >
              {chipLabel(c)}
              {state ?? (idle ? null : <span className="count">{count(chipCount(c))}</span>)}
            </button>
          );
          return chip;
        })}
      </div>
      <MenuButton
        label="Sources"
        text={
          idle
            ? chipLabel(filters.source)
            : `${chipLabel(filters.source)} · ${count(chipCount(filters.source))}`
        }
        className="button select field-select sources-select"
        trailing="chevron-down"
        align="start"
        items={chips.map((c) => ({
          label: idle ? chipLabel(c) : `${chipLabel(c)} · ${count(chipCount(c))}`,
          checked: filters.source === c,
          onSelect: () => set({ source: c }),
        }))}
      />
      <div className="filters-inline">{fields(false)}</div>
      <button
        ref={fold}
        type="button"
        className={`button secondary filters-fold${on ? " on" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={folded}
        onClick={() => setFolded(!folded)}
      >
        <Icon name="filter" />
        {on ? `Filters · ${count(on)}` : "Filters"}
      </button>
      {folded && (
        <Popover label="Filters" anchor={fold} align="end" onClose={() => setFolded(false)}>
          <div className="filters-form">{fields(true)}</div>
        </Popover>
      )}
    </div>
  );
}
