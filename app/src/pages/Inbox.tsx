// The Inbox page (S4, D135, D148): the papers waiting, newest first by when they entered the Inbox
// (`inbox_since`, D149). Selecting one opens the paper view beside the list, where it's processed
// (S6, D184): once its moment plays its row's dot fills, and the row stays, "Processed just now",
// until you move on; then it folds away. A long Inbox draws only what's on screen.

import { useCallback, useEffect, useRef, useState } from "react";
import { manualFrom, savedToast } from "../adder";
import { AddPopover } from "../adding";
import {
  commands,
  type Identifier,
  type ManualPaper_Deserialize,
  type Paper,
  type PaperRow,
} from "../bindings.gen";
import { StatusDot, Unverified } from "../components/badges";
import { Empty } from "../components/feedback";
import { PaperGrid, type Row } from "../components/PaperList";
import { PaperView, RowMore } from "../components/PaperView";
import { MenuButton } from "../components/overlays";
import { duration } from "../lib/dom";
import { count, day, shortName } from "../lib/format";
import { needs, shownStatus } from "../lib/processing";
import { leaving, startLookup, useMoments, useShell, useVault, type Then } from "../state";
import { ManualForm } from "./ManualForm";

type Sort = "newest" | "oldest" | "year";
type Panel =
  | { kind: "paper"; id: string }
  | { kind: "form"; start: Partial<ManualPaper_Deserialize>; editing?: string };

export function Inbox({
  active,
  request,
  anyPapers,
}: {
  active: boolean;
  request: Then | null;
  anyPapers: boolean;
}) {
  const shell = useShell();
  const [papers, setPapers] = useState<PaperRow[]>([]);
  const [sort, setSort] = useState<Sort>("newest");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [focusTitle, setFocusTitle] = useState(0);
  const [identifierFor, setIdentifierFor] = useState<Paper | null>(null);
  // The button that opened the Add a DOI or PMID popover gets focus back (C16).
  const addAnchor = useRef<HTMLElement | null>(null);
  const load = useCallback(() => void commands.inbox().then(setPapers), []);
  useVault(load);
  const moments = useMoments();
  // The selected paper's row, kept while it's selected once it has left the Inbox (D148).
  const [kept, setKept] = useState<{ row: PaperRow; at: number } | null>(null);
  const [folding, setFolding] = useState<string | null>(null);

  // A paper opened from elsewhere (just added, already in your vault), or the manual form: taken
  // in as the request changes, during render (React's pattern for state that follows a prop).
  const [taken, setTaken] = useState<Then | null>(null);
  if (request !== taken) {
    setTaken(request);
    if (request?.paper) {
      setPanel({ kind: "paper", id: request.paper });
      setFocusTitle((n) => n + 1);
    }
    if (request?.manual) setPanel({ kind: "form", start: request.manual });
  }

  const since = (p: PaperRow) => p.inbox_since ?? p.saved_at ?? 0;
  const inOrder = [...papers].sort((a, b) =>
    sort === "oldest"
      ? since(a) - since(b)
      : sort === "year"
        ? (b.year ?? 0) - (a.year ?? 0)
        : since(b) - since(a),
  );
  const openId = panel?.kind === "paper" ? panel.id : null;
  const openAt = openId ? inOrder.findIndex((p) => p.id === openId) : -1;
  if (openId && openAt >= 0 && (kept?.row !== inOrder[openAt] || kept.at !== openAt))
    setKept({ row: inOrder[openAt], at: openAt });
  const stays =
    !!kept &&
    !papers.some((p) => p.id === kept.row.id) &&
    (kept.row.id === openId || folding === kept.row.id);
  const sorted =
    stays && kept ? [...inOrder.slice(0, kept.at), kept.row, ...inOrder.slice(kept.at)] : inOrder;
  /** Moving on from a processed row folds it away (`duration-base-exit`, D148). */
  const moveOn = () => {
    if (!kept || papers.some((p) => p.id === kept.row.id)) return;
    const id = kept.row.id;
    setFolding(id);
    window.setTimeout(() => {
      setFolding((f) => (f === id ? null : f));
      setKept((k) => (k?.row.id === id ? null : k));
    }, duration("base-exit"));
  };
  // After a delete, focus goes to the next row (D150) once the Inbox no longer lists the deleted
  // paper; the reload and Delete's own reply can come in either order.
  const shown = useRef(papers);
  const focusAfter = useRef<{ gone: string; next: string | null } | null>(null);
  const focusNext = () => {
    const after = focusAfter.current;
    if (!after || shown.current.some((p) => p.id === after.gone)) return;
    focusAfter.current = null;
    if (after.next)
      document.querySelector<HTMLElement>(`.inbox [role=row][data-key="${after.next}"]`)?.focus();
  };
  useEffect(() => {
    shown.current = papers;
    focusNext();
  }, [papers]);

  const deleted = (id: string) => {
    const at = sorted.findIndex((p) => p.id === id);
    setPanel(null);
    const next = sorted[at + 1] ?? sorted[at - 1];
    focusAfter.current = { gone: id, next: next?.id ?? null };
    focusNext();
    shell.toast({
      text: "Moved to Trash",
      action: {
        label: "Undo",
        undo: true,
        run: () =>
          void commands.restorePaper(id).then(() => {
            setPanel({ kind: "paper", id });
            setFocusTitle((n) => n + 1);
          }),
      },
    });
  };

  const edit = (paper: Paper) =>
    setPanel({
      kind: "form",
      editing: paper.id,
      start: formOf(paper),
    });

  const addIdentifier = (paper: Paper, id: Identifier) => {
    const form = { ...formOf(paper), ...manualFrom(id) };
    void commands.editManual(paper.id, form).then(() => {
      startLookup(paper.id, false);
      void commands.refreshDetails(paper.id, null);
    });
  };

  const draft = panel?.kind === "form" && !panel.editing;
  const rows: Row[] = [
    ...(draft
      ? [
          {
            key: "draft",
            title: "New paper",
            authors: [],
            labels: sorted[0]?.labels,
            draft: true,
            // "Not saved yet · <identifier>" (NewPaperForm's draft row, D178).
            lines: (
              <span className="caption">
                {["Not saved yet", panel.start.doi ?? panel.start.pmid ?? panel.start.pmcid]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            ),
          } as Row,
        ]
      : []),
    ...sorted.map((p) => {
      const gone = !papers.some((q) => q.id === p.id);
      const done = gone && moments.played.has(p.id);
      const status = gone
        ? done
          ? "Processed"
          : "Inbox"
        : shownStatus(p.status, moments.held.has(p.id));
      return {
        key: p.id,
        title: p.title,
        authors: p.authors,
        journal: p.journal,
        year: p.year,
        labels: p.labels,
        tone: folding === p.id ? "leaving" : p.back && !gone ? "back" : undefined,
        mark: (
          <span className={done ? "filling" : undefined}>
            <StatusDot
              status={status}
              retracted={["retracted", "withdrawn_preprint"].includes(p.labels.retraction)}
            />
          </span>
        ),
        before: p.details_verified ? undefined : <Unverified />,
        lines: (
          <span className="caption">
            {done
              ? "Processed just now"
              : p.back
                ? `Back in the Inbox · ${needs(p.takeaway, p.categories.length > 0)}`
                : `Saved ${day(p.saved_at)}`}
          </span>
        ),
        // More on hover, focus and the selected row (PaperRow, D178).
        actions: <RowMore id={p.id} onEdit={edit} onDeleted={deleted} />,
      } as Row;
    }),
  ];
  const selectedId =
    panel?.kind === "paper" ? panel.id : panel?.kind === "form" ? (panel.editing ?? "draft") : null;
  const selected = selectedId ? rows.findIndex((r) => r.key === selectedId) : -1;

  const openRow = (i: number, how: "click" | "enter" | "keys") => {
    const row = rows[i];
    if (!row || row.key === "draft") return;
    const go = () => {
      if (row.key !== openId) moveOn();
      setPanel({ kind: "paper", id: row.key });
      if (how !== "keys") setFocusTitle((n) => n + 1);
    };
    if (panel?.kind === "form") void confirmLeave().then((ok) => ok && go());
    else go();
  };

  return (
    <main
      className="page-main inbox"
      hidden={!active}
      data-region="main"
      onKeyDown={(e) => {
        // Esc closes the paper view once nothing above it is open (D140); the form asks first.
        if (e.key === "Escape" && !e.defaultPrevented && panel?.kind === "paper") {
          e.preventDefault();
          moveOn();
          setPanel(null);
          document.querySelector<HTMLElement>(".inbox [role=row][aria-selected=true]")?.focus();
        }
      }}
    >
      <div className="page-column">
        <header className="page-header">
          <h1 className="page-title">Inbox</h1>
          <span className="count">{count(papers.length)}</span>
          <div className="page-actions">
            <MenuButton
              label="Sort"
              text={
                sort === "newest" ? "Newest first" : sort === "oldest" ? "Oldest first" : "Year"
              }
              className="button secondary small select"
              icon="sort"
              items={[
                {
                  label: "Newest first",
                  checked: sort === "newest",
                  onSelect: () => setSort("newest"),
                },
                {
                  label: "Oldest first",
                  checked: sort === "oldest",
                  onSelect: () => setSort("oldest"),
                },
                { label: "Year", checked: sort === "year", onSelect: () => setSort("year") },
              ]}
            />
          </div>
        </header>
      </div>
      <div className="page-split">
        <div className="page-list">
          {rows.length === 0 &&
            (anyPapers ? (
              <Empty
                icon="inbox"
                title="Inbox zero"
                actions={
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => shell.go("find")}
                  >
                    Find papers
                  </button>
                }
              >
                Every paper you've saved is processed. New saves will wait here.
              </Empty>
            ) : (
              <Empty
                icon="inbox"
                title="Nothing waiting yet"
                actions={
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => shell.go("find")}
                  >
                    Find papers
                  </button>
                }
              >
                Papers you save from Find papers, or add by their DOI, wait here until you process
                them.
              </Empty>
            ))}
          {rows.length > 0 && (
            <PaperGrid
              label="Inbox"
              rows={rows}
              selected={selected < 0 ? null : selected}
              panelOpen={!!panel}
              onSelect={(i) => openRow(i, "keys")}
              onOpen={openRow}
            />
          )}
        </div>
        {panel?.kind === "paper" && (
          <PaperView
            target={panel}
            focusKey={focusTitle}
            onClose={() => {
              moveOn();
              setPanel(null);
              document.querySelector<HTMLElement>(".inbox [role=row][aria-selected=true]")?.focus();
            }}
            onOpenCategory={(id) => shell.go("categories", { category: id })}
            onDeleted={deleted}
            onEdit={edit}
            onAddIdentifier={(paper) => {
              addAnchor.current = document.activeElement as HTMLElement | null;
              setIdentifierFor(paper);
            }}
          />
        )}
        {panel?.kind === "form" && (
          <ManualForm
            key={panel.editing ?? "new"}
            start={panel.start}
            editing={panel.editing}
            onCancel={() => setPanel(panel.editing ? { kind: "paper", id: panel.editing } : null)}
            onSaved={(id) => {
              setPanel({ kind: "paper", id });
              if (!panel.editing) savedToast(shell, id);
            }}
          />
        )}
        {identifierFor && (
          <AddPopover
            anchor={addAnchor}
            forPaper={(id) => addIdentifier(identifierFor, id)}
            onClose={() => setIdentifierFor(null)}
            onByHand={() => setIdentifierFor(null)}
          />
        )}
      </div>
    </main>
  );
}

/** Asks before leaving the manual form with anything typed (D147). */
const confirmLeave = (): Promise<boolean> =>
  leaving.guard ? leaving.guard() : Promise.resolve(true);

/**
 * A hand-entered paper as the manual form's fields, for Edit details and for Add a DOI or PMID
 * (D150): one place, so a new field reaches both. Authors as the form asks for them,
 * "Ferracioli-Oda E, …" (D149).
 */
function formOf(paper: Paper): ManualPaper_Deserialize {
  const r = paper.record;
  return {
    title: r.title,
    authors: r.authors.map((a) => shortName(a.name)).join(", "),
    journal: r.journal ?? "",
    year: r.year?.toString() ?? "",
    doi: r.doi ?? "",
    url: r.url ?? "",
    abstract: r.abstract,
    pmid: r.pmid,
    pmcid: r.pmcid,
  };
}
