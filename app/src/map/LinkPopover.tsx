// What a clicked line shows (LinkPopover, D195): its type, both ends, your note, Change type and Delete.
// The paper view lists the same link in words, which is the keyboard's way to it.

import { useCallback, useEffect, useState, type RefObject } from "react";
import { commands, type End, type Link, type MapLink, type VaultMap } from "../bindings.gen";
import { RetractionBadge } from "../components/badges";
import { Icon } from "../components/Icon";
import { ChangeType } from "../components/LinkTo";
import { Popover } from "../components/overlays";
import { deleteLink } from "../components/unlink";
import { endMeta, oneWay, typeOf } from "../lib/links";
import { useShell } from "../state";

export function LinkPopover({
  anchor,
  line,
  data,
  onClose,
  onOpen,
}: {
  anchor: RefObject<HTMLElement | null>;
  line: MapLink;
  data: VaultMap;
  onClose: (away: boolean) => void;
  /** An end, in the paper view. */
  onOpen: (id: string) => void;
}) {
  const shell = useShell();
  const [link, setLink] = useState<Link | null>(null);
  const [changing, setChanging] = useState(false);
  const { id, kind, from } = line;
  // A finding's links come with its paper's.
  const paper = data.findings.find((f) => f.id === from.id)?.paper;
  const read = useCallback(
    () =>
      commands
        .links(paper ? { kind: "Paper", id: paper } : { kind: from.kind, id: from.id })
        .then((links) => links.find((l) => l.id === id) ?? null),
    [id, paper, from.kind, from.id],
  );
  useEffect(() => {
    let current = true;
    void read()
      .then((link) => current && setLink(link))
      .catch(() => {});
    return () => {
      current = false;
    };
    // Its type can change elsewhere, so it asks again.
  }, [read, kind]);
  if (!link) return null;
  if (changing)
    return (
      <ChangeType
        anchor={anchor}
        align="center"
        link={link}
        near={link.from}
        taken={data.links
          .filter(
            (l) =>
              l.id !== id &&
              [l.from.id, l.to.id].every((end) => end === line.from.id || end === line.to.id),
          )
          .map((l) => l.kind)}
        // Back to the popover with what you saved, its note included: never the old words.
        onClose={() =>
          void read()
            .then(setLink)
            .catch(() => {})
            .finally(() => setChanging(false))
        }
      />
    );
  const { name, icon } = typeOf(link.kind);
  const directed = oneWay(link.kind);
  const end = (which: "From" | "To", e: End) => (
    <button type="button" className="link-popover-end" onClick={() => onOpen(e.id)}>
      {directed && <span className="caption">{which}</span>}
      <RetractionBadge value={e.retraction} />
      <span className="one-line">
        {e.kind === "Finding" ? `${endMeta(e)}: ${e.text}` : e.text || "Untitled"}
      </span>
      <Icon name="chevron-right" />
    </button>
  );
  return (
    <Popover
      label={`Link: ${name}`}
      anchor={anchor}
      align="center"
      apart
      onClose={(byKey) => onClose(!byKey)}
    >
      <div className="link-popover">
        <p className="link-popover-type">
          <Icon name={icon} size="m" />
          {name}
        </p>
        <div className="link-popover-ends">
          {end("From", link.from)}
          {end("To", link.to)}
        </div>
        {link.note ? (
          <p className="link-popover-note">{link.note}</p>
        ) : (
          <p className="link-meta">No note</p>
        )}
        <div className="link-popover-actions">
          <button
            type="button"
            className="button secondary small"
            onClick={() => setChanging(true)}
          >
            Change type
          </button>
          <button
            type="button"
            className="button quiet small danger-text"
            onClick={() => {
              onClose(false);
              deleteLink(shell, link.id);
            }}
          >
            <Icon name="delete" />
            Delete
          </button>
        </div>
      </div>
    </Popover>
  );
}
