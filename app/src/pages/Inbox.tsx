// The Inbox page (S4, D135, D148): the papers waiting, newest first by when they entered the Inbox
// (`inbox_since`, D149). Selecting one opens the paper view beside the list, where it's processed
// (S6, D184): once its moment plays its row's dot fills, and the row stays, "Processed just now",
// until you move on; then it folds away. A long Inbox draws only what's on screen.

import { useCallback, useState } from "react";
import { savedToast, trashedToast } from "../adder";
import { commands, type ManualPaper_Deserialize, type Paper, type PaperRow } from "../bindings.gen";
import { StatusDot, Unverified } from "../components/badges";
import { Empty } from "../components/feedback";
import { PaperGrid, type Row } from "../components/PaperList";
import { PaperPanel } from "../components/PaperPanel";
import { RowMore } from "../components/PaperView";
import { MenuButton } from "../components/overlays";
import { duration } from "../lib/dom";
import { count, day } from "../lib/format";
import { needs, shownStatus } from "../lib/processing";
import {
  afterLeaving,
  useFocusAfterDelete,
  useMoments,
  useShell,
  useVault,
  type Then,
} from "../state";
import { ManualForm } from "./ManualForm";

type Sort = "newest" | "oldest" | "year";
type Panel =
  { kind: "paper"; id: string } | { kind: "form"; start: Partial<ManualPaper_Deserialize> };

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
  /** A hand-entered paper whose details are being edited, in the open paper's place (D150). */
  const [editing, setEditing] = useState<Paper | null>(null);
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
    setEditing(request?.edit ?? null);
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
  // Leaving the page moves on from a processed row (D148).
  const [shown, setShown] = useState(active);
  if (active !== shown) {
    setShown(active);
    if (openId && openAt < 0 && moments.played.has(openId)) {
      setPanel(null);
      setKept(null);
    }
  }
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
  const focusAfterDelete = useFocusAfterDelete(".inbox", sorted);
  const deleted = (id: string) => {
    if (id === openId) setPanel(null);
    focusAfterDelete(id);
    trashedToast(shell, id, () => {
      setPanel({ kind: "paper", id });
      setFocusTitle((n) => n + 1);
    });
  };
  const edit = (paper: Paper) =>
    afterLeaving(() => {
      setPanel({ kind: "paper", id: paper.id });
      setEditing(paper);
    });

  const draft = panel?.kind === "form";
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
  const selectedId = panel?.kind === "paper" ? panel.id : draft ? "draft" : null;
  const selected = selectedId ? rows.findIndex((r) => r.key === selectedId) : -1;

  const openRow = (i: number, how: "click" | "enter" | "keys") => {
    const row = rows[i];
    if (!row || row.key === "draft") return;
    afterLeaving(() => {
      if (row.key !== openId) moveOn();
      setEditing(null);
      setPanel({ kind: "paper", id: row.key });
      if (how !== "keys") setFocusTitle((n) => n + 1);
    });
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
          <PaperPanel
            editing={editing}
            onEditing={setEditing}
            target={panel}
            focusKey={focusTitle}
            onClose={() => {
              moveOn();
              setPanel(null);
              document.querySelector<HTMLElement>(".inbox [role=row][aria-selected=true]")?.focus();
            }}
            onOpenCategory={(id) => shell.go("categories", { category: id })}
            onDeleted={deleted}
          />
        )}
        {panel?.kind === "form" && (
          <ManualForm
            start={panel.start}
            onCancel={() => setPanel(null)}
            onSaved={(id) => {
              setPanel({ kind: "paper", id });
              savedToast(shell, id);
            }}
          />
        )}
      </div>
    </main>
  );
}
