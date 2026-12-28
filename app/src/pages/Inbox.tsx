// The Inbox page (S4, D135, D148): the papers waiting, newest first by when they entered the Inbox
// (`inbox_since`, D149). Selecting one opens the paper view beside the list, where it's processed
// (S6, D184): once its moment plays its row's dot fills, and the row stays, "Processed just now",
// until you move on; then it folds away. A long Inbox draws only what's on screen. From step 1.5 your
// open leads stand above the papers (D206), in a group that folds: the three newest, then "Show 9
// more" (D257). A lead you resolve stays on its row, saying by what, until you move on (D208).

import { useCallback, useEffect, useRef, useState } from "react";
import { deletePaper, savedToast, trashedToast } from "../adder";
import {
  commands,
  type Lead,
  type ManualPaper_Deserialize,
  type Paper,
  type PaperRow,
} from "../bindings.gen";
import { RetractionBadge, StatusDot, Unverified } from "../components/badges";
import { Empty, SkeletonRows, Unread } from "../components/feedback";
import { Icon } from "../components/Icon";
import { deleteLead, leadMenu, reopen, type LeadAsk } from "../components/leads";
import { LeadMark } from "../components/LeadView";
import { PaperGrid, type Row } from "../components/PaperList";
import { PaperPanel, type PanelTarget } from "../components/PaperPanel";
import { RowMore } from "../components/PaperView";
import { useSlow } from "../components/useSlow";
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
/** Many open leads: the three newest, then a button for the rest (D257). */
const FEW = 3;
/** The Leads group stays folded, or open, as you left it on this device (D257). */
const FOLDED = "folded:leads";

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
  const [leadsFolded, setLeadsFolded] = useState(() => localStorage.getItem(FOLDED) === "1");
  useEffect(() => localStorage.setItem(FOLDED, leadsFolded ? "1" : "0"), [leadsFolded]);
  // Following a link to an open lead is going to it: a folded group opens by itself (D257).
  const open = useRef<Lead[]>([]);
  useEffect(() => {
    open.current = leads;
  }, [leads]);
  const wentTo = useCallback((id: string) => {
    if (open.current.some((l) => l.id === id)) setLeadsFolded(false);
  }, []);
  // Until it's read the list says nothing of what's in it (D258).
  const [read, setRead] = useState<"no" | "yes" | "failed">("no");
  const slow = useSlow(read === "no");
  const load = useCallback(() => {
    commands.inbox().then(
      (all) => {
        setPapers(all);
        setRead("yes");
      },
      () => setRead("failed"),
    );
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
    if (request?.lead) {
      setPanel({ kind: "lead", id: null, link: request.lead.link });
      setLeadsFolded(false);
    }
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
      setLeadsFolded(false);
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
      setLeadsFolded(false);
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
  const label = (words: string, n: number) => (
    <>
      {words} <span className="count">{count(n)}</span>
    </>
  );
  // The groups' labels and Show more are rows of the grid, their buttons in a cell (D268).
  const leadsLabel = (
    <div role="row">
      <div role="gridcell">
        <button
          type="button"
          className="row-group group-fold"
          aria-expanded={!leadsFolded}
          onClick={() => setLeadsFolded(!leadsFolded)}
        >
          <Icon name={leadsFolded ? "chevron-right" : "chevron-down"} />
          {label("Leads", leads.length)}
        </button>
      </div>
    </div>
  );
  const papersLabel = (
    <div role="row">
      <div role="gridcell" className="row-group">
        {label("Papers", papers.length)}
      </div>
    </div>
  );
  const moreLeads = (hiddenLeads > 0 || (allLeads && leadRows.length > FEW)) && (
    <div role="row" className="row-group-more">
      <div role="gridcell">
        <button
          type="button"
          className="button quiet small"
          aria-expanded={allLeads}
          onClick={() => setAllLeads(!allLeads)}
        >
          <Icon name={allLeads ? "chevron-up" : "chevron-down"} />
          {allLeads ? "Show fewer" : `Show ${count(hiddenLeads)} more`}
        </button>
      </div>
    </div>
  );
  /** Folded, only its label stays, and the papers move up. */
  const hasLeads = leadGroup.length > 0;
  const shut = hasLeads && leadsFolded;
  if (shut) leadGroup.length = 0;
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
  const between = hasLeads && (
    <>
      {!shut && moreLeads}
      {papersLabel}
    </>
  );
  if (between && paperRows.length) paperRows[0] = { ...paperRows[0], above: between };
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
          {(read === "yes" || papers.length > 0) && (
            <span className="count">{count(papers.length)}</span>
          )}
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
          {read === "failed" && !rows.length && !hasLeads && (
            <Unread title="Couldn't open your Inbox" onRetry={load} />
          )}
          {slow && !rows.length && !hasLeads && <SkeletonRows rows={6} />}
          {!hasLeads &&
            !rows.length &&
            read === "yes" &&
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
          {(rows.length > 0 || hasLeads) && (
            <PaperGrid
              label="Inbox"
              rows={rows}
              selected={selected < 0 ? null : selected}
              panelOpen={!!panel}
              onSelect={(i) => openRow(i, "keys")}
              onOpen={openRow}
              onAbove={() => document.querySelector<HTMLElement>(".inbox .group-fold")?.focus()}
              start={hasLeads && leadsLabel}
              onKey={(i, key) => {
                const row = rows[i];
                if (!row || row.draft) return false;
                if (key === "F2" && row.lead) askLead(row.key, "edit");
                else if (key !== "Delete") return false;
                else if (row.lead) leadDeleted(row.key);
                // A paper you just processed has left the Inbox: its row is on its way out.
                else if (!papers.some((p) => p.id === row.key)) return false;
                else void deletePaper(row.key).then(() => deleted(row.key));
                return true;
              }}
              end={
                paperRows.length === 0 && (
                  <>
                    {between}
                    <div role="row">
                      <div role="gridcell" className="row-group-none">
                        {read === "failed" ? (
                          <Unread compact title="Couldn't open your Inbox" onRetry={load} />
                        ) : read === "no" ? (
                          slow && <SkeletonRows rows={6} />
                        ) : anyPapers ? (
                          <Empty compact icon="inbox" title="Inbox zero">
                            Every paper you've saved is processed. New saves will wait here.
                          </Empty>
                        ) : (
                          <Empty compact icon="inbox" title="Nothing waiting yet">
                            Papers you save from Find papers, or add by their DOI, wait here until
                            you process them.
                          </Empty>
                        )}
                      </div>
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
            onShown={wentTo}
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
