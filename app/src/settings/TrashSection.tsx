// Settings › Trash (S12, D241): what you deleted in the last 30 days, last deleted first. Nothing opens
// and nothing here deletes for good. Restore works at once, with Undo.

import { useCallback, useState } from "react";
import { commands, type TrashItem } from "../bindings.gen";
import { RetractionBadge, StatusDot } from "../components/badges";
import { Empty } from "../components/feedback";
import { Icon, Spinner } from "../components/Icon";
import { useRowGrid } from "../components/rowGrid";
import { count, isRetracted } from "../lib/format";
import { kept } from "../lib/kept";
import { typeOf } from "../lib/links";
import { useShell, useVault } from "../state";
import { belongs, deletedLine, restoredWords, words } from "./trashed";
import { useSlow } from "./useSlow";

const LEAD = "What you delete waits here for 30 days, then it's gone for good.";

export function TrashSection({ onRename }: { onRename: (category: string) => void }) {
  const shell = useShell();
  const [items, setItems] = useState<TrashItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [refused, setRefused] = useState<ReadonlyMap<string, string>>(new Map());
  const load = useCallback(() => {
    commands.trash().then(
      (all) => {
        setItems(all);
        setFailed(false);
      },
      () => setFailed(true),
    );
  }, []);
  useVault(load);
  const slow = useSlow(!items && !failed);

  const restore = async (id: string) => {
    const item = items?.find((i) => i.id === id);
    if (!item || busy) return;
    setBusy(id);
    const say = (why: string) => setRefused((all) => new Map(all).set(id, why));
    try {
      const back = await commands.restoreFromTrash({ kind: item.what.kind, id });
      if (back.kind === "Refused") return say(back.why);
      // The focus goes on before its row goes (D218); from the last one, to the section's own row.
      const rows = [...(grid.ref.current?.querySelectorAll<HTMLElement>("[role=row]") ?? [])];
      const at = rows.findIndex((r) => r.dataset.key === id);
      const stays = (r: HTMLElement) => !back.brought.some((b) => b.id === r.dataset.key);
      const next =
        rows.slice(at).find(stays) ??
        rows.slice(0, at).reverse().find(stays) ??
        document.querySelector<HTMLElement>(".settings-sections [aria-selected=true]");
      next?.focus();
      setItems((all) => all?.filter((i) => !back.brought.some((b) => b.id === i.id)) ?? null);
      shell.toast({
        text: restoredWords(item, back),
        action: back.renamed
          ? { label: "Rename", run: () => onRename(id) }
          : {
              label: "Undo",
              undo: true,
              run: () => void kept(() => commands.undoRestore(back.brought)).then(load),
            },
      });
    } catch {
      say("Couldn't restore it. Nothing changed. Try again.");
    } finally {
      setBusy(null);
    }
  };
  const grid = useRowGrid({ open: (id) => void restore(id) });

  if (failed)
    return (
      <Empty
        compact
        error
        icon="error"
        title="Couldn't open Trash"
        actions={
          <button type="button" className="button secondary small" onClick={load}>
            Retry
          </button>
        }
      >
        Nothing in it is lost.
      </Empty>
    );
  if (items?.length === 0)
    return (
      <Empty compact icon="delete" title="Trash is empty">
        What you delete waits here for 30 days, and you can restore it.
      </Empty>
    );
  return (
    <>
      <p className="settings-lead">{LEAD}</p>
      <p className="settings-note first">
        {items &&
          `${count(items.length)} ${items.length === 1 ? "thing" : "things"} · last deleted first`}
      </p>
      {!items ? (
        <div className="trash-list" aria-busy="true">
          {slow &&
            Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="skeleton-row">
                <span />
                <span />
                <span />
              </div>
            ))}
        </div>
      ) : (
        <div
          {...grid.props}
          role="grid"
          aria-label="Trash"
          aria-rowcount={items.length}
          className="trash-list"
          onKeyDown={(e) => {
            const row = (e.target as HTMLElement).closest<HTMLElement>("[role=row]");
            const by = { PageDown: 1, PageUp: -1 }[e.key];
            if (!row || !by) return grid.props.onKeyDown(e);
            e.preventDefault();
            const rows = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=row]")];
            const seen = e.currentTarget.closest(".settings-body")?.clientHeight ?? 0;
            const page = Math.max(1, Math.floor(seen / (row.offsetHeight || 1)));
            const to = Math.min(rows.length - 1, Math.max(0, rows.indexOf(row) + by * page));
            rows[to].focus();
          }}
        >
          {items.map((item, i) => (
            <Row
              key={item.id}
              item={item}
              index={i}
              busy={busy === item.id}
              refused={refused.get(item.id)}
              onRestore={() => void restore(item.id)}
            />
          ))}
        </div>
      )}
    </>
  );
}

function Row({
  item,
  index,
  busy,
  refused,
  onRestore,
}: {
  item: TrashItem;
  index: number;
  busy: boolean;
  refused?: string;
  onRestore: () => void;
}) {
  const { what } = item;
  const { text, yours } = words(what);
  const line = belongs(what);
  const slow = useSlow(busy);
  const dates = deletedLine(item);
  return (
    <div
      role="row"
      data-key={item.id}
      aria-rowindex={index + 1}
      aria-label={`${what.kind}, ${text}, ${dates.replace(" · ", ", ").replace("Deleted", "deleted")}`}
      className="trash-row"
    >
      <span role="gridcell" className="trash-mark">
        {what.kind === "Paper" ? (
          <StatusDot status={what.status} retracted={isRetracted(what.retraction)} />
        ) : (
          <Icon
            name={
              what.kind === "Link"
                ? typeOf(what.link).icon
                : { Finding: "finding", Lead: "lead", Category: "categories" }[what.kind]
            }
          />
        )}
      </span>
      <div role="gridcell" className="trash-words">
        <span className="labels">
          <span className="badge">{what.kind}</span>
          {what.kind === "Paper" && <RetractionBadge value={what.retraction} />}
        </span>
        <span className={`trash-text${yours ? " yours" : ""}`}>{text}</span>
        <span className="trash-lines">
          {line && <span>{line}</span>}
          <span>{dates}</span>
        </span>
        {refused && (
          <span className="form-note error" role="alert">
            <Icon name="error" />
            {refused}
          </span>
        )}
      </div>
      <div role="gridcell" className="row-actions">
        <button
          type="button"
          className="button secondary small"
          aria-busy={busy || undefined}
          onClick={onRestore}
        >
          {slow ? <Spinner /> : <Icon name="restore" />}
          Restore
        </button>
      </div>
    </div>
  );
}
