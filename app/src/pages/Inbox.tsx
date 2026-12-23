// The Inbox page (S4, D135, D148): the papers waiting, newest first by when they entered the Inbox
// (`inbox_since`, D149). Selecting one opens the paper view beside the list, where it's processed
// (S6, D184): once its moment plays its row's dot fills, and the row stays, "Processed just now",
// until you move on; then it folds away. A long Inbox draws only what's on screen. From step 1.5 your
// open leads stand above the papers (D206): the five newest, then "Show 7 more". A lead you resolve
// stays on its row, saying by what, until you move on (D208).

import { useCallback, useEffect, useState } from "react";
import { savedToast, trashedToast } from "../adder";
import {
  commands,
  type Lead,
  type ManualPaper_Deserialize,
  type Paper,
  type PaperRow,
} from "../bindings.gen";
import { RetractionBadge, StatusDot, Unverified } from "../components/badges";
import { Empty } from "../components/feedback";
import { Icon } from "../components/Icon";
import { deleteLead, leadMenu, reopen, type LeadAsk } from "../components/leads";
import { LeadMark } from "../components/LeadView";
import { PaperGrid, type Row } from "../components/PaperList";
import { PaperPanel, type PanelTarget } from "../components/PaperPanel";
import { RowMore } from "../components/PaperView";
import { MenuButton } from "../components/overlays";
import { duration } from "../lib/dom";
import { count, day, isRetracted } from "../lib/format";
import { leadLine, resolver } from "../lib/links";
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
  | { kind: "paper"; id: string }
  | { kind: "form"; start: Partial<ManualPaper_Deserialize> }
  /** A lead; with no `id` it's a new one, kept once its claim has text (`link`: Add link's). */
  | { kind: "lead"; id: string | null; link?: string | null; ask?: LeadAsk };
/** Many open leads: the five newest, then a button for the rest (Nikos, D206). */
const FEW = 5;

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
  const [leads, setLeads] = useState<Lead[]>([]);
  const [allLeads, setAllLeads] = useState(false);
  const load = useCallback(() => {
    void commands.inbox().then(setPapers);
    void commands.leads().then(setLeads, () => {});
  }, []);
  useVault(load);
  const moments = useMoments();
  // The selected paper's row, kept while it's selected once it has left the Inbox (D148).
  const [kept, setKept] = useState<{ row: PaperRow; at: number } | null>(null);
  const [folding, setFolding] = useState<string | null>(null);
  const [keptLead, setKeptLead] = useState<{ lead: Lead; at: number } | null>(null);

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
    if (request?.lead) setPanel({ kind: "lead", id: null, link: request.lead.link });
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
  // The row you just left is kept until it has folded away.
  const folded = folding !== kept?.row.id;
  if (openId && openAt >= 0 && folded && (kept?.row !== inOrder[openAt] || kept.at !== openAt))
    setKept({ row: inOrder[openAt], at: openAt });
  // Leaving the page moves on from a processed row (D148).
  const [shown, setShown] = useState(active);
  if (active !== shown) {
    setShown(active);
    if (openId && openAt < 0 && moments.played.has(openId)) {
      setPanel(null);
      setKept(null);
    }
    // So does leaving a lead you resolved, or a new one with nothing written.
    if (panel?.kind === "lead" && (!panel.id || !leads.some((l) => l.id === panel.id))) {
      setPanel(null);
      setKeptLead(null);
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

  // The Leads group: newest noted first, whatever the papers' sort. The open lead's row is kept while
  // it's open, resolved or not, as a processed paper's is.
  const byNoted = [...leads].sort((a, b) => (b.noted_at ?? 0) - (a.noted_at ?? 0));
  const leadId = panel?.kind === "lead" ? panel.id : null;
  const leadAt = leadId ? byNoted.findIndex((l) => l.id === leadId) : -1;
  const leadFolded = folding !== keptLead?.lead.id;
  if (
    leadId &&
    leadAt >= 0 &&
    leadFolded &&
    (keptLead?.lead !== byNoted[leadAt] || keptLead.at !== leadAt)
  )
    setKeptLead({ lead: byNoted[leadAt], at: leadAt });
  const resolved = !!keptLead && !leads.some((l) => l.id === keptLead.lead.id);
  // How it was resolved, and by what: the open leads no longer have it.
  const gone = resolved ? keptLead.lead.id : null;
  useEffect(() => {
    if (!gone) return;
    let current = true;
    void commands.lead(gone).then(
      (l) => current && setKeptLead((k) => (k?.lead.id === gone ? { ...k, lead: l } : k)),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [gone]);
  const leadStays =
    // From the moment the open leads lack it, before the core has said how: the row never blinks.
    resolved &&
    !keptLead.lead.deleted &&
    (keptLead.lead.id === leadId || folding === keptLead.lead.id);
  const leadRows = leadStays
    ? [...byNoted.slice(0, keptLead.at), keptLead.lead, ...byNoted.slice(keptLead.at)]
    : byNoted;
  const shownLeads = allLeads
    ? leadRows
    : leadRows.filter((l, i) => i < FEW || l.id === leadId || l.id === folding);
  const moveOnLead = () => {
    if (!keptLead || !leadStays) return;
    const id = keptLead.lead.id;
    setFolding(id);
    window.setTimeout(() => {
      setFolding((f) => (f === id ? null : f));
      setKeptLead((k) => (k?.lead.id === id ? null : k));
    }, duration("base-exit"));
  };

  const focusAfterDelete = useFocusAfterDelete(".inbox", [...shownLeads, ...sorted]);
  const leadDeleted = (id: string) => {
    if (id === leadId) setPanel(null);
    focusAfterDelete(id);
    deleteLead(shell, id, () => {
      setPanel({ kind: "lead", id });
      setFocusTitle((n) => n + 1);
    });
  };
  const askLead = (id: string, what: "link" | "edit") =>
    afterLeaving(() => {
      if (id !== leadId) moveOnLead();
      moveOn();
      setEditing(null);
      setPanel((p) => ({
        kind: "lead",
        id,
        ask: { what, n: (p?.kind === "lead" && p.ask ? p.ask.n : 0) + 1 },
      }));
    });
  const newLead = () =>
    afterLeaving(() => {
      moveOn();
      moveOnLead();
      setEditing(null);
      setPanel({ kind: "lead", id: null });
    });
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
  const draftLead = panel?.kind === "lead" && !panel.id;
  const leadGroup: Row[] = [
    ...(draftLead
      ? [
          {
            key: "new-lead",
            title: "New lead",
            lead: { resolved: false },
            authors: [],
            draft: true,
            mark: <LeadMark />,
            lines: <span className="caption">Not saved yet</span>,
          } as Row,
        ]
      : []),
    ...shownLeads.map((l) => {
      const done = l.state === "Resolved";
      return {
        key: l.id,
        title: l.text,
        lead: { resolved: done },
        authors: [],
        tone: folding === l.id ? "leaving" : undefined,
        mark: <LeadMark resolved={done} />,
        lines: (
          <span className="caption">
            {leadLine(l, true)}
            <RetractionBadge value={resolver(l)?.retraction} />
          </span>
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
      } as Row;
    }),
  ];
  const hiddenLeads = leadRows.length - shownLeads.length;
  const group = (words: string, n: number) => (
    <p className="row-group">
      {words} <span className="count">{count(n)}</span>
    </p>
  );
  const moreLeads = (hiddenLeads > 0 || (allLeads && leadRows.length > FEW)) && (
    <p className="row-group-more">
      <button
        type="button"
        className="button quiet small"
        aria-expanded={allLeads}
        onClick={() => setAllLeads(!allLeads)}
      >
        <Icon name={allLeads ? "chevron-up" : "chevron-down"} />
        {allLeads ? "Show fewer" : `Show ${count(hiddenLeads)} more`}
      </button>
    </p>
  );
  if (leadGroup.length) leadGroup[0].above = group("Leads", leads.length);
  const paperRows: Row[] = [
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
            <StatusDot status={status} retracted={isRetracted(p.labels.retraction)} />
          </span>
        ),
        before: p.details_verified ? undefined : <Unverified />,
        lines: (
          <span className="caption">
            {done
              ? "Processed just now"
              : p.back
                ? `Back in the Inbox · ${needs(p.takeaway, p.categories.length > 0)}`
                : `Saved ${day(p.saved_at)}${p.found_via ? ` · found via ${p.found_via}` : ""}`}
          </span>
        ),
        // More on hover, focus and the selected row (PaperRow, D178).
        actions: <RowMore id={p.id} onEdit={edit} onDeleted={deleted} />,
      } as Row;
    }),
  ];
  if (leadGroup.length && paperRows.length)
    paperRows[0] = {
      ...paperRows[0],
      above: (
        <>
          {moreLeads}
          {group("Papers", papers.length)}
        </>
      ),
    };
  const rows = [...leadGroup, ...paperRows];
  const selectedId =
    panel?.kind === "paper"
      ? panel.id
      : draft
        ? "draft"
        : draftLead
          ? "new-lead"
          : (leadId ?? null);
  const selected = selectedId ? rows.findIndex((r) => r.key === selectedId) : -1;

  const openRow = (i: number, how: "click" | "enter" | "keys") => {
    const row = rows[i];
    if (!row || row.draft) return;
    afterLeaving(() => {
      if (row.key !== openId) moveOn();
      if (row.key !== leadId) moveOnLead();
      setEditing(null);
      setPanel({ kind: row.lead ? "lead" : "paper", id: row.key });
      if (how !== "keys") setFocusTitle((n) => n + 1);
    });
  };

  const closePanel = () => {
    const row = document.querySelector<HTMLElement>(".inbox [role=row][aria-selected=true]");
    moveOn();
    moveOnLead();
    setPanel(null);
    row?.focus();
  };
  const target: PanelTarget | null = panel && panel.kind !== "form" ? panel : null;

  return (
    <main
      className="page-main inbox"
      hidden={!active}
      data-region="main"
      onKeyDown={(e) => {
        // Esc closes the paper view once nothing above it is open (D140); the form asks first.
        if (e.key === "Escape" && !e.defaultPrevented && panel && panel.kind !== "form") {
          e.preventDefault();
          closePanel();
        }
      }}
    >
      <div className="page-column">
        <header className="page-header">
          <h1 className="page-title">Inbox</h1>
          <span className="count">{count(papers.length)}</span>
          <div className="page-actions">
            <button type="button" className="button secondary small" onClick={newLead}>
              <Icon name="add" />
              Lead
            </button>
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
              onKey={(i, key) => {
                const row = rows[i];
                if (!row?.lead || row.draft) return false;
                if (key === "F2") askLead(row.key, "edit");
                else if (key === "Delete") leadDeleted(row.key);
                else return false;
                return true;
              }}
              end={
                paperRows.length === 0 && (
                  <>
                    {moreLeads}
                    {group("Papers", 0)}
                    <div className="row-group-none">
                      {anyPapers ? (
                        <Empty compact icon="inbox" title="Inbox zero">
                          Every paper you've saved is processed. New saves will wait here.
                        </Empty>
                      ) : (
                        <Empty compact icon="inbox" title="Nothing waiting yet">
                          Papers you save from Find papers, or add by their DOI, wait here until you
                          process them.
                        </Empty>
                      )}
                    </div>
                  </>
                )
              }
            />
          )}
        </div>
        {target && (
          <PaperPanel
            editing={editing}
            onEditing={setEditing}
            target={target}
            focusKey={focusTitle}
            onLeadCreated={(id) => setPanel({ kind: "lead", id })}
            onLeadDeleted={leadDeleted}
            onClose={closePanel}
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
