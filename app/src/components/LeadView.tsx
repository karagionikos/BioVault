// A lead (C13, D206–D209): a claim you heard, kept until you find its paper. Its mark and its More,
// and the lead in the paper view: the state line, the claim edited in place, its links and its
// attachments. A new lead keeps nothing until its claim has text.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  commands,
  type Attachment,
  type End,
  type Lead,
  type Link,
  type NodeRef,
} from "../bindings.gen";
import { DiscardDialog } from "../dialogs/CompareDialog";
import { count } from "../lib/format";
import { failure } from "../lib/kept";
import { address, leadLine, resolver } from "../lib/links";
import { RetractionBadge } from "./badges";
import { afterLeaving, leaving, useShell, useVault } from "../state";
import { AttachmentsSection } from "./Attachments";
import { Empty, Unread } from "./feedback";
import { Frame, PanelSkeleton, Section } from "./Frame";
import { Icon } from "./Icon";
import { LinksSection } from "./Links";
import { LinkTo } from "./LinkTo";
import { leadMenu, reopen, type LeadAsk } from "./leads";
import { MenuButton } from "./overlays";
import { useFresh } from "./fresh";

const LONGEST = 1000;

/** The map's ◇ at the status dot's size (StatusMark, D206). */
export function LeadMark({ resolved }: { resolved?: boolean }) {
  return (
    <span
      className={`lead-mark${resolved ? " resolved" : ""}`}
      role="img"
      aria-label={resolved ? "Lead, resolved" : "Lead, open"}
    />
  );
}

export function LeadView({
  id,
  link: startLink,
  focusKey,
  ask,
  back,
  scrollTo,
  onClose,
  onCreated,
  onDelete,
  onOpen,
  onScroll,
}: {
  /** `null`: a new lead, kept once its claim has text. */
  id: string | null;
  /** The link a new lead starts from (Add link, D209). */
  link?: string | null;
  focusKey: number;
  ask?: LeadAsk;
  back?: { to: string; go: () => void } | null;
  /** Where it was scrolled, coming Back to it. */
  scrollTo?: number;
  onClose: () => void;
  onCreated?: (lead: Lead) => void;
  onDelete: (lead: Lead) => void;
  onOpen: (end: End, from: string) => void;
  onScroll?: (top: number) => void;
}) {
  const shell = useShell();
  const [loaded, setLead] = useState<Lead | null>(null);
  const [linked, setLinked] = useState<{ id: string; links: Link[] } | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const lead = id && loaded?.id === id ? loaded : null;
  const links = linked && linked.id === id ? linked.links : [];
  /** The one that couldn't be read (D258). */
  const [unread, setUnread] = useState<string | null>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const load = useCallback(() => {
    if (!id) return;
    const node: NodeRef = { kind: "Lead", id };
    commands.lead(id).then(
      (l) => {
        setUnread(null);
        if (l.deleted) close.current();
        else setLead(l);
      },
      () => {
        setLead(null);
        setUnread(id);
      },
    );
    void commands.links(node).then(
      (links) => setLinked({ id, links }),
      () => {},
    );
    void commands.attachments(node).then(setAttachments, () => {});
  }, [id]);
  useVault(load);

  const [editing, setEditing] = useState(!id);
  // The lead you just wrote stays in its field: it was kept under your typing.
  const [mine, setMine] = useState<string | null>(null);
  const [seen, setSeen] = useState(id);
  if (id !== seen) {
    setSeen(id);
    if (id !== mine || !id) setEditing(!id);
  }
  const claim = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const focused = useRef(0);
  useLayoutEffect(() => {
    if (focusKey === focused.current || !claim.current) return;
    focused.current = focusKey;
    claim.current.focus();
  });
  const placed = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!lead || placed.current === lead.id) return;
    placed.current = lead.id;
    body.current?.scrollTo?.({ top: scrollTo ?? 0 });
  });

  const plus = useRef<HTMLDivElement>(null);
  /** Link to… is open, under what opened it. */
  const [linking, setLinking] = useState<{ current: HTMLElement | null } | null>(null);
  const { fresh, made, mark } = useFresh();
  const linkFrom = (at: HTMLElement | null) => setLinking({ current: at });
  // Link to… and Edit claim from its row.
  const [asked, setAsked] = useState<LeadAsk>(null);
  useEffect(() => {
    if (!ask || !lead || asked === ask) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- it opens once the lead has loaded
    setAsked(ask);
    if (ask.what === "edit") setEditing(true);
    else linkFrom(plus.current?.querySelector<HTMLElement>(".section-heading .button") ?? null);
  }, [ask, asked, lead]);

  const items = lead
    ? leadMenu(lead, {
        link: () => linkFrom(document.activeElement as HTMLElement | null),
        edit: () => setEditing(true),
        reopen: () => reopen(shell, lead.id),
        delete: () => onDelete(lead),
      })
    : [];
  const self: End | null = lead && {
    kind: "Lead",
    id: lead.id,
    text: lead.text,
    paper: null,
    number: null,
    authors: [],
    year: null,
    status: null,
    retraction: "none",
    lead: lead.state,
    resolved_by: lead.resolved_by?.id ?? null,
  };
  const resolved = lead?.state === "Resolved";

  return (
    <Frame
      label="Lead"
      close="Close the lead"
      back={back}
      onClose={() => afterLeaving(onClose)}
      scrolled={scrolled}
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).closest("input,textarea,[role=row],.popover,.menu")) return;
        if (e.key === "F2" && lead) {
          e.preventDefault();
          setEditing(true);
        } else if (e.key === "Delete" && lead) {
          e.preventDefault();
          onDelete(lead);
        }
      }}
      header={
        <>
          <div className="paper-verbs" />
          {items.length > 0 && <MenuButton label="More" icon="more" items={items} />}
        </>
      }
    >
      <div
        className="paper-body"
        ref={body}
        onScroll={(e) => {
          setScrolled(e.currentTarget.scrollTop > 0);
          onScroll?.(e.currentTarget.scrollTop);
        }}
      >
        {!lead &&
          id &&
          (unread === id ? (
            <Unread compact title="Couldn't open this lead" onRetry={load} />
          ) : (
            <PanelSkeleton />
          ))}
        <div className="paper-content">
          {(lead || !id) && (
            <>
              <p className={`state-line lead-state${resolved ? " resolved" : ""}`}>
                <Icon name="lead" />
                <span>{lead ? leadLine(lead) : "New lead"}</span>
                <RetractionBadge value={lead ? resolver(lead)?.retraction : undefined} />
              </p>
              {editing ? (
                <ClaimEditor
                  key={lead && lead.id !== mine ? lead.id : "mine"}
                  lead={lead}
                  link={startLink ?? null}
                  isNew={!lead || lead.id === mine}
                  onCreated={(made) => {
                    setMine(made.id);
                    setLead(made);
                    onCreated?.(made);
                  }}
                  onDiscard={onClose}
                  onDone={(text, byKey) => {
                    // What you wrote shows at once; the reload brings the core's.
                    if (text) setLead((l) => l && { ...l, text });
                    setMine(null);
                    setEditing(false);
                    if (byKey) focused.current = -1;
                  }}
                />
              ) : (
                <h2
                  ref={claim}
                  tabIndex={-1}
                  className={`claim your-words${resolved ? " resolved" : ""}`}
                  onClick={() => setEditing(true)}
                >
                  {lead?.text}
                </h2>
              )}
              {lead && self ? (
                <>
                  <div ref={plus}>
                    <LinksSection
                      node={{ kind: "Lead", id: lead.id }}
                      links={links}
                      fresh={fresh}
                      made={made}
                      onLink={linkFrom}
                      onOpen={(end) => onOpen(end, lead.text)}
                    />
                  </div>
                  <AttachmentsSection
                    owner={{ kind: "Lead", id: lead.id }}
                    attachments={attachments}
                  />
                </>
              ) : (
                <DraftSections link={startLink ?? null} />
              )}
            </>
          )}
        </div>
      </div>
      {linking && self && (
        <LinkTo
          anchor={linking}
          from={self}
          onClose={() => setLinking(null)}
          onLinked={(l) => mark(l.id)}
        />
      )}
    </Frame>
  );
}

/** A new lead's sections before it's kept: what it will hold, and the link it starts from. */
function DraftSections({ link }: { link: string | null }): ReactNode {
  const at = link ? address(link) : null;
  const later = (words: string) => (
    <button type="button" className="button quiet small" disabled>
      <Icon name="add" />
      {words}
    </button>
  );
  return (
    <>
      <Section kind="links" label="Links" action={later("Link")}>
        <Empty compact icon="add-link" title="Not linked yet">
          Link a paper or a finding to it, and the lead is resolved.
        </Empty>
      </Section>
      <Section
        kind="attachments"
        label="Attachments"
        count={at ? 1 : 0}
        action={later("Attachment")}
      >
        {at ? (
          <div className="attachment-row">
            <span className="attachment-mark">
              <Icon name="attachment" size="m" />
            </span>
            <div className="attachment-body">
              <span className="attachment-name">{at.site}</span>
              {at.rest && <span className="link-meta one-line">{at.rest}</span>}
            </div>
          </div>
        ) : (
          <Empty compact icon="attachment" title="No attachments">
            Add where you heard it: a link, or an image of it.
          </Empty>
        )}
      </Section>
    </>
  );
}

/**
 * The claim in its field (D207): 1 to 1,000 characters. A new lead is kept as soon as it has text and
 * then saves as you type; an existing one is saved when you leave it, Esc puts it back, and an
 * emptied claim puts the old one back.
 */
function ClaimEditor({
  lead,
  link,
  isNew,
  onCreated,
  onDiscard,
  onDone,
}: {
  lead: Lead | null;
  link: string | null;
  isNew: boolean;
  onCreated: (lead: Lead) => void;
  onDiscard: () => void;
  /** `text`: the claim it saved, if it did. `byKey`: Enter or Esc ended it, so the claim is focused. */
  onDone: (text: string | null, byKey: boolean) => void;
}) {
  const shell = useShell();
  const [text, setText] = useState(lead?.text ?? "");
  const [asking, setAsking] = useState<((go: boolean) => void) | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const kept = useRef(lead?.id ?? null);
  const sent = useRef(lead?.text ?? "");
  // What the next save starts from: a claim that arrives meanwhile isn't taken (docs/05, D214).
  const version = useRef(lead?.text_version ?? "");
  const writing = useRef<Promise<void> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const over = useRef(false);
  const typed = !!text.trim();
  useLayoutEffect(() => {
    const el = field.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);

  /** Whether the claim is safe: saved, or nothing to save. */
  const save = async (value: string): Promise<boolean> => {
    window.clearTimeout(timer.current);
    // One at a time: the lead is made once.
    while (writing.current) await writing.current;
    const claim = value.trim();
    if (!claim || claim === sent.current) return true;
    let done = () => {};
    writing.current = new Promise((resolve) => (done = resolve));
    try {
      if (kept.current) {
        const saved = await commands.setLeadText(kept.current, claim, version.current);
        version.current = saved.text_version;
      } else {
        const made = await commands.createLead(claim, link);
        kept.current = made.id;
        version.current = made.text_version;
        onCreated(made);
      }
      sent.current = claim;
      return true;
    } catch (why) {
      const again = () => void save(field.current?.value ?? value);
      shell.toast(failure(why, "Couldn't save the lead.", again, "Your words are still here."));
      return false;
    } finally {
      writing.current = null;
      done();
    }
  };
  // A lead with a link but no claim asks before it goes (D209).
  const ask = () =>
    link && !kept.current && !typed
      ? new Promise<boolean>((resolve) => setAsking(() => resolve))
      : Promise.resolve(true);
  useEffect(() => {
    if (!isNew || !link) return;
    leaving.guard = ask;
    return () => {
      if (leaving.guard === ask) leaving.guard = null;
    };
  });
  const discard = () =>
    void ask().then((go) => {
      if (!go) return;
      over.current = true;
      leaving.guard = null;
      onDiscard();
    });
  const finish = async (keep: boolean, byKey: boolean) => {
    if (over.current) return;
    over.current = true;
    if (!keep) onDone(null, byKey);
    // A refused save keeps the field and your words, to try again.
    else if (await save(text)) onDone(text.trim() || null, byKey);
    else over.current = false;
  };
  // Closing the lead takes the field away with no blur: that's leaving it too.
  const left = useRef(() => {});
  useEffect(() => {
    left.current = () => {
      if (!over.current && typed) void save(text);
    };
  });
  useEffect(() => () => left.current(), []);

  const hint = !typed
    ? lead
      ? "A lead needs its claim · leaving puts the old one back"
      : "Nothing is kept until the claim has text · Esc discards it"
    : isNew
      ? "Saved as you type"
      : "Saved when you leave it · Esc puts it back";
  return (
    <div className="claim-editor">
      <textarea
        ref={field}
        rows={1}
        maxLength={LONGEST}
        aria-label="Claim"
        placeholder="The claim, as you heard it"
        className="claim your-words"
        value={text}
        onChange={(e) => {
          const value = e.target.value;
          setText(value);
          window.clearTimeout(timer.current);
          if (isNew && value.trim())
            timer.current = window.setTimeout(() => void save(value), kept.current ? 400 : 0);
        }}
        onBlur={(e) => {
          // Not left: another window in front. A draft with nothing typed waits: it goes when you
          // open something else, or with Esc.
          if (e.target === document.activeElement || (!typed && !lead)) return;
          void finish(true, false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            if (!typed && !lead) discard();
            else void finish(isNew, true);
          } else if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (typed) void finish(true, true);
          }
        }}
      />
      <p className="caption claim-hint">
        <span>{hint}</span>
        {text.length >= LONGEST - 100 && (
          <span className="count" role="status">
            {count(text.length)} / {count(LONGEST)}
          </span>
        )}
      </p>
      {asking && (
        <DiscardDialog
          title="Discard this lead?"
          keep="Keep editing"
          onCancel={() => {
            asking(false);
            setAsking(null);
            window.setTimeout(() => field.current?.focus());
          }}
          onDiscard={() => {
            asking(true);
            setAsking(null);
          }}
        >
          Its link goes too.
        </DiscardDialog>
      )}
    </div>
  );
}
