// The list pane (S8, D123, D140, D173, D186): the Vault, every paper newest saved first, and
// Categories, the tree; opening a category shows its sub-categories, then its papers and theirs. From
// step 1.6 its field finds papers, findings and leads by words or by meaning (D211). Before step 1.7 it opens over Home's dotted ground (D111). A paper opens in the paper
// view on the right, and the pane stays.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { trashedToast } from "../adder";
import {
  commands,
  type CategoryNode,
  type Lead,
  type Paper,
  type PaperRow,
  type Species,
  type StudyType,
  type VaultHit,
} from "../bindings.gen";
import { CategoryChip, CutName, MiniLabel } from "../components/categories";
import { Empty } from "../components/feedback";
import { Icon } from "../components/Icon";
import { MenuButton, Popover, Tip, type MenuItem } from "../components/overlays";
import { PaperGrid, type Row } from "../components/PaperList";
import { PaperPanel } from "../components/PaperPanel";
import { RowMore } from "../components/PaperView";
import { idOf, MOST_HITS, useCutTitles, useVaultSearch } from "../components/searching";
import { Marked, MatchLine, VaultField } from "../components/VaultSearch";
import { LeadMark } from "../components/LeadView";
import { deleteLead, leadMenu, reopen, type LeadAsk } from "../components/leads";
import { RetractionBadge, StatusDot, Unverified } from "../components/badges";
import { Switch, YearRange } from "../components/forms";
import { count, isRetracted, speciesWords, studyTypeWords } from "../lib/format";
import {
  buildTree,
  byName,
  findingsWord,
  flatten,
  nameProblem,
  pathOf,
  pathText,
  shownStatus,
  sortWords,
  subTree,
  type Sort,
  type TreeNode,
} from "../lib/processing";
import { leadLine, linksWord, resolver } from "../lib/links";
import { readDone, readingLine } from "../lib/related";
import { yearError } from "../lib/results";
import {
  afterLeaving,
  useFocusAfterDelete,
  useMoments,
  useReading,
  useShell,
  useVault,
  type Page,
  type Then,
} from "../state";

type Filters = {
  status: "all" | "inbox" | "processed";
  study: StudyType[];
  species: Species[];
  peer: boolean;
  from: string;
  to: string;
  category: string | null;
  sub: boolean;
};
const none: Filters = {
  status: "all",
  study: [],
  species: [],
  peer: false,
  from: "",
  to: "",
  category: null,
  sub: true,
};

/** The orders of a list; a search's own is its best match first. */
type Order = Sort | "best";
const orderWords: Record<Order, string> = { ...sortWords, best: "best match first" };

/** What the pane has open: a paper, at the finding a search found, or a lead. */
type Opened = { kind: "paper" | "lead"; id: string; finding?: string | null; ask?: LeadAsk };

export function ListPane({
  view,
  request,
  onClose,
}: {
  view: Extract<Page, "vault" | "categories">;
  request: Then | null;
  onClose: () => void;
}) {
  const shell = useShell();
  const moments = useMoments();
  const [papers, setPapers] = useState<PaperRow[]>([]);
  const [nodes, setNodes] = useState<CategoryNode[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  /** The category last opened: selected in the tree when you come back (D173). */
  const [last, setLast] = useState<string | null>(null);
  if (open && open !== last) setLast(open);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [opened, setOpened] = useState<Opened | null>(null);
  const paper = opened?.kind === "paper" ? opened.id : null;
  const setPaper = (id: string | null) => setOpened(id ? { kind: "paper", id } : null);
  /** The open paper, entered by hand, whose details are being edited (D150). */
  const [editing, setEditing] = useState<Paper | null>(null);
  const [focusTitle, setFocusTitle] = useState(0);
  const [filters, setFilters] = useState<Filters>(none);
  const [sort, setSort] = useState<Sort>("saved");
  const [query, setQuery] = useState("");
  /** How the results are sorted: a new search starts at its best match. */
  const [hitOrder, setHitOrder] = useState<Order>("best");
  const field = useRef<HTMLInputElement>(null);
  const [toField, setToField] = useState(0);
  const reached = useRef(0);
  const [renaming, setRenaming] = useState<string | null>(null);
  // Opening a category replaces what had the focus: its title takes it.
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (open) heading.current?.focus();
  }, [open]);
  const [changed, setChanged] = useState(0);
  const load = useCallback(() => {
    void commands.vault().then(setPapers);
    void commands.categories().then(setNodes);
    setChanged((n) => n + 1);
  }, []);
  useVault(load);

  const search = (words: string) => {
    setQuery(words);
    if (!words.trim()) setHitOrder("best");
  };
  // Home's words come with the focus, so you can go on typing (D211): once the vault is loaded, and its
  // field with it.
  useEffect(() => {
    if (toField === reached.current || !field.current) return;
    reached.current = toField;
    field.current.focus();
  });

  // A chip opens its category here; a restored category's Rename renames its row (D181).
  const [taken, setTaken] = useState<Then | null>(null);
  const asked = request !== taken && (request?.category || request?.search);
  if (request !== taken) {
    setTaken(request);
    if (request?.category) setOpen(request.category);
    if (request?.rename) {
      setOpen(null);
      setRenaming(request.rename);
    }
    if (request?.search) {
      setOpen(null);
      setFilters(none);
      search(request.search);
      setToField((n) => n + 1);
    }
  }
  // Each view starts at its top.
  const [shownView, setShownView] = useState(view);
  if (view !== shownView) {
    setShownView(view);
    if (!asked) {
      setOpen(null);
      search("");
    }
    setFilters(none);
  }
  // So does each category: its field is empty.
  const [shownOpen, setShownOpen] = useState(open);
  if (open !== shownOpen) {
    setShownOpen(open);
    if (open) search("");
  }

  const category = open ? (nodes.find((n) => n.id === open) ?? null) : null;
  const inView = category
    ? filters.sub
      ? subTree(category.id, nodes)
      : new Set([category.id])
    : null;
  const pick = filters.category
    ? filters.sub
      ? subTree(filters.category, nodes)
      : new Set([filters.category])
    : null;
  const years = yearError(filters.from, filters.to) ? { from: "", to: "" } : filters;
  const passes = (p: PaperRow) => {
    if (inView && !p.categories.some((c) => inView.has(c))) return false;
    if (pick && !p.categories.some((c) => pick.has(c))) return false;
    const status = shownStatus(p.status, moments.held.has(p.id));
    if (filters.status === "inbox" && status !== "Inbox") return false;
    if (filters.status === "processed" && status !== "Processed") return false;
    if (filters.study.length && !filters.study.includes(p.labels.study_type)) return false;
    if (filters.species.length && !filters.species.includes(p.labels.species)) return false;
    if (filters.peer && p.labels.peer_review !== "peer_reviewed") return false;
    if (years.from && (p.year ?? 0) < Number(years.from)) return false;
    if (years.to && (p.year ?? 9999) > Number(years.to)) return false;
    return true;
  };
  const filtered =
    filters.status !== "all" ||
    filters.study.length + filters.species.length > 0 ||
    filters.peer ||
    !!filters.from ||
    !!filters.to ||
    !!filters.category;

  // Search (D211): what your words find takes the list's place, once it has answered.
  const { reading, busy } = useReading();
  const { found, retry } = useVaultSearch(
    query,
    open ?? filters.category,
    filters.sub,
    changed + (busy ? 0 : 1),
  );
  // Under a search's caption, how far the vault has been read (D223). The line stays while that
  // search does, so the rows under it never move up when the reading ends.
  const reads = found && !found.failed ? readingLine(reading, "search") : null;
  const [told, setTold] = useState<string | null>(null);
  if (reads && found && told !== found.key) setTold(found.key);
  const line = reads ?? (found && told === found.key && reading?.model ? readDone : null);
  const order: Order = found ? hitOrder : sort;
  type Item = { id: string; paper?: PaperRow; lead?: Lead; hit?: VaultHit };
  const saved = (i: Item) => i.paper?.saved_at ?? i.lead?.noted_at ?? 0;
  const inOrder = (items: Item[]) =>
    order === "best"
      ? items
      : [...items].sort((a, b) =>
          order === "title"
            ? byName(a.paper?.title ?? a.lead!.text, b.paper?.title ?? b.lead!.text)
            : order === "year"
              ? (b.paper?.year ?? 0) - (a.paper?.year ?? 0)
              : saved(b) - saved(a),
        );
  const items = inOrder(
    found
      ? found.hits
          .map((hit) => ({
            id: idOf(hit),
            paper: hit.paper ?? undefined,
            lead: hit.lead ?? undefined,
            hit,
          }))
          // A lead has no labels, so any filter leaves it out.
          .filter((i) => (i.paper ? passes(i.paper) : !filtered && !category))
      : papers.filter(passes).map((p) => ({ id: p.id, paper: p })),
  );
  const body = useRef<HTMLDivElement>(null);
  useCutTitles(body, !!found);

  const edit = (p: Paper) =>
    afterLeaving(() => {
      setPaper(p.id);
      setEditing(p);
    });
  const focusAfterDelete = useFocusAfterDelete(".list-pane", items);
  const leadDeleted = (id: string) => {
    if (id === opened?.id) setOpened(null);
    focusAfterDelete(id);
    deleteLead(shell, id, () => {
      setOpened({ kind: "lead", id });
      setFocusTitle((n) => n + 1);
    });
  };
  const askLead = (id: string, what: "link" | "edit") =>
    afterLeaving(() => {
      setEditing(null);
      setOpened((o) => ({ kind: "lead", id, ask: { what, n: (o?.ask?.n ?? 0) + 1 } }));
    });
  const deleted = (id: string) => {
    if (id === paper) setPaper(null);
    focusAfterDelete(id);
    trashedToast(shell, id, () => {
      setPaper(id);
      setFocusTitle((n) => n + 1);
    });
  };

  const leadRow = (l: Lead, hit: VaultHit): Row => ({
    key: l.id,
    title: l.text,
    marked: <Marked pieces={hit.title} />,
    lead: { resolved: l.state === "Resolved" },
    authors: [],
    mark: <LeadMark resolved={l.state === "Resolved"} />,
    lines: (
      <>
        <span className="caption">
          {leadLine(l, true)}
          <RetractionBadge value={resolver(l)?.retraction} />
        </span>
        <MatchLine hit={hit} />
      </>
    ),
    actions: (
      <MenuButton
        label="More"
        icon="more"
        className="button quiet icon-only small"
        items={leadMenu(l, {
          link: () => askLead(l.id, "link"),
          edit: () => askLead(l.id, "edit"),
          reopen: () => reopen(shell, l.id),
          delete: () => leadDeleted(l.id),
        })}
      />
    ),
  });
  const paperRow = (p: PaperRow, hit?: VaultHit): Row => {
    const status = shownStatus(p.status, moments.held.has(p.id));
    return {
      key: p.id,
      title: p.title,
      marked: hit?.title.length ? <Marked pieces={hit.title} /> : undefined,
      authors: p.authors,
      journal: p.journal,
      year: p.year,
      labels: p.labels,
      mark: (
        <span
          className={moments.played.has(p.id) && status === "Processed" ? "filling" : undefined}
        >
          <StatusDot status={status} retracted={isRetracted(p.labels.retraction)} />
        </span>
      ),
      before: p.details_verified ? undefined : <Unverified />,
      lines:
        p.categories.length || p.findings || p.links || hit ? (
          <>
            {(p.categories.length > 0 || p.findings > 0 || p.links > 0) && (
              <span className="vault-line">
                {p.categories.map((c) => (
                  <CategoryChip key={c} id={c} nodes={nodes} />
                ))}
                {(p.findings > 0 || p.links > 0) && (
                  <span className="caption">
                    {[p.findings && findingsWord(p.findings), p.links && linksWord(p.links)]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </span>
            )}
            {hit && <MatchLine hit={hit} />}
          </>
        ) : undefined,
      actions: <RowMore id={p.id} onEdit={edit} onDeleted={deleted} />,
    };
  };
  const rows = items.map((i) =>
    i.lead && i.hit ? leadRow(i.lead, i.hit) : paperRow(i.paper!, i.hit),
  );
  const selected = opened ? rows.findIndex((r) => r.key === opened.id) : -1;
  const openRow = (i: number, how: "click" | "enter" | "keys") => {
    const r = rows[i];
    if (!r) return;
    afterLeaving(() => {
      setOpened({ kind: r.lead ? "lead" : "paper", id: r.key, finding: items[i].hit?.finding });
      setEditing(null);
      if (how !== "keys") setFocusTitle((n) => n + 1);
    });
  };

  const closePaper = () => {
    setPaper(null);
    document.querySelector<HTMLElement>('.list-pane [role=row][aria-selected="true"]')?.focus();
  };

  const parent = category?.parent ? nodes.find((n) => n.id === category.parent) : null;
  const subs = category
    ? nodes.filter((n) => n.parent === category.id).sort((a, b) => byName(a.name, b.name))
    : [];
  const title = view === "vault" ? "Vault" : category ? category.name : "Categories";
  const words = query.trim();
  const toRow = () => {
    // The rows of the words before these are about to go.
    if (words && found?.words !== words) return;
    const at =
      document.querySelector<HTMLElement>('.list-pane [role=row][tabindex="0"]') ??
      document.querySelector<HTMLElement>(".list-pane .sub-row") ??
      heading.current;
    at?.focus();
  };
  const everywhere = (look: "quiet" | "secondary") => (
    <button
      type="button"
      className={`button ${look} small`}
      onClick={() => shell.go("vault", { search: words })}
    >
      <Icon name="search" />
      <span className="cut">Search all of your vault for “{words}”</span>
    </button>
  );
  const total = view === "vault" ? papers.length : category ? category.count : nodes.length;

  const bar = (
    <FilterBar
      filters={filters}
      setFilters={setFilters}
      order={order}
      setOrder={(o) => (found ? setHitOrder(o) : o !== "best" && setSort(o))}
      nodes={nodes}
      inCategory={!!category}
      caption={
        <Caption
          // Nothing found, or not asked: the empty state says so (S8).
          shown={found && !found.hits.length ? null : rows.length}
          order={order}
          results={!!found}
          within={found && category ? category.name : null}
          reading={line}
        />
      }
      searching={!!found}
      bare={subs.length > 0 && !found}
      field={
        <VaultField
          field={field}
          value={query}
          label={category ? `Search ${category.name}` : "Search your vault"}
          onChange={search}
          onLeave={toRow}
        />
      }
    />
  );
  // Home's words open the pane: the whole vault doesn't flash by before their results.
  const coming = !!words && !found && request?.search === query;
  const list = coming ? null : found?.failed ? (
    <Empty
      compact
      error
      icon="error"
      title="Couldn't search your vault"
      actions={
        <button type="button" className="button secondary small" onClick={retry}>
          Retry
        </button>
      }
    />
  ) : rows.length > 0 ? (
    <PaperGrid
      label={found ? "Results" : title}
      rows={rows}
      selected={selected < 0 ? null : selected}
      panelOpen={!!opened}
      onSelect={(i) => openRow(i, "keys")}
      onOpen={openRow}
      onAbove={() =>
        (
          [...document.querySelectorAll<HTMLElement>(".list-pane .sub-row")].at(-1) ?? field.current
        )?.focus()
      }
      onKey={(i, key) => {
        const { lead } = items[i];
        if (!lead || (key !== "F2" && key !== "Delete")) return false;
        if (key === "F2") askLead(lead.id, "edit");
        else leadDeleted(lead.id);
        return true;
      }}
      end={
        found &&
        (found.more || category) && (
          <div className="list-end">
            {found.more && (
              <p className="caption-line">
                That's the {count(MOST_HITS)} best matches. Narrow your search to see others.
              </p>
            )}
            {category && everywhere("quiet")}
          </div>
        )
      }
    />
  ) : found && !found.hits.length ? (
    <Empty
      compact
      icon="no-results"
      title={`Nothing in ${category ? category.name : "your vault"} matches “${found.words}”`}
      actions={
        category ? (
          everywhere("secondary")
        ) : (
          <button
            type="button"
            className="button secondary small"
            onClick={() => shell.go("find", { query: words })}
          >
            <Icon name="find-papers" />
            Find papers
          </button>
        )
      }
    >
      {category
        ? "It may be filed somewhere else."
        : "Search PubMed, Europe PMC and OpenAlex for it instead."}
    </Empty>
  ) : filtered ? (
    <Empty
      compact
      icon="filter"
      title="No papers match these filters"
      actions={
        <button
          type="button"
          className="button secondary small"
          onClick={() => setFilters({ ...none, sub: filters.sub })}
        >
          Clear all
        </button>
      }
    >
      Clear a filter, or all of them.
    </Empty>
  ) : category ? (
    <Empty compact icon="categories" title={`Nothing in ${category.name} yet`}>
      Papers you file under {category.name} while processing show up here.
    </Empty>
  ) : (
    <Empty
      compact
      icon="vault"
      title="Your vault is empty"
      actions={
        <button type="button" className="button secondary small" onClick={() => shell.go("find")}>
          <Icon name="find-papers" />
          Find papers
        </button>
      }
    >
      Find papers, or paste a DOI with +.
    </Empty>
  );

  return (
    <div
      className="list-view"
      onKeyDown={(e) => {
        // The paper first, from wherever the focus is, then the list (D140).
        if (e.key !== "Escape" || e.defaultPrevented) return;
        e.preventDefault();
        if (opened) closePaper();
        else onClose();
      }}
    >
      <section
        className="list-pane"
        aria-label={title}
        data-region="pane"
        onKeyDown={(e) => {
          if (
            e.key === "Backspace" &&
            category &&
            !(e.target as HTMLElement).closest("input,textarea")
          ) {
            e.preventDefault();
            setOpen(category.parent);
          }
        }}
      >
        <header className="list-header">
          {category && (
            <button
              type="button"
              className="text-button back-link"
              onClick={() => setOpen(category.parent)}
            >
              <Icon name="back" />
              {parent ? parent.name : "Categories"}
            </button>
          )}
          <div className="list-title-row">
            <h2 className="list-title" tabIndex={-1} ref={heading}>
              {title}
            </h2>
            <span className="count">{count(total)}</span>
            {view === "categories" && !category && (
              <Tip text="New category">
                <button
                  type="button"
                  className="button quiet icon-only"
                  aria-label="New category"
                  onClick={() => setRenaming("new")}
                >
                  <Icon name="add" />
                </button>
              </Tip>
            )}
            <Tip text="Close the list" keys={["Esc"]}>
              <button
                type="button"
                className="button quiet icon-only"
                aria-label="Close the list"
                onClick={onClose}
              >
                <Icon name="close" />
              </button>
            </Tip>
          </div>
        </header>
        {view === "categories" && !category ? (
          <CategoryTree
            nodes={nodes}
            selected={last}
            closed={closed}
            setClosed={setClosed}
            renaming={renaming}
            setRenaming={setRenaming}
            onOpen={(id) => setOpen(id)}
          />
        ) : (
          <>
            {/* An empty vault or category has nothing to filter: no bar (S8's empty states). */}
            {(category ? category.count > 0 : papers.length > 0) && bar}
            <p className="sr-only" role="status">
              {found && !found.failed && `${count(rows.length)} ${resultsWord(rows.length)}`}
            </p>
            <div className="list-body" ref={body}>
              {category && subs.length > 0 && !found && (
                <div className="sub-categories">
                  <MiniLabel>Sub-categories</MiniLabel>
                  <ul>
                    {subs.map((s) => (
                      <li key={s.id}>
                        <button
                          type="button"
                          className="sub-row"
                          onClick={() => setOpen(s.id)}
                          onKeyDown={(e) => {
                            const all = [
                              ...(e.currentTarget
                                .closest("ul")
                                ?.querySelectorAll<HTMLElement>(".sub-row") ?? []),
                            ];
                            const i = all.indexOf(e.currentTarget);
                            if (e.key === "ArrowDown") {
                              e.preventDefault();
                              (
                                all[i + 1] ??
                                e.currentTarget
                                  .closest(".list-body")
                                  ?.querySelector<HTMLElement>('[role=row][tabindex="0"]')
                              )?.focus();
                            } else if (e.key === "ArrowUp") {
                              e.preventDefault();
                              (all[i - 1] ?? field.current)?.focus();
                            }
                          }}
                        >
                          <Icon name="chevron-right" />
                          <CutName text={s.name} path={pathText(pathOf(s.id, nodes))} />
                          <span className="count">{count(s.count)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="vault-filters bare-caption">
                    <Caption shown={rows.length} order={order} />
                  </div>
                </div>
              )}
              {list}
            </div>
          </>
        )}
      </section>
      {opened && (
        <PaperPanel
          editing={editing}
          onEditing={setEditing}
          target={
            opened.kind === "lead"
              ? { kind: "lead", id: opened.id, ask: opened.ask }
              : { kind: "paper", id: opened.id }
          }
          finding={opened.finding}
          onLeadDeleted={leadDeleted}
          focusKey={focusTitle}
          onClose={closePaper}
          onDeleted={deleted}
          onOpenCategory={(id) => {
            shell.go("categories", { category: id });
          }}
        />
      )}
    </div>
  );
}

const resultsWord = (n: number) => (n === 1 ? "result" : "results");

/**
 * "66 papers · newest saved first": what the list shows, in its order; a search's "3 results in
 * Recovery · best match first", and under it how far the vault has been read for meaning (D223).
 */
function Caption({
  shown,
  order,
  results,
  within,
  reading,
}: {
  shown: number | null;
  order: Order;
  results?: boolean;
  within?: string | null;
  reading?: string | null;
}) {
  const what = results ? resultsWord(shown ?? 0) : shown === 1 ? "paper" : "papers";
  if (shown === null && !reading) return <div className="vault-caption" />;
  return (
    <p className="caption-line vault-caption">
      {shown !== null &&
        `${count(shown)} ${what}${within ? ` in ${within}` : ""} · ${orderWords[order]}`}
      {reading && <span className="reading-line">{reading}</span>}
    </p>
  );
}

/** The search row, Filters and Sort (VaultFilterBar). */
function FilterBar({
  filters,
  setFilters,
  order,
  setOrder,
  nodes,
  inCategory,
  caption,
  searching,
  field,
  bare,
}: {
  filters: Filters;
  setFilters: (f: Filters) => void;
  order: Order;
  setOrder: (o: Order) => void;
  nodes: CategoryNode[];
  inCategory: boolean;
  caption: ReactNode;
  /** The list is a search's results: Sort starts at Best match. */
  searching: boolean;
  field: ReactNode;
  /** A category with sub-categories: its caption line comes after them, with the hairline. */
  bare?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const applied: { label: string; clear: () => void }[] = [];
  if (filters.status !== "all")
    applied.push({
      label: filters.status === "inbox" ? "Inbox" : "Processed",
      clear: () => setFilters({ ...filters, status: "all" }),
    });
  filters.study.forEach((s) =>
    applied.push({
      label: studyTypeWords[s],
      clear: () => setFilters({ ...filters, study: filters.study.filter((x) => x !== s) }),
    }),
  );
  filters.species.forEach((s) =>
    applied.push({
      label: speciesWords[s],
      clear: () => setFilters({ ...filters, species: filters.species.filter((x) => x !== s) }),
    }),
  );
  if (filters.peer)
    applied.push({
      label: "Peer-reviewed only",
      clear: () => setFilters({ ...filters, peer: false }),
    });
  const { from, to } = filters;
  const yearProblem = yearError(from, to);
  if ((from || to) && !yearProblem)
    applied.push({
      label: from && to ? `${from}–${to}` : from ? `From ${from}` : `Up to ${to}`,
      clear: () => setFilters({ ...filters, from: "", to: "" }),
    });
  if (filters.category)
    applied.push({
      label: nodes.find((n) => n.id === filters.category)?.name ?? "Category",
      clear: () => setFilters({ ...filters, category: null }),
    });
  const studies = Object.keys(studyTypeWords).filter((k) => k !== "unknown") as StudyType[];
  const species = Object.keys(speciesWords).filter((k) => k !== "unknown") as Species[];
  const tree = flatten(buildTree(nodes));
  const orders: Order[] = searching
    ? ["best", "saved", "year", "title"]
    : ["saved", "year", "title"];
  const names = { best: "Best match", saved: "Saved date", year: "Year", title: "Title" };
  const sortItems: MenuItem[] = orders.map((o) => ({
    label: names[o],
    checked: order === o,
    onSelect: () => setOrder(o),
  }));
  return (
    <div className={`vault-filters${bare ? " bare" : ""}`}>
      <div className="vault-search-row">
        {field}
        <MenuButton
          label={`Sort: ${orderWords[order]}`}
          icon="sort"
          className="button quiet icon-only small"
          items={sortItems}
        />
      </div>
      <div className="vault-filter-row">
        <button
          ref={button}
          type="button"
          className="button secondary small"
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => setOpen(!open)}
        >
          <Icon name="filter" />
          {applied.length ? `Filters · ${applied.length}` : "Filters"}
        </button>
      </div>
      {applied.length > 0 && (
        <div className="applied-filters">
          {applied.map((a) => (
            <span key={a.label} className="filter-chip">
              {a.label}
              <button type="button" aria-label={`Remove filter: ${a.label}`} onClick={a.clear}>
                <Icon name="close" />
              </button>
            </span>
          ))}
          <button
            type="button"
            className="button quiet small"
            onClick={() => setFilters({ ...none, sub: filters.sub })}
          >
            Clear all
          </button>
        </div>
      )}
      {!bare && caption}
      {open && (
        <Popover label="Filters" anchor={button} onClose={() => setOpen(false)}>
          <div className="filters-form">
            {/* VaultFilterBar's order: Category with Include sub-categories, Status, Study type,
                Species, Year, Peer-reviewed only. In a category's list the list is the category. */}
            {!inCategory && (
              <div className="form-row">
                <label className="form-label" htmlFor="filter-category">
                  Category
                </label>
                <select
                  id="filter-category"
                  className="select-field"
                  value={filters.category ?? ""}
                  onChange={(e) => setFilters({ ...filters, category: e.target.value || null })}
                >
                  <option value="">Any</option>
                  {tree.map((n) => (
                    <option key={n.id} value={n.id}>
                      {" ".repeat(n.depth)}
                      {n.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={filters.sub}
                onChange={(e) => setFilters({ ...filters, sub: e.target.checked })}
              />
              Include sub-categories
            </label>
            <div className="form-row">
              <span className="form-label">Status</span>
              <div className="segmented" role="radiogroup" aria-label="Status">
                {(["all", "inbox", "processed"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={filters.status === s}
                    className={`segment${filters.status === s ? " checked" : ""}`}
                    onClick={() => setFilters({ ...filters, status: s })}
                  >
                    {s === "all" ? "All" : s === "inbox" ? "Inbox" : "Processed"}
                  </button>
                ))}
              </div>
            </div>
            <MultiSelect
              label="Study type"
              words={studyTypeWords}
              keys={studies}
              chosen={filters.study}
              onChange={(study) => setFilters({ ...filters, study })}
            />
            <MultiSelect
              label="Species"
              words={speciesWords}
              keys={species}
              chosen={filters.species}
              onChange={(sp) => setFilters({ ...filters, species: sp })}
            />
            <div className="form-row">
              <span className="form-label">Year</span>
              <YearRange
                from={filters.from}
                to={filters.to}
                invalid={!!yearProblem}
                onChange={(years) => setFilters({ ...filters, ...years })}
              />
            </div>
            {yearProblem && (
              <p className="form-note error" role="alert">
                <Icon name="error" />
                {yearProblem}
              </p>
            )}
            <Switch
              label="Peer-reviewed only"
              checked={filters.peer}
              onChange={(peer) => setFilters({ ...filters, peer })}
            />
          </div>
        </Popover>
      )}
    </div>
  );
}

function MultiSelect<K extends string>({
  label,
  words,
  keys,
  chosen,
  onChange,
}: {
  label: string;
  words: Record<K, string>;
  keys: K[];
  chosen: K[];
  onChange: (k: K[]) => void;
}) {
  return (
    <div className="form-row">
      <span className="form-label">{label}</span>
      <MenuButton
        label={label}
        text={chosen.length ? chosen.map((k) => words[k]).join(", ") : "Any"}
        trailing="chevron-down"
        className={`button select field-select wide${chosen.length ? " chosen" : ""}`}
        items={keys.map((k) => ({
          label: words[k],
          checked: chosen.includes(k),
          stay: true,
          onSelect: () =>
            onChange(chosen.includes(k) ? chosen.filter((x) => x !== k) : [...chosen, k]),
        }))}
      />
    </div>
  );
}

/**
 * The category tree (C8, D173, D174, D181, D182): alphabetical, indented with a guide line per
 * level; the WAI-ARIA tree's keys; F2 renames, Del deletes (to Trash, never asking), Move to… or a
 * drag moves; Enter or a click opens a category's list.
 */
function CategoryTree({
  nodes,
  selected,
  closed,
  setClosed,
  renaming,
  setRenaming,
  onOpen,
}: {
  nodes: CategoryNode[];
  selected: string | null;
  /** The categories you closed, kept while the pane is open. */
  closed: Set<string>;
  setClosed: React.Dispatch<React.SetStateAction<Set<string>>>;
  /** A row being renamed, "new" for a new top-level category, or `new:<parent>`. */
  renaming: string | null;
  setRenaming: (r: string | null) => void;
  onOpen: (id: string) => void;
}) {
  const shell = useShell();
  const tree = useMemo(() => buildTree(nodes), [nodes]);
  // The row that is the tree's Tab stop, and takes the focus each time `n` grows: at once, or when
  // a new category's row arrives. Coming back from a category, its row does (D173).
  const [focus, setFocused] = useState({ id: selected, n: selected && !renaming ? 1 : 0 });
  const setFocus = (id: string) => setFocused((f) => ({ id, n: f.n + 1 }));
  const focused = useRef(0);
  const [moving, setMoving] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const moveAnchor = useRef<HTMLElement | null>(null);
  const typed = useRef({ text: "", at: 0 });
  const openSet = new Set(nodes.map((n) => n.id).filter((id) => !closed.has(id)));
  const rows = flatten(tree, openSet);

  useLayoutEffect(() => {
    if (focus.n === focused.current) return;
    const row = root.current?.querySelector<HTMLElement>(`[data-id="${focus.id}"]`);
    if (!row) return;
    focused.current = focus.n;
    row.focus();
  });
  const stop = rows.some((r) => r.id === focus.id) ? focus.id : rows[0]?.id;

  const del = (n: TreeNode) => {
    const gone = subTree(n.id, nodes);
    const at = rows.findIndex((r) => r.id === n.id);
    const next = rows.slice(at).find((r) => !gone.has(r.id)) ?? rows[at - 1];
    void commands.deleteCategory(n.id).then((d) => {
      if (next) setFocus(next.id);
      const subs = d.categories - 1;
      let text =
        subs > 0
          ? `Moved ${n.name} and its ${subs} ${subs === 1 ? "sub-category" : "sub-categories"} to Trash`
          : `Moved ${n.name} to Trash`;
      if (d.papers_back > 0)
        text += `. ${d.papers_back} ${d.papers_back === 1 ? "paper is" : "papers are"} back in the Inbox.`;
      shell.toast({
        text,
        action: {
          label: "Undo",
          undo: true,
          run: () =>
            void commands.restoreCategory(n.id).then((r) => {
              setFocus(n.id);
              if (r.renamed)
                shell.toast({
                  text: `Restored ${r.name} as “${r.renamed}”: there's already a ${r.name} here.`,
                  action: {
                    label: "Rename",
                    run: () => shell.go("categories", { rename: n.id }),
                  },
                });
            }),
        },
      });
    });
  };
  const menu = (n: TreeNode): MenuItem[] => [
    { label: "New sub-category", icon: "add", onSelect: () => setRenaming(`new:${n.id}`) },
    { label: "Rename", icon: "edit", keys: "F2", onSelect: () => setRenaming(n.id) },
    {
      label: "Move to…",
      icon: "categories",
      onSelect: () => {
        moveAnchor.current =
          root.current?.querySelector<HTMLElement>(`[data-id="${n.id}"]`) ?? null;
        setMoving(n.id);
      },
    },
    {
      label: "Delete",
      icon: "delete",
      keys: "Del",
      danger: true,
      separatorBefore: true,
      onSelect: () => del(n),
    },
  ];

  const keys = (n: TreeNode) => (e: KeyboardEvent<HTMLElement>) => {
    // The row's own keys: not its name field's, nor its More's and that menu's.
    if ((e.target as HTMLElement).closest("input, .tree-more, .menu")) return;
    const i = rows.findIndex((r) => r.id === n.id);
    const isOpen = n.children.length > 0 && !closed.has(n.id);
    const toggle = (on: boolean) =>
      setClosed((c) => {
        const next = new Set(c);
        if (on) next.delete(n.id);
        else next.add(n.id);
        return next;
      });
    const go: Record<string, () => void> = {
      ArrowDown: () => rows[i + 1] && setFocus(rows[i + 1].id),
      ArrowUp: () => rows[i - 1] && setFocus(rows[i - 1].id),
      Home: () => setFocus(rows[0].id),
      End: () => setFocus(rows[rows.length - 1].id),
      ArrowRight: () =>
        n.children.length ? (isOpen ? setFocus(n.children[0].id) : toggle(true)) : undefined,
      ArrowLeft: () => (isOpen ? toggle(false) : n.parent && setFocus(n.parent)),
      Enter: () => onOpen(n.id),
      F2: () => setRenaming(n.id),
      Delete: () => del(n),
    };
    if (go[e.key]) {
      e.preventDefault();
      go[e.key]();
    } else if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.altKey) {
      // Type-ahead: the next name that starts with the letters typed.
      const now = Date.now();
      typed.current = {
        text: (now - typed.current.at < 700 ? typed.current.text : "") + e.key.toLowerCase(),
        at: now,
      };
      const order = [...rows.slice(i + 1), ...rows.slice(0, i + 1)];
      const hit = order.find((r) => r.name.toLowerCase().startsWith(typed.current.text));
      if (hit) setFocus(hit.id);
    }
  };

  /** "Moved Sleep to Health · Undo" (D174). */
  const sayMoved = (id: string, to: string | null) => {
    const from = nodes.find((n) => n.id === id);
    const place = to ? nodes.find((n) => n.id === to)?.name : "the top level";
    shell.toast({
      text: `Moved ${from?.name} to ${place}`,
      action: {
        label: "Undo",
        undo: true,
        run: () => void commands.moveCategory(id, from?.parent ?? null),
      },
    });
  };
  const refused = (target: string) => !!drag && subTree(drag, nodes).has(target);
  const dropOn = (target: string | null) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const id = drag;
    setDrag(null);
    if (!id || (target && refused(target))) return;
    if (nodes.find((n) => n.id === id)?.parent === target) return; // it's there already
    void commands.moveCategory(id, target).then(
      () => sayMoved(id, target),
      (e: unknown) =>
        shell.toast({
          text: typeof e === "string" ? e : "Couldn't move it. Nothing changed.",
          icon: "error",
        }),
    );
  };

  const named = (row: string | null) => {
    setRenaming(null);
    if (row) setFocus(row);
  };

  if (!nodes.length && !renaming)
    return (
      <div className="tree-empty">
        <Empty
          compact
          icon="categories"
          title="No categories yet"
          actions={
            <button
              type="button"
              className="button secondary small"
              onClick={() => setRenaming("new")}
            >
              New category
            </button>
          }
        >
          Categories come from processing papers: pick a suggestion or type a name. You can also add
          one here.
        </Empty>
      </div>
    );

  return (
    <div
      ref={root}
      className="category-tree"
      role="tree"
      aria-label="Categories"
      onDragOver={(e) => e.preventDefault()}
      onDrop={dropOn(null)}
    >
      {renaming === "new" && <NameRow parent={null} depth={0} nodes={nodes} onDone={named} />}
      {rows.map((n, i) => {
        const isOpen = n.children.length > 0 && !closed.has(n.id);
        const level = rows.filter((r, j) => j < i && r.parent === n.parent).length;
        return (
          <div key={n.id}>
            <div
              role="treeitem"
              data-id={n.id}
              aria-level={n.depth + 1}
              aria-expanded={n.children.length ? isOpen : undefined}
              aria-selected={selected === n.id}
              aria-posinset={level + 1}
              aria-label={`${n.name}, ${count(n.count)} ${n.count === 1 ? "paper" : "papers"}`}
              tabIndex={stop === n.id ? 0 : -1}
              className={`tree-row${n.depth ? " child" : ""}${selected === n.id ? " selected" : ""}${over === n.id && !refused(n.id) ? " drop" : ""}`}
              style={{ "--depth": n.depth } as React.CSSProperties}
              draggable={renaming !== n.id}
              onDragStart={() => setDrag(n.id)}
              onDragEnd={() => {
                setDrag(null);
                setOver(null);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setOver(n.id);
                e.dataTransfer.dropEffect = refused(n.id) ? "none" : "move";
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.stopPropagation();
                dropOn(n.id)(e);
              }}
              onFocus={(e) =>
                e.target === e.currentTarget && setFocused((f) => ({ id: n.id, n: f.n }))
              }
              // A right-click, Shift F10 or the Menu key.
              onContextMenu={(e) => {
                if (!e.currentTarget.contains(e.target as Node)) return;
                e.preventDefault();
                e.currentTarget.querySelector<HTMLElement>(".tree-more button")?.click();
              }}
              onClick={(e) => {
                if ((e.target as HTMLElement).closest(".tree-more, .tree-twisty, input")) return;
                onOpen(n.id);
              }}
              onKeyDown={keys(n)}
            >
              {Array.from({ length: n.depth }, (_, d) => (
                <span key={d} className="tree-guide" style={{ "--at": d } as React.CSSProperties} />
              ))}
              {n.children.length ? (
                <button
                  type="button"
                  tabIndex={-1}
                  className="tree-twisty"
                  aria-hidden="true"
                  onClick={() =>
                    setClosed((c) => {
                      const next = new Set(c);
                      if (isOpen) next.add(n.id);
                      else next.delete(n.id);
                      return next;
                    })
                  }
                >
                  <Icon name={isOpen ? "chevron-down" : "chevron-right"} />
                </button>
              ) : (
                <span className="tree-twisty" />
              )}
              {renaming === n.id ? (
                <NameRow parent={n.parent} depth={-1} nodes={nodes} self={n} onDone={named} />
              ) : (
                <CutName
                  text={n.name}
                  path={pathText(pathOf(n.id, nodes))}
                  say={over === n.id && refused(n.id) ? cantMove(drag, nodes) : undefined}
                  className="tree-name"
                />
              )}
              <span className="count">{count(n.count)}</span>
              <span className="tree-more">
                <MenuButton
                  label={`More: ${n.name}`}
                  icon="more"
                  className="button quiet icon-only small"
                  items={menu(n)}
                />
              </span>
            </div>
            {renaming === `new:${n.id}` && (
              <NameRow parent={n.id} depth={n.depth + 1} nodes={nodes} onDone={named} />
            )}
          </div>
        );
      })}
      {moving && (
        <MoveTo
          id={moving}
          nodes={nodes}
          anchor={moveAnchor}
          onClose={() => setMoving(null)}
          onMoved={(to) => {
            sayMoved(moving, to);
            setMoving(null);
            setFocus(moving);
          }}
        />
      )}
    </div>
  );
}

const cantMove = (id: string | null, nodes: CategoryNode[]) =>
  `Can't move ${nodes.find((n) => n.id === id)?.name} into its own sub-category`;

/** A name in place (C8): rename a row, or name a new category. Enter or leaving saves; Esc cancels. */
function NameRow({
  parent,
  depth,
  nodes,
  self,
  onDone,
}: {
  parent: string | null;
  /** -1: inside an existing row (rename). */
  depth: number;
  nodes: CategoryNode[];
  self?: CategoryNode;
  /** `row`: the row the focus goes to after Enter or Esc; none when you left for somewhere else. */
  onDone: (row: string | null) => void;
}) {
  const [name, setName] = useState(self?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);
  const save = (stay: boolean) => {
    if (done.current) return;
    if (!self && !name.trim()) return onDone(stay ? parent : null);
    const issue = nameProblem(name, parent, nodes, self?.id);
    if (issue) return setError(issue);
    done.current = true;
    const run = self
      ? commands.renameCategory(self.id, name.trim())
      : commands.createCategory(name.trim(), parent);
    void run.then(
      (made) => onDone(stay ? (self?.id ?? made) : null),
      (e: unknown) => {
        done.current = false;
        setError(typeof e === "string" ? e : "Couldn't save the name. Nothing changed.");
      },
    );
  };
  const field = (
    <span className="name-field">
      <input
        className={`text-field small${error ? " invalid" : ""}`}
        value={name}
        autoFocus
        placeholder="New category"
        aria-label={self ? `Rename ${self.name}` : "New category"}
        aria-invalid={!!error}
        onChange={(e) => {
          setName(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            save(true);
          } else if (e.key === "Escape") {
            e.preventDefault();
            done.current = true;
            onDone(self?.id ?? parent);
          }
        }}
        onBlur={() => save(false)}
      />
      {error && <span className="name-error">{error}</span>}
    </span>
  );
  if (depth < 0) return field;
  return (
    <div className="tree-row editing" style={{ "--depth": depth } as React.CSSProperties}>
      <span className="tree-twisty" />
      {field}
    </div>
  );
}

/** Move to… (C8): a popover with a field and the tree; the category and its own are disabled. */
function MoveTo({
  id,
  nodes,
  anchor,
  onClose,
  onMoved,
}: {
  id: string;
  nodes: CategoryNode[];
  anchor: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onMoved: (to: string | null) => void;
}) {
  const [q, setQ] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const self = nodes.find((n) => n.id === id);
  const banned = subTree(id, nodes);
  const rows = flatten(buildTree(nodes)).filter(
    (n) => !q || n.name.toLowerCase().includes(q.toLowerCase()),
  );
  const move = (to: string | null) => {
    if (to && banned.has(to)) return setProblem(cantMove(id, nodes));
    void commands.moveCategory(id, to).then(
      () => onMoved(to),
      (e: unknown) => setProblem(typeof e === "string" ? e : "Couldn't move it. Nothing changed."),
    );
  };
  return (
    <Popover label={`Move ${self?.name ?? ""} to`} anchor={anchor} onClose={onClose} wide>
      <p className="popover-title">Move {self?.name} to</p>
      <input
        className="text-field"
        placeholder="Find a category"
        aria-label="Find a category"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="move-tree" role="tree" aria-label="Categories">
        <button type="button" role="treeitem" className="browse-row" onClick={() => move(null)}>
          <span className="browse-name">Top level</span>
          {!self?.parent && <span className="caption">Here now</span>}
        </button>
        {rows.map((n) => (
          <button
            key={n.id}
            type="button"
            role="treeitem"
            aria-level={n.depth + 1}
            disabled={banned.has(n.id)}
            className={`browse-row${n.depth ? " child" : ""}`}
            style={{ paddingLeft: `calc(var(--space-2) + ${n.depth} * var(--space-4))` }}
            onClick={() => move(n.id)}
          >
            <span className="browse-name">{n.name}</span>
            {self?.parent === n.id && <span className="caption">Here now</span>}
          </button>
        ))}
      </div>
      {problem && (
        <p className="form-note error">
          <Icon name="error" />
          {problem}
        </p>
      )}
    </Popover>
  );
}
