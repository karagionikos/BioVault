// A paper's or a lead's links (LinkList, C11, D200): grouped by type, the one-way types split by
// direction; and a finding's own links as compact rows on its card.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { commands, type End, type Link, type NodeRef } from "../bindings.gen";
import { endMeta, groupLinks, oneWay, seenFrom, typeOf, wordsFrom } from "../lib/links";
import { count, noticeWords } from "../lib/format";
import { useShell, type Shell } from "../state";
import { RetractionBadge } from "./badges";
import { Empty } from "./feedback";
import { Section } from "./Frame";
import { Icon } from "./Icon";
import { ChangeType } from "./LinkTo";
import { MenuButton, type MenuItem } from "./overlays";
import { useLeaving } from "./fresh";
import { useRowGrid } from "./rowGrid";

/** To Trash, "Moved the link to Trash · Undo" (D200), from its row's More and its Del. */
function deleteLink(shell: Shell, id: string) {
  void commands.deleteLink(id).then(
    () =>
      shell.toast({
        text: "Moved the link to Trash",
        action: {
          label: "Undo",
          undo: true,
          // Refused when the two share a link of that type again: the core says so.
          run: () =>
            void commands
              .restoreLink(id)
              .catch((why: unknown) => shell.toast({ text: String(why), icon: "error" })),
        },
      }),
    () => shell.toast({ text: "Couldn't delete the link. Nothing changed.", icon: "error" }),
  );
}

export function LinksSection({
  node,
  links,
  fresh,
  made,
  onLink,
  onOpen,
}: {
  node: NodeRef;
  links: Link[];
  /** The link just made: its row is tinted for 2 s. */
  fresh: string | null;
  /** Goes up with each link made here, to unfold the section. */
  made: number;
  /** "+ Link": Link to… under the button. */
  onLink: (button: HTMLElement) => void;
  onOpen: (end: End) => void;
}) {
  const shell = useShell();
  const [editing, setEditing] = useState<string | null>(null);
  /** The link whose type is changing, and the button Change type… opened from. */
  const [changing, setChanging] = useState<{
    id: string;
    at: { current: HTMLElement | null };
  } | null>(null);
  const byId = (id: string) => links.find((l) => l.id === id);
  const { shown, leaving, leave } = useLeaving(links);
  const grid = useRowGrid({
    open: (id) => byId(id) && onOpen(seenFrom(byId(id)!, node).far),
    edit: setEditing,
    remove: (id) => {
      leave(id);
      deleteLink(shell, id);
    },
  });
  const changed = changing && byId(changing.id);
  const pair = (l: Link) => {
    const { near, far } = seenFrom(l, node);
    return `${near.kind}${near.id}${far.kind}${far.id}`;
  };
  return (
    <Section
      kind="links"
      label="Links"
      count={links.length}
      reveal={made}
      action={
        <button
          type="button"
          className="button quiet small"
          aria-haspopup="dialog"
          onClick={(e) => onLink(e.currentTarget)}
        >
          <Icon name="add" />
          Link
        </button>
      }
    >
      {shown.length === 0 ? (
        node.kind === "Lead" ? (
          <Empty compact icon="add-link" title="Not linked yet">
            Link a paper or a finding to it, and the lead is resolved.
          </Empty>
        ) : (
          <Empty compact icon="add-link" title="No links yet">
            Link this paper to another paper, to a finding or to a lead.
          </Empty>
        )
      ) : (
        <div role="grid" aria-label="Links" className="link-rows" {...grid.props}>
          {groupLinks(shown, node).map((group) => (
            <div key={group.key} role="rowgroup" aria-label={group.words}>
              <p className={`link-group${group.back ? " back" : ""}`} aria-hidden="true">
                <Icon name={typeOf(group.kind).icon} />
                {group.words}
                <span className="count">{count(group.links.length)}</span>
              </p>
              {group.links.map((link) => {
                const { near, far } = seenFrom(link, node);
                const items: MenuItem[] = [
                  {
                    label: "Open",
                    keys: "Enter",
                    onSelect: () => onOpen(far),
                  },
                  {
                    label: "Change type…",
                    onSelect: () =>
                      setChanging({
                        id: link.id,
                        at: { current: document.activeElement as HTMLElement | null },
                      }),
                  },
                  {
                    label: "Edit note",
                    keys: "F2",
                    onSelect: () => setEditing(link.id),
                  },
                ];
                if (oneWay(link.kind))
                  items.push({
                    label: "Swap direction",
                    onSelect: () =>
                      void commands
                        .changeLink(link.id, link.kind, true, null, link.note_version)
                        .catch(() =>
                          shell.toast({
                            text: "Couldn't swap the link. Nothing changed.",
                            icon: "error",
                          }),
                        ),
                  });
                items.push({
                  label: "Delete",
                  icon: "delete",
                  keys: "Del",
                  danger: true,
                  separatorBefore: true,
                  onSelect: () => grid.remove(link.id),
                });
                const notice = noticeWords(far.retraction);
                const resolvedThis =
                  node.kind === "Lead" && near.resolved_by === link.id && near.lead === "Resolved";
                return (
                  <div
                    key={link.id}
                    role="row"
                    data-key={link.id}
                    tabIndex={-1}
                    aria-label={`${wordsFrom(link.kind, !group.back)}: ${far.text}${notice ? `${/[.?!]$/.test(far.text) ? "" : "."} ${notice}.` : ""}`}
                    className={`link-row${fresh === link.id ? " fresh" : ""}${leaving.has(link.id) ? " leaving" : ""}`}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest(".row-actions,textarea")) return;
                      onOpen(far);
                    }}
                  >
                    <div role="gridcell" className="link-body">
                      {far.kind === "Paper" ? (
                        <span className="row-title">{far.text || "Untitled"}</span>
                      ) : (
                        <span className={`row-words${far.lead === "Resolved" ? " resolved" : ""}`}>
                          {far.kind === "Lead" && <Icon name="lead" />}
                          <span className="clamp">{far.text}</span>
                        </span>
                      )}
                      <span className="link-meta">
                        {near.kind === "Finding" && (
                          <span className="stronger">From your finding {near.number ?? 1} · </span>
                        )}
                        <RetractionBadge value={far.retraction} />
                        {endMeta(far, link)}
                        {resolvedThis && " · resolved this lead"}
                      </span>
                      {editing === link.id ? (
                        <WordsField
                          label="Note"
                          start={link.note}
                          version={link.note_version}
                          placeholder="Why they're linked, in your words"
                          save={(note, base) => commands.setLinkNote(link.id, note, base)}
                          onDone={() => setEditing(null)}
                        />
                      ) : (
                        link.note && <span className="link-note">{link.note}</span>
                      )}
                    </div>
                    <div role="gridcell" className="row-actions">
                      <MenuButton
                        label="More"
                        icon="more"
                        className="button quiet icon-only small"
                        items={items}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
      {changing && changed && (
        <ChangeType
          anchor={changing.at}
          link={changed}
          near={seenFrom(changed, node).near}
          taken={links
            .filter((l) => l.id !== changed.id && pair(l) === pair(changed))
            .map((l) => l.kind)}
          onClose={() => setChanging(null)}
        />
      )}
    </Section>
  );
}

/**
 * Your words edited in place under a row (a link's note, an attachment's caption): saved when you
 * leave the field; Esc puts them back. Words that arrive meanwhile aren't taken: yours are saved
 * with the version they started from (docs/05, D214).
 */
export function WordsField({
  label,
  start,
  version,
  placeholder,
  save,
  onDone,
}: {
  label: string;
  start: string;
  version: string;
  placeholder: string;
  save: (text: string, base: string) => Promise<unknown>;
  onDone: () => void;
}) {
  const shell = useShell();
  const [from] = useState({ text: start, version });
  const [text, setText] = useState(start);
  const field = useRef<HTMLTextAreaElement>(null);
  const over = useRef(false);
  useLayoutEffect(() => {
    const el = field.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const finish = (keep: boolean) => {
    if (over.current) return;
    over.current = true;
    const row = field.current?.closest<HTMLElement>("[role=row]");
    const inside = document.activeElement === field.current;
    if (!keep) {
      onDone();
      if (inside) row?.focus();
      return;
    }
    const words = text.trim();
    (words === from.text ? Promise.resolve() : save(words, from.version)).then(
      () => {
        onDone();
        if (inside) row?.focus();
      },
      () => {
        // Your text is still there, to try again.
        over.current = false;
        shell.toast({
          text: `Couldn't save the ${label.toLowerCase()}. It's still here.`,
          icon: "error",
        });
      },
    );
  };
  // Closing the paper takes the field away with no blur: that's leaving it too.
  const last = useRef<(() => void) | null>(null);
  useEffect(() => {
    last.current = text === from.text ? null : () => finish(true);
  });
  useEffect(() => () => last.current?.(), []);
  return (
    <>
      <textarea
        ref={field}
        rows={1}
        maxLength={1000}
        aria-label={label}
        placeholder={placeholder}
        className="your-words words-field"
        value={text}
        onChange={(e) => setText(e.target.value)}
        // Not left: another window in front.
        onBlur={(e) => e.target !== document.activeElement && finish(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            finish(false);
          } else if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            finish(true);
          }
        }}
      />
      <span className="caption">Saved when you leave it · Esc puts it back</span>
    </>
  );
}

/** A finding's own links under its blocks (FindingCard, D200): a compact row each. */
export function FindingLinks({
  finding,
  links,
  onOpen,
}: {
  /** Its id. */
  finding: string;
  links: Link[];
  onOpen: (end: End) => void;
}) {
  const node: NodeRef = { kind: "Finding", id: finding };
  const own = links.filter((l) =>
    [l.from, l.to].some((e) => e.kind === "Finding" && e.id === finding),
  );
  if (!own.length) return null;
  return (
    <ul className="finding-links" aria-label="This finding's links">
      {groupLinks(own, node).flatMap((group) =>
        group.links.map((link) => {
          const { far } = seenFrom(link, node);
          return (
            <li key={link.id}>
              <button
                type="button"
                className={`finding-link${group.back ? " back" : ""}`}
                onClick={(e) => {
                  // Not the card under it, which would open for editing.
                  e.stopPropagation();
                  onOpen(far);
                }}
              >
                <Icon name={typeOf(link.kind).icon} />
                <span className="link-meta">{group.words}</span>
                <RetractionBadge value={far.retraction} />
                <span className={far.kind === "Paper" ? "row-title" : "row-words"}>{far.text}</span>
              </button>
            </li>
          );
        }),
      )}
    </ul>
  );
}
