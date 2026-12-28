// The paper view (S5, D150, D153, D157; from step 1.4 D184, D185): a panel on the right of a page,
// or over Home's ground beside the list pane. Its header holds the paper's verbs (Save for a
// preview; Process, then Read, for an Inbox paper nobody has started; Read and the processing
// checklist while processing), More and Close; under it the notices, the state line, the paper's
// details, its labels and trial numbers, its findings and categories once processing starts, what in
// your vault is related (step 1.6, D201), its links and attachments (step 1.5, D203), and the abstract.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  commands,
  type Attachment,
  type CategoryNode,
  type End,
  type LabelKind,
  type Link,
  type Match,
  type Paper,
  type Processing,
  type SourceError,
  type SourceRecord,
} from "../bindings.gen";
import {
  allOffline,
  couldntReach,
  day,
  isRetracted,
  list,
  fixAt,
  needsYou,
  noticeLink,
  openIn,
  panelAuthors,
  readReady,
  sentenceCase,
  sourceNames,
  trialLink,
} from "../lib/format";
import { duration, shortcut } from "../lib/dom";
import { needs, shownStatus } from "../lib/processing";
import {
  forgetMoment,
  holdMoment,
  momentTaken,
  playMoment,
  rememberOpened,
  startLookup,
  useLookup,
  useMoments,
  useShell,
  useVault,
  type Lookup,
} from "../state";
import { InVault, PanelLabels, Unverified } from "./badges";
import { addItems, type AddRequest } from "./attachmentMenu";
import { AttachmentsSection } from "./Attachments";
import { Checklist } from "./categories";
import { Findings } from "./Findings";
import { CategoryPicker } from "./Picker";
import { Empty, Notice, Unread } from "./feedback";
import { Icon, Spinner } from "./Icon";
import { Frame, PanelSkeleton, Section } from "./Frame";
import { useFresh } from "./fresh";
import { LinksSection } from "./Links";
import { LinkTo } from "./LinkTo";
import { RelatedSection } from "./Related";
import { MenuButton, type MenuItem } from "./overlays";
import { deletePaper } from "../adder";
import { kept, opened, undone } from "../lib/kept";
import { APP } from "../lib/app";

export type ViewTarget =
  { kind: "preview"; record: SourceRecord; match: Match | null } | { kind: "paper"; id: string };

/** What the paper's More menu does (Menu, D150). */
type MenuActions = {
  refresh: () => void;
  copy: (what: string, value: string) => void;
  edit?: (paper: Paper) => void;
  deleted?: (id: string) => void;
  /** Link to… (D199): in the paper view, where the popover has its place. */
  link?: () => void;
};

/**
 * The paper's More menu (Menu, D150): Refresh details, Copy DOI, Open in ›, Link to… (in the
 * paper view, step 1.5), Delete; a hand-entered paper: Edit details, Look it up again, Delete. The paper view and its row in the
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
          onSelect: () => void opened(commands.openLink(s.url)),
        })),
      });
  }
  if (paper && on.link) more.push({ label: "Link to…", icon: "add-link", onSelect: on.link });
  if (paper)
    more.push({
      label: "Delete",
      icon: "delete",
      danger: true,
      // On its row (D265).
      keys: on.link ? undefined : "Del",
      separatorBefore: true,
      onSelect: () => void deletePaper(paper.id).then(() => on.deleted?.(paper.id)),
    });
  return more;
}

/**
 * A row's More (PaperRow: on hover, focus and the selected row, D178): the paper's More menu. The
 * row has only what a list shows, so the paper loads each time the pointer or focus reaches the
 * button: a long list's rows don't each listen for changes.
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
  const load = () =>
    void commands.paper(id).then(
      (p) => setPaper(p),
      () => setPaper(null),
    );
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
  finding,
  related = 0,
  back,
  scrollTo = 0,
  onScroll,
  onOpen,
  onClose,
  save,
  onDeleted,
  onEdit,
  onAddIdentifier,
  onOpenCategory,
}: {
  target: ViewTarget;
  /** Changes when focus should go to the title: a paper opened by a click (D140, D156). */
  focusKey: number;
  /**
   * Followed here by a link to this finding (D200), or from a search result it's in (D211): it comes
   * into view, tinted, and takes the focus where the title would.
   */
  finding?: string | null;
  /** Goes up when the hint at save opens the paper: Related unfolds and takes the focus (D201). */
  related?: number;
  /** You came by a link: the way back, and where this was scrolled. */
  back?: { to: string; go: () => void } | null;
  scrollTo?: number;
  onScroll?: (top: number) => void;
  /** A link's other end; `from`: this paper's title, for Back. */
  onOpen?: (end: End, from: string) => void;
  onClose: () => void;
  /** A preview's Save, as its row has it (C6). */
  save?: ReactNode;
  onDeleted?: (id: string) => void;
  onEdit?: (paper: Paper) => void;
  onAddIdentifier?: (paper: Paper) => void;
  /** A category chip's click: its list in the list pane (CategoryChip). */
  onOpenCategory?: (id: string) => void;
}) {
  const shell = useShell();
  const [loaded, setPaper] = useState<Paper | null>(null);
  const [work, setWork] = useState<{ id: string; processing: Processing } | null>(null);
  const [nodes, setNodes] = useState<CategoryNode[]>([]);
  const [linked, setLinked] = useState<{ id: string; links: Link[] } | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const id = target.kind === "paper" ? target.id : null;
  // The paper shown is the one asked for: one loaded for an earlier target counts for nothing.
  const paper = loaded && loaded.id === id ? loaded : null;
  const links = linked && linked.id === id ? linked.links : [];
  // The page passes a new onClose on every redraw: kept in a ref, so the paper loads once per
  // paper and again only when the vault changes.
  const close = useRef(onClose);
  /** The one that couldn't be read (D258). */
  const [unread, setUnread] = useState<string | null>(null);
  useEffect(() => {
    close.current = onClose;
  });
  const load = useCallback(() => {
    if (!id) return;
    commands.paper(id).then(
      (p) => {
        setUnread(null);
        if (p.deleted) close.current();
        else setPaper(p);
      },
      () => {
        setPaper(null);
        setUnread(id);
      },
    );
    void commands.processing(id).then(
      (w) => setWork({ id, processing: w }),
      () => setWork(null),
    );
    void commands.categories().then(setNodes, () => {});
    void commands.links({ kind: "Paper", id }).then(
      (links) => setLinked({ id, links }),
      () => {},
    );
    void commands.attachments({ kind: "Paper", id }).then(setAttachments, () => {});
  }, [id]);
  useVault(load);
  const processing = work && work.id === id ? work.processing : null;
  const moment = useMoment(id, paper, processing);
  // P is the Process button's own key (D217): from the list or the paper, on the page that shows.
  const process = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (!process.current || process.current.closest("[hidden]") || !shortcut(e, "p")) return;
      e.preventDefault();
      process.current.click();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
  const lookup = useLookup(id);
  // Link to… offers the papers you opened last first (LinkTarget).
  const known = paper?.id;
  useEffect(() => {
    if (known) rememberOpened(known);
  }, [known]);
  const record = target.kind === "preview" ? target.record : paper?.record;

  const body = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const addFinding = useRef<HTMLButtonElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const placed = useRef<string | null>(null);
  /** The finding shown last, and whether the next one takes the focus. */
  const reached = useRef<string | null>(null);
  const toFinding = useRef(false);
  // Another paper starts at its top (D156); the scroll event clears the header's hairline.
  const preview = target.kind === "preview" ? target.record : null;
  useLayoutEffect(() => {
    // Coming Back, the effect below then puts it where it was.
    placed.current = null;
    reached.current = null;
    body.current?.scrollTo?.({ top: 0 });
  }, [id, preview]);
  // Once per request, when the title is there: the paper may still be loading.
  const focused = useRef(0);
  useLayoutEffect(() => {
    if (focusKey === focused.current || !title.current) return;
    focused.current = focusKey;
    if (finding) toFinding.current = true;
    else if (!related) title.current.focus({ preventScroll: scrollTo > 0 });
  });
  // Back: scrolled where it was, once its contents are in.
  useLayoutEffect(() => {
    if (!scrollTo || !paper || !processing || placed.current === paper.id) return;
    placed.current = paper.id;
    body.current?.scrollTo?.({ top: scrollTo });
  });
  // A finding you followed a link to: in view, focused, and tinted for a moment (D200).
  const [found, setFound] = useState<string | null>(null);
  useEffect(() => {
    if (!finding || !processing || (reached.current === finding && !toFinding.current)) return;
    const at = body.current?.querySelector<HTMLElement>(`[data-finding="${finding}"]`);
    if (!at) return;
    reached.current = finding;
    at.scrollIntoView?.({ block: "center" });
    // ↑ ↓ through the results shows it and leaves the focus in the list, as with a title.
    if (toFinding.current) at.focus({ preventScroll: true });
    toFinding.current = false;
    setFound(finding);
  }, [finding, processing, focusKey]);
  useEffect(() => {
    if (!found) return;
    const over = window.setTimeout(() => setFound(null), 2000);
    return () => window.clearTimeout(over);
  }, [found]);

  // Linking (D199): Link to… from this paper or one of its findings, under what opened it.
  const [linking, setLinking] = useState<{
    from: End;
    at: { current: HTMLElement | null };
  } | null>(null);
  const { fresh, made, mark } = useFresh();
  const [adding, setAdding] = useState<(AddRequest & { finding: string }) | null>(null);

  if (!record) {
    return (
      <Frame onClose={onClose} header={null} back={back}>
        <div className="paper-body">
          {unread === id ? (
            <Unread compact title="Couldn't open this paper" onRetry={load} />
          ) : (
            <PanelSkeleton />
          )}
        </div>
      </Frame>
    );
  }

  const refresh = (only: SourceError["source"][] | null) => {
    if (!paper) return;
    startLookup(paper.id, true);
    void commands.refreshDetails(paper.id, only);
  };
  const end = (over: Partial<End> = {}): End => ({
    kind: "Paper",
    id: paper?.id ?? "",
    text: record.title,
    paper: paper?.id ?? null,
    number: null,
    authors: record.authors.map((a) => a.name),
    year: record.year ?? null,
    status: paper?.status ?? null,
    retraction: paper?.labels.retraction ?? "none",
    lead: null,
    resolved_by: null,
    ...over,
  });
  const linkFrom = (from: End, at: HTMLElement | null) => setLinking({ from, at: { current: at } });
  /** Link to… and Add attachment, in a finding's More (step 1.5). */
  const findingItems = (finding: string): MenuItem[] => [
    {
      label: "Link to…",
      icon: "add-link",
      onSelect: () => {
        const at = processing?.findings.findIndex((f) => f.id === finding) ?? 0;
        const words = processing?.findings[at]?.blocks.find((b) => b.kind === "Takeaway")?.text;
        linkFrom(
          end({ kind: "Finding", id: finding, number: at + 1, text: words ?? "" }),
          document.activeElement as HTMLElement | null,
        );
      },
    },
    {
      label: "Add attachment",
      icon: "attachment",
      items: addItems((what) => setAdding((a) => ({ what, n: (a?.n ?? 0) + 1, finding }))),
    },
  ];
  const deleteFinding = (finding: string) =>
    void kept(() => commands.deleteFinding(finding), "Couldn't delete the finding.").then(() => {
      addFinding.current?.focus();
      shell.toast({
        text: "Deleted a finding",
        action: {
          label: "Undo",
          undo: true,
          run: () => undone(() => commands.restoreFinding(finding)),
        },
      });
    });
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
    link: () => linkFrom(end(), document.activeElement as HTMLElement | null),
  });

  const header = (
    <>
      <div className="paper-verbs">
        {save}
        {moment.process && (
          <button
            ref={process}
            type="button"
            className="button primary"
            aria-keyshortcuts="P"
            onClick={moment.start}
          >
            Process
          </button>
        )}
        {read && (
          <button
            type="button"
            // Secondary: Save comes first on a preview, Process (step 1.4) in the Inbox (S5).
            className="button secondary"
            onClick={() => void opened(commands.openLink(read.url))}
          >
            <Icon name="open-external" />
            {read.kind === "FreeCopy"
              ? "Read free copy"
              : read.kind === "Publisher"
                ? "Read at publisher"
                : "Open link"}
          </button>
        )}
        {moment.checklist && (
          <Checklist
            takeaway={moment.takeaway}
            category={moment.category}
            held={moment.held}
            leaving={moment.leaving}
          />
        )}
      </div>
      {more.length > 0 && <MenuButton label="More" icon="more" items={more} />}
    </>
  );

  const relatedSection = paper && processing && (
    <RelatedSection
      key={`related-${paper.id}`}
      from={end()}
      links={links}
      processed={!moment.editing}
      reveal={related}
      onOpen={(far) => onOpen?.(far, record.title)}
    />
  );
  const abstract = <Abstract key="abstract" record={record} waiting={!!lookup && !lookup.done} />;
  return (
    <Frame onClose={onClose} header={header} back={back} scrolled={scrolled}>
      <div
        className="paper-body"
        ref={body}
        onScroll={(e) => {
          setScrolled(e.currentTarget.scrollTop > 0);
          onScroll?.(e.currentTarget.scrollTop);
        }}
      >
        {paper && moment.back && (
          <div className="paper-notices">
            <Notice tone="info">Back in the Inbox · {moment.back}</Notice>
          </div>
        )}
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
          <StateLine target={target} paper={paper} held={moment.held} />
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
              onSettings={() => shell.openSettings(fixAt("Unpaywall"))}
            />
          )}
          <PanelLabels
            shown={paper ? paper.labels : record.labels}
            sources={record.labels}
            own={paper?.own}
            onSet={
              paper
                ? (label: LabelKind, value) =>
                    void kept(
                      () => commands.setLabel(paper.id, label, value),
                      "Couldn't save the label.",
                    )
                : undefined
            }
          />
          <Trials ids={record.trial_ids} />
          {/* One list, so a section keeps its state when Process turns the order round (D108, D203). */}
          {[
            ...(moment.sections || !paper ? [] : [abstract]),
            ...(paper && processing && moment.sections
              ? [
                  <Section
                    key="findings"
                    kind="findings"
                    label="Findings"
                    count={processing.findings.length}
                    open={moment.started || !!finding}
                    reveal={moment.focusDraft + moment.addRequest}
                    action={
                      <>
                        <button
                          ref={addFinding}
                          type="button"
                          className="button quiet small"
                          onClick={moment.addFinding}
                        >
                          <Icon name="add" />
                          Add finding
                        </button>
                        {/* A single finding has no header of its own: its menu is the section's. */}
                        {processing.findings.length === 1 && (
                          <MenuButton
                            label="More: Finding"
                            icon="more"
                            className="button quiet icon-only small"
                            items={[
                              ...findingItems(processing.findings[0].id),
                              {
                                label: "Delete finding",
                                icon: "delete",
                                danger: true,
                                onSelect: () => deleteFinding(processing.findings[0].id),
                              },
                            ]}
                          />
                        )}
                      </>
                    }
                  >
                    <Findings
                      paper={paper.id}
                      findings={processing.findings}
                      editing={moment.editing}
                      draft={processing.findings.length === 0}
                      focusDraft={moment.focusDraft}
                      addRequest={moment.addRequest}
                      onDelete={deleteFinding}
                      more={findingItems}
                      links={links}
                      attachments={attachments}
                      adding={adding}
                      found={found}
                      onOpen={(far) => onOpen?.(far, record.title)}
                      onWorking={moment.typing}
                    />
                  </Section>,
                  relatedSection,
                  <Section
                    key="categories"
                    kind="categories"
                    label="Categories"
                    count={processing.categories.length}
                  >
                    <CategoryPicker
                      paper={paper.id}
                      chosen={processing.categories}
                      nodes={nodes}
                      processed={!moment.editing}
                      onOpen={onOpenCategory}
                    />
                  </Section>,
                ]
              : [relatedSection]),
            ...(paper
              ? [
                  <LinksSection
                    key="links"
                    node={{ kind: "Paper", id: paper.id }}
                    links={links}
                    fresh={fresh}
                    made={made}
                    onLink={(button) => linkFrom(end(), button)}
                    onOpen={(far) => onOpen?.(far, record.title)}
                  />,
                  <AttachmentsSection
                    key="attachments"
                    owner={{ kind: "Paper", id: paper.id }}
                    attachments={attachments}
                  />,
                ]
              : []),
            ...(moment.sections || !paper ? [abstract] : []),
          ]}
        </div>
      </div>
      {linking && (
        <LinkTo
          anchor={linking.at}
          from={linking.from}
          onClose={() => setLinking(null)}
          onLinked={(link) => mark(link.id)}
        />
      )}
    </Frame>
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
  if (isRetracted(retraction)) {
    notices.push(
      <div key="banner" className="retraction-banner" role="region" aria-label="Retraction">
        <Icon name="error" />
        <span>
          {retraction === "retracted"
            ? `A source ${APP} checks lists this paper as retracted.`
            : `A source ${APP} checks lists this preprint as withdrawn.`}
        </span>
        {link && (
          <button
            type="button"
            className="text-button on-danger"
            onClick={() => void opened(commands.openLink(link))}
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
              onClick={() => void opened(commands.openLink(link))}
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
      .map((f) => ({ source: f.source, fix: needsYou(f) }))
      .filter(({ fix }) => fix && fix !== "Free copies need a contact email");
    const reach = failed.filter((f) => !needsYou(f));
    if (allOffline(failed)) {
      notices.push(
        <Notice key="offline" tone="warning">
          You're offline. Your vault works. Searching waits for the internet.
        </Notice>,
      );
    } else {
      fixes.forEach(({ source, fix }) =>
        notices.push(
          <Notice
            key={fix}
            tone="warning"
            actions={
              <button
                type="button"
                className="text-button"
                onClick={() => shell.openSettings(fixAt(source))}
              >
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
function StateLine({
  target,
  paper,
  held,
}: {
  target: ViewTarget;
  paper: Paper | null;
  /** Its moment waits while you type (D184): it still says Inbox. */
  held: boolean;
}) {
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
        {shownStatus(paper.status, held) === "Processed"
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
    // Always there, so it's announced when it fills; it takes no room while it's empty (D153).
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
 * Its name is "Copy" and what it shows, so saying what you see works (D268).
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
            aria-label={`Copy ${id.label}${id.value}`}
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
            onClick={() => void opened(commands.openLink(url))}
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
  const parts = record.abstract_parts;
  return (
    <Section kind="abstract" label="Abstract">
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
    </Section>
  );
}

/**
 * Processing and its moment (S6, D184). Process starts it: Findings and Categories appear above the
 * abstract, finding 1 is a draft with its takeaway focused. The core makes the paper processed as
 * soon as it has a takeaway and a category; the moment plays then, but never under your typing:
 * if the takeaway completes it, it waits until you leave the takeaway. Nothing reflows while the
 * paper stays open: a paper opened processed shows cards and chips, one processed while open keeps
 * the editor and the picker until you next open it.
 */
function useMoment(id: string | null, paper: Paper | null, processing: Processing | null) {
  const shell = useShell();
  const [started, setStarted] = useState<string | null>(null);
  const [focusDraft, setFocusDraft] = useState(0);
  const [addRequest, setAddRequest] = useState(0);
  const [leaving, setLeaving] = useState(false);
  // How the paper was when it opened decides cards or the editor until it opens again.
  const [opened, setOpened] = useState<{ id: string; processed: boolean } | null>(null);
  const last = useRef<{ id: string; status: string } | null>(null);
  const typingNow = useRef(false);
  const waiting = useRef(false);
  const ready = paper && paper.id === id;
  if (ready && opened?.id !== id) {
    setOpened({ id: paper.id, processed: paper.status === "Processed" });
    setStarted(null);
  }

  const takeaway = !!processing?.findings.some((f) =>
    f.blocks.some((b) => b.kind === "Takeaway" && b.text.trim()),
  );
  const category = !!processing?.categories.length;
  // Like the lists, the paper view shows it in the Inbox until its moment plays.
  const moments = useMoments();
  const held = !!id && moments.held.has(id);
  const processed = !!paper && shownStatus(paper.status, held) === "Processed";

  const play = useCallback(() => {
    if (!id) return;
    waiting.current = false;
    playMoment(id);
    setLeaving(true);
    window.setTimeout(() => setLeaving(false), duration("base-exit"));
    // On the map the dot itself says so (D93, D136).
    if (!shell.onMap)
      shell.toast({
        text: "Processed",
        action: { label: "See it on the map", run: () => shell.go("map", { show: id }) },
      });
  }, [id, shell]);

  // The status as it changes while the paper is open.
  useEffect(() => {
    if (!paper || !id || paper.id !== id) return;
    const before = last.current?.id === id ? last.current.status : null;
    last.current = { id, status: paper.status };
    if (before === "Inbox" && paper.status === "Processed") {
      if (typingNow.current || momentTaken(id)) {
        waiting.current = typingNow.current;
        if (waiting.current) holdMoment(id, true);
      } else play();
    } else if (before !== "Inbox" && paper.status === "Inbox") {
      forgetMoment(id);
    }
  }, [paper, id, play]);

  const typing = useCallback(
    (on: boolean) => {
      typingNow.current = on;
      if (!id) return;
      if (on && !processed && category) holdMoment(id);
      if (!on) {
        if (waiting.current) play();
        else if (!processed) forgetMoment(id);
      }
    },
    [id, processed, category, play],
  );

  const has = !!processing && (processing.findings.length > 0 || processing.categories.length > 0);
  const sections = processed || has || started === id;
  const editing = !(opened?.id === id && opened.processed);
  return {
    process: !!ready && !processed && !sections,
    checklist: !!ready && ((!processed && sections) || leaving),
    leaving,
    held,
    takeaway,
    category,
    sections,
    started: started === id,
    editing,
    focusDraft,
    addRequest,
    back: ready && paper.back && !processed ? needs(takeaway, category) : "",
    start: () => {
      setStarted(id);
      setFocusDraft((n) => n + 1);
    },
    addFinding: () => setAddRequest((n) => n + 1),
    typing,
  };
}
