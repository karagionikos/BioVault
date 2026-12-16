// The paper view in 1.3 (S5, D150, D153, D157): a panel on the right of a page. Its header holds
// the paper's verbs (Save for a preview, then Read), More and Close; under it the notices, the
// state line, the paper's details, its labels, trial numbers and abstract.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  commands,
  type LabelKind,
  type Match,
  type Paper,
  type SourceError,
  type SourceRecord,
} from "../bindings.gen";
import {
  allOffline,
  couldntReach,
  day,
  list,
  needsYou,
  noticeLink,
  openIn,
  panelAuthors,
  readReady,
  sentenceCase,
  sourceNames,
  trialLink,
} from "../lib/format";
import { startLookup, useLookup, useShell, useVault, type Lookup } from "../state";
import { InVault, PanelLabels, Unverified } from "./badges";
import { Empty, Notice } from "./feedback";
import { Icon, Spinner } from "./Icon";
import { MenuButton, Tip, type MenuItem } from "./overlays";

export type ViewTarget =
  { kind: "preview"; record: SourceRecord; match: Match | null } | { kind: "paper"; id: string };

/** What the paper's More menu does (Menu, D150). */
type MenuActions = {
  refresh: () => void;
  copy: (what: string, value: string) => void;
  edit?: (paper: Paper) => void;
  deleted?: (id: string) => void;
};

/**
 * The paper's More menu in step 1.3 (Menu, D150): Refresh details, Copy DOI, Open in ›, Delete;
 * a hand-entered paper: Edit details, Look it up again, Delete. The paper view and its row in the
 * Inbox share it (D178).
 */
function paperMenu(record: SourceRecord, paper: Paper | null, on: MenuActions): MenuItem[] {
  const handEntered = paper ? !paper.details_verified && paper.record.sources.length === 0 : false;
  const sites = openIn(record);
  const more: MenuItem[] = [];
  if (paper && handEntered) {
    more.push({ label: "Edit details", icon: "edit", onSelect: () => on.edit?.(paper) });
    if (record.doi || record.pmid || record.pmcid)
      more.push({ label: "Look it up again", icon: "refresh", onSelect: on.refresh });
  } else {
    if (paper) more.push({ label: "Refresh details", icon: "refresh", onSelect: on.refresh });
    if (record.doi)
      more.push({ label: "Copy DOI", icon: "copy", onSelect: () => on.copy("DOI", record.doi!) });
    if (sites.length)
      more.push({
        label: "Open in",
        icon: "open-external",
        items: sites.map((s) => ({
          label: s.label,
          onSelect: () => void commands.openLink(s.url),
        })),
      });
  }
  if (paper)
    more.push({
      label: "Delete",
      icon: "delete",
      danger: true,
      separatorBefore: true,
      onSelect: () => void commands.deletePaper(paper.id).then(() => on.deleted?.(paper.id)),
    });
  return more;
}

/**
 * A row's More (PaperRow: on hover, focus and the selected row, D178): the paper's More menu. The
 * row has only what a list shows, so the paper loads when the pointer or focus reaches the button.
 */
export function RowMore({
  id,
  onEdit,
  onDeleted,
}: {
  id: string;
  onEdit?: (paper: Paper) => void;
  onDeleted?: (id: string) => void;
}) {
  const shell = useShell();
  const [paper, setPaper] = useState<Paper | null>(null);
  const load = () => {
    if (!paper || paper.id !== id)
      void commands.paper(id).then(
        (p) => setPaper(p),
        () => setPaper(null),
      );
  };
  // A change to the vault (a refresh, an edit) makes the next opening load it again.
  useVault(useCallback(() => setPaper(null), []));
  const items = paper
    ? paperMenu(paper.record, paper, {
        refresh: () => {
          startLookup(paper.id, true);
          void commands.refreshDetails(paper.id, null);
        },
        copy: (what, value) => {
          void navigator.clipboard.writeText(value);
          shell.toast({ text: `Copied the ${what}`, icon: "check" });
        },
        edit: onEdit,
        deleted: onDeleted,
      })
    : [];
  return (
    <span className="row-more" onPointerEnter={load} onFocus={load}>
      <MenuButton label="More" icon="more" className="button quiet icon-only small" items={items} />
    </span>
  );
}

export function PaperView({
  target,
  focusKey,
  onClose,
  save,
  onDeleted,
  onEdit,
  onAddIdentifier,
}: {
  target: ViewTarget;
  /** Changes when focus should go to the title: a paper opened by a click (D140, D156). */
  focusKey: number;
  onClose: () => void;
  /** A preview's Save, as its row has it (C6). */
  save?: ReactNode;
  onDeleted?: (id: string) => void;
  onEdit?: (paper: Paper) => void;
  onAddIdentifier?: (paper: Paper) => void;
}) {
  const shell = useShell();
  const [loaded, setPaper] = useState<Paper | null>(null);
  const id = target.kind === "paper" ? target.id : null;
  // The paper shown is the one asked for: one loaded for an earlier target counts for nothing.
  const paper = loaded && loaded.id === id ? loaded : null;
  // The page passes a new onClose on every redraw: kept in a ref, so the paper loads once per
  // paper and again only when the vault changes.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const load = useCallback(() => {
    if (!id) return;
    commands.paper(id).then(
      (p) => (p.deleted ? close.current() : setPaper(p)),
      () => setPaper(null),
    );
  }, [id]);
  useVault(load);
  const lookup = useLookup(id);
  const record = target.kind === "preview" ? target.record : paper?.record;

  const body = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [scrolled, setScrolled] = useState(false);
  // Another paper starts at its top (D156); the scroll event clears the header's hairline.
  const preview = target.kind === "preview" ? target.record : null;
  useLayoutEffect(() => {
    body.current?.scrollTo?.({ top: 0 });
  }, [id, preview]);
  useLayoutEffect(() => {
    if (focusKey) title.current?.focus();
  }, [focusKey]);

  if (!record) {
    return (
      <Frame onClose={onClose} header={null}>
        <div className="paper-body" />
      </Frame>
    );
  }

  const refresh = (only: SourceError["source"][] | null) => {
    if (!paper) return;
    startLookup(paper.id, true);
    void commands.refreshDetails(paper.id, only);
  };
  const handEntered = paper ? !paper.details_verified && paper.record.sources.length === 0 : false;
  const read = paper?.read && readReady(lookup) ? paper.read : null;
  const copy = (what: string, value: string) => {
    void navigator.clipboard.writeText(value);
    shell.toast({ text: `Copied the ${what}`, icon: "check" });
  };
  const more = paperMenu(record, paper, {
    refresh: () => refresh(null),
    copy,
    edit: onEdit,
    deleted: onDeleted,
  });

  const header = (
    <>
      <div className="paper-verbs">
        {save}
        {read && (
          <button
            type="button"
            // Secondary: Save comes first on a preview, Process (step 1.4) in the Inbox (S5).
            className="button secondary"
            onClick={() => void commands.openLink(read.url)}
          >
            <Icon name="open-external" />
            {read.kind === "FreeCopy"
              ? "Read free copy"
              : read.kind === "Publisher"
                ? "Read at publisher"
                : "Open link"}
          </button>
        )}
      </div>
      {more.length > 0 && <MenuButton label="More" icon="more" items={more} />}
    </>
  );

  return (
    <Frame onClose={onClose} header={header} scrolled={scrolled}>
      <div
        className="paper-body"
        ref={body}
        onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}
      >
        <Notices
          record={record}
          paper={paper}
          lookup={lookup}
          handEntered={handEntered}
          atTop={!scrolled}
          onRetry={refresh}
          onEdit={() => paper && onEdit?.(paper)}
          onAddIdentifier={() => paper && onAddIdentifier?.(paper)}
        />
        <div className="paper-content">
          <StateLine target={target} paper={paper} />
          <DetailsLine lookup={lookup} />
          <h2 className="paper-title" tabIndex={-1} ref={title}>
            {record.title || "Untitled"}
          </h2>
          <Authors names={record.authors.map((a) => a.name)} />
          {(record.journal || record.year) && (
            <p className="paper-meta">
              {[record.journal, record.year].filter(Boolean).join(" · ")}
            </p>
          )}
          <Identifiers record={record} onCopy={copy} />
          {paper && (
            <FreeCopyLine
              paper={paper}
              emailSaved={shell.emailSaved}
              onSettings={shell.openSettings}
            />
          )}
          <PanelLabels
            shown={paper ? paper.labels : record.labels}
            sources={record.labels}
            own={paper?.own}
            onSet={
              paper
                ? (label: LabelKind, value) => void commands.setLabel(paper.id, label, value)
                : undefined
            }
          />
          <Trials ids={record.trial_ids} />
          <Abstract record={record} waiting={!!lookup && !lookup.done} />
        </div>
      </div>
    </Frame>
  );
}

/** The panel and its header: one sticky row, 48 high, with Close at the right edge (D140). */
function Frame({
  header,
  onClose,
  scrolled,
  children,
}: {
  header: ReactNode;
  onClose: () => void;
  scrolled?: boolean;
  children: ReactNode;
}) {
  return (
    <aside className="paper-panel" aria-label="Paper" data-region="panel">
      <ResizeHandle />
      <div className={`paper-header${scrolled ? " scrolled" : ""}`}>
        {header}
        <Tip text="Close the paper view" keys={["Esc"]}>
          <button
            type="button"
            className="button quiet icon-only"
            aria-label="Close the paper view"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </Tip>
      </div>
      {children}
    </aside>
  );
}

function Notices({
  record,
  paper,
  lookup,
  handEntered,
  atTop,
  onRetry,
  onEdit,
  onAddIdentifier,
}: {
  record: SourceRecord;
  paper: Paper | null;
  lookup: Lookup | null;
  handEntered: boolean;
  atTop: boolean;
  onRetry: (only: SourceError["source"][] | null) => void;
  onEdit: () => void;
  onAddIdentifier: () => void;
}) {
  const shell = useShell();
  const retraction = paper ? paper.labels.retraction : record.labels.retraction;
  const link = noticeLink(record);
  const linkText = record.doi
    ? "Open the publisher's page"
    : record.pmid
      ? "Open on PubMed"
      : "Open on Europe PMC";
  const notices: ReactNode[] = [];
  if (retraction === "retracted" || retraction === "withdrawn_preprint") {
    notices.push(
      <div key="banner" className="retraction-banner" role="region" aria-label="Retraction">
        <Icon name="error" />
        <span>
          {retraction === "retracted"
            ? "A source BioVault checks lists this paper as retracted."
            : "A source BioVault checks lists this preprint as withdrawn."}
        </span>
        {link && (
          <button
            type="button"
            className="text-button on-danger"
            onClick={() => void commands.openLink(link)}
          >
            {linkText}
          </button>
        )}
      </div>,
    );
  } else if (retraction === "expression_of_concern" || retraction === "correction") {
    // The quieter notices in the badge's own form and colour, the link inside the words (S5,
    // InlineNotice, D178).
    const correction = retraction === "correction";
    notices.push(
      <Notice key="quiet" tone={correction ? "correction" : "warning"}>
        <b>{correction ? "Correction issued." : "Expression of concern."}</b>{" "}
        {correction
          ? "A source lists a correction to this paper."
          : "A source lists an expression of concern for this paper."}
        {link && (
          <>
            {" "}
            <button
              type="button"
              className="text-button inline-link"
              onClick={() => void commands.openLink(link)}
            >
              {linkText}
            </button>
          </>
        )}
      </Notice>,
    );
  }
  if (paper && handEntered) {
    const hasId = record.doi || record.pmid || record.pmcid;
    notices.push(
      <Notice
        key="unverified"
        tone="info"
        actions={
          <>
            <button type="button" className="button secondary small" onClick={onEdit}>
              Edit details
            </button>
            <button
              type="button"
              className="button secondary small"
              onClick={() => (hasId ? onRetry(null) : onAddIdentifier())}
            >
              {hasId ? "Look it up again" : "Add a DOI or PMID"}
            </button>
          </>
        }
      >
        You entered this paper by hand, and no source has confirmed its details yet.
      </Notice>,
    );
  }
  if (lookup?.done && lookup.failed.length) {
    const failed = lookup.failed;
    const fixes = failed
      .map(needsYou)
      .filter((f): f is string => !!f && f !== "Free copies need a contact email");
    const reach = failed.filter((f) => !needsYou(f));
    if (allOffline(failed)) {
      notices.push(
        <Notice key="offline" tone="warning">
          You're offline. Your vault works. Searching waits for the internet.
        </Notice>,
      );
    } else {
      fixes.forEach((fix) =>
        notices.push(
          <Notice
            key={fix}
            tone="warning"
            actions={
              <button type="button" className="text-button" onClick={shell.openSettings}>
                Sources and keys
              </button>
            }
          >
            {fix}.
          </Notice>,
        ),
      );
      if (reach.length) {
        const sources = reach.map((f) => f.source);
        const everyone = lookup.asked.length > 0 && lookup.asked.every((s) => sources.includes(s));
        const unpaywallOnly = sources.length === 1 && sources[0] === "Unpaywall" && !lookup.refresh;
        const text = everyone
          ? "Couldn't reach the sources. Nothing changed."
          : unpaywallOnly
            ? "Couldn't reach Unpaywall, so free copies weren't checked. The other details are up to date."
            : `${list(sources.map(couldntReach))}. The other details are up to date.`;
        notices.push(
          <Notice
            key="reach"
            tone="warning"
            actions={
              <button
                type="button"
                className="button secondary small"
                onClick={() => onRetry(sources)}
              >
                Retry
              </button>
            }
          >
            {text}
          </Notice>,
        );
      }
    }
  }
  if (!notices.length) return null;
  return <div className={`paper-notices${atTop ? " grow" : ""}`}>{notices}</div>;
}

/**
 * Where the paper is (PaperViewContent, D178): "Not saved yet · PubMed · Europe PMC" (the sources
 * that found it), "In your vault · inbox", "Inbox · saved 3 Dec 2026 · entered by hand".
 */
function StateLine({ target, paper }: { target: ViewTarget; paper: Paper | null }) {
  if (target.kind === "preview") {
    const mine = target.match && target.match.same === "Yes" && !target.match.deleted;
    return (
      <p className="state-line">
        {mine && target.match ? (
          <InVault status={target.match.status} />
        ) : (
          <span>
            Not saved yet · {target.record.sources.map((s) => sourceNames[s]).join(" · ")}
          </span>
        )}
      </p>
    );
  }
  if (!paper) return null;
  const byHand = !paper.details_verified && paper.record.sources.length === 0;
  return (
    <p className="state-line">
      <span>
        {paper.status === "Processed"
          ? "In your vault · processed"
          : `Inbox · saved ${day(paper.saved_at)}`}
        {byHand && " · entered by hand"}
      </span>
      {!paper.details_verified && <Unverified />}
    </p>
  );
}

/** One quiet line naming the sources being asked now (D150, D153); `role="status"`. */
function DetailsLine({ lookup }: { lookup: Lookup | null }) {
  const asking = lookup && !lookup.done ? lookup.pending : [];
  const text = asking.length
    ? `${lookup?.refresh ? "Refreshing details from" : "Looking up details in"} ${list(asking.map((s) => sourceNames[s]))}…`
    : "";
  return (
    <p className="details-line" role="status">
      {text && (
        <>
          <Spinner />
          {text}
        </>
      )}
    </p>
  );
}

function Authors({ names }: { names: string[] }) {
  const [open, setOpen] = useState(false);
  if (!names.length) return <p className="paper-authors caption">No authors listed</p>;
  const { shown, folded } = panelAuthors(names, open);
  return (
    <p className="paper-authors">
      <span>{shown.join(", ").replace(", …,", " …")}</span>
      {folded && (
        <>
          {" · "}
          <button type="button" className="text-button" onClick={() => setOpen(true)}>
            {names.length.toLocaleString("en")} authors
          </button>
        </>
      )}
      {open && names.length > 5 && (
        <>
          {" "}
          <button type="button" className="text-button" onClick={() => setOpen(false)}>
            Show fewer
          </button>
        </>
      )}
    </p>
  );
}

/**
 * The identifiers as one mono line (D150, D157): each a 24-tall button that copies its bare value.
 * "doi:", "PMID " and "OpenAlex " are labels on screen only.
 */
function Identifiers({
  record,
  onCopy,
}: {
  record: SourceRecord;
  onCopy: (what: string, value: string) => void;
}) {
  const ids: { what: string; label: string; value: string | null | undefined }[] = [
    { what: "DOI", label: "doi:", value: record.doi },
    { what: "PMID", label: "PMID ", value: record.pmid },
    { what: "PMCID", label: "", value: record.pmcid },
    { what: "OpenAlex ID", label: "OpenAlex ", value: record.openalex_id },
  ];
  const present = ids.filter((id) => id.value);
  if (!present.length) return null;
  return (
    <p className="identifiers">
      {present.map((id, i) => (
        <span key={id.what} className="identifier-item">
          <button
            type="button"
            className={`identifier${id.what === "DOI" ? " doi" : ""}`}
            aria-label={`Copy the ${id.what} ${id.value}`}
            onClick={() => onCopy(id.what, id.value!)}
          >
            <span aria-hidden="true">
              {id.label}
              {id.what === "DOI" ? breakableDoi(id.value!) : id.value}
            </span>
          </button>
          {/* The dot stays with the identifier before it, so a new line starts with one (S5). */}
          {i < present.length - 1 && (
            <span className="identifier-sep" aria-hidden="true">
              {"\u00a0·"}
            </span>
          )}
        </span>
      ))}
    </p>
  );
}

/** A long DOI may break after "/", ".", "(" or ":" (D157). */
function breakableDoi(doi: string): ReactNode[] {
  return doi.split(/(?<=[/.(:])/).flatMap((part, i) => (i ? [<wbr key={i} />, part] : [part]));
}

/** Under the identifiers: why there's no free copy (D150, D151, D153). No DOI, no line. */
function FreeCopyLine({
  paper,
  emailSaved,
  onSettings,
}: {
  paper: Paper;
  emailSaved: boolean;
  onSettings: () => void;
}) {
  const r = paper.record;
  if (!r.doi || r.best_oa_url) return null;
  if (!emailSaved)
    return (
      <p className="caption-line">
        Free copies need a contact email ·{" "}
        <button type="button" className="text-button" onClick={onSettings}>
          Sources and keys
        </button>
      </p>
    );
  if (r.oa_checked_at == null) return null;
  return (
    <p className="caption-line">No free copy found · Unpaywall, checked {day(r.oa_checked_at)}</p>
  );
}

/** Trial numbers: three chips, then "and N more", each opening its registry (D150, D160, D164). */
function Trials({ ids }: { ids: string[] }) {
  const [all, setAll] = useState(false);
  if (!ids.length) return null;
  const shown = all ? ids : ids.slice(0, 3);
  return (
    <p className="trials">
      {shown.map((id) => {
        // Where it opens is its accessible description, not a tooltip (D178).
        const { url, tooltip } = trialLink(id);
        return (
          <button
            key={id}
            type="button"
            className="trial-chip"
            aria-description={tooltip}
            onClick={() => void commands.openLink(url)}
          >
            {id}
            <Icon name="open-external" />
          </button>
        );
      })}
      {!all && ids.length > 3 && (
        <button type="button" className="text-button" onClick={() => setAll(true)}>
          and {(ids.length - 3).toLocaleString("en")} more
        </button>
      )}
    </p>
  );
}

/** The Abstract section: whole, capped at 64ch, a structured abstract's labels as `h4` (D150, D157). */
function Abstract({ record, waiting }: { record: SourceRecord; waiting: boolean }) {
  const [folded, setFolded] = useState(() => localStorage.getItem("folded:abstract") === "1");
  const toggle = () => {
    localStorage.setItem("folded:abstract", folded ? "0" : "1");
    setFolded(!folded);
  };
  const parts = record.abstract_parts;
  return (
    <section className="paper-section">
      <h3 className="section-heading">
        <button type="button" className="section-toggle" aria-expanded={!folded} onClick={toggle}>
          <Icon name={folded ? "chevron-right" : "chevron-down"} />
          Abstract
        </button>
      </h3>
      {!folded && (
        <div className="abstract">
          {parts.length ? (
            parts.map((part, i) => (
              <div key={i}>
                {part.label && <h4 className="abstract-label">{sentenceCase(part.label)}</h4>}
                <p>{part.text}</p>
              </div>
            ))
          ) : record.abstract ? (
            record.abstract.split("\n").map((p, i) => <p key={i}>{p}</p>)
          ) : waiting ? (
            <p className="caption-line">
              <Spinner /> Looking for an abstract…
            </p>
          ) : (
            <Empty compact icon="no-results">
              No abstract.
            </Empty>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * The panel's edge (D140, D121): its hairline at rest, a 2 px line on hover. A focusable separator
 * with its width in pixels: ← and → move it 16 (64 with Shift), Home and End go to the limits, a
 * double-click restores the default share. The share is kept on this device, never synced.
 */
function ResizeHandle() {
  const handle = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const canvas = () => handle.current?.closest<HTMLElement>(".canvas");
  const panel = () => handle.current?.parentElement;
  const apply = (share: number | null) => {
    const c = canvas();
    if (!c) return;
    if (share === null) {
      c.style.removeProperty("--panel-share");
      localStorage.removeItem("panel-share");
    } else {
      c.style.setProperty("--panel-share", String(share));
    }
    // Keep the share it shows, so dragging back answers at once (07).
    const shown = panel()?.getBoundingClientRect().width ?? 0;
    if (share !== null && c.clientWidth) {
      const kept = shown / c.clientWidth;
      c.style.setProperty("--panel-share", String(kept));
      localStorage.setItem("panel-share", String(kept));
    }
    setWidth(Math.round(shown));
  };
  useEffect(() => {
    const saved = localStorage.getItem("panel-share");
    const c = canvas();
    if (saved && c) c.style.setProperty("--panel-share", saved);
    // The value it announces follows the panel, also when the window changes size.
    const p = panel();
    if (!p || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    watch.observe(p);
    return () => watch.disconnect();
  }, []);
  const toWidth = (px: number) => {
    const c = canvas();
    if (c?.clientWidth) apply(px / c.clientWidth);
  };
  return (
    <div
      ref={handle}
      className="resize-handle"
      role="separator"
      aria-orientation="vertical"
      aria-label="Paper view width"
      aria-valuenow={width}
      tabIndex={0}
      onDoubleClick={() => apply(null)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 64 : 16;
        const keys: Record<string, () => void> = {
          ArrowLeft: () => toWidth(width + step),
          ArrowRight: () => toWidth(width - step),
          Home: () => toWidth(0),
          End: () => toWidth(10000),
        };
        if (keys[e.key]) {
          e.preventDefault();
          keys[e.key]();
        }
      }}
      onPointerDown={(e) => {
        const c = canvas();
        if (!c) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.classList.add("dragging");
        // From where you grabbed it: the panel keeps its width until the pointer moves (D178;
        // measuring from the canvas's edge snapped it wider on a page, where the panel ends
        // inside the page's column).
        const startX = e.clientX;
        const startWidth = panel()?.getBoundingClientRect().width ?? 0;
        const move = (m: PointerEvent) => toWidth(startWidth + startX - m.clientX);
        const up = () => {
          handle.current?.classList.remove("dragging");
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      }}
    />
  );
}
