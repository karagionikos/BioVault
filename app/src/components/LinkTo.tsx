// Linking (C11, D199): Link to… finds the other end in your vault (LinkTarget), and the same popover
// becomes the type picker (LinkTypePicker): five rows with keys 1 to 5, the link read as a
// sentence, Swap for the one-way types, an optional note in your words. Change type… opens the
// picker alone.

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import {
  commands,
  type End,
  type Link,
  type LinkMade,
  type LinkTarget,
  type LinkType,
  type NodeRef,
} from "../bindings.gen";
import { count, isRetracted } from "../lib/format";
import {
  capital,
  compactMeta,
  endMeta,
  endName,
  linkTypes,
  oneWay,
  sentence,
  startsBack,
  typeOf,
} from "../lib/links";
import { openedLately, useShell, type Shell } from "../state";
import { RetractionBadge, StatusDot } from "./badges";
import { Empty } from "./feedback";
import { Icon } from "./Icon";
import { Popover } from "./overlays";
import { kept } from "../lib/kept";

const ref = (end: End): NodeRef => ({ kind: end.kind, id: end.id });

/** Link to… from `from`: the search, then the picker. `onLinked` gets the new link. */
export function LinkTo({
  anchor,
  from,
  align = "end",
  onClose,
  onLinked,
}: {
  anchor: RefObject<HTMLElement | null>;
  from: End;
  align?: "start" | "end";
  onClose: () => void;
  onLinked: (link: Link) => void;
}) {
  const shell = useShell();
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState<LinkTarget | null>(null);
  const close = () => {
    onClose();
    anchor.current?.focus();
  };
  const header =
    from.kind === "Paper"
      ? "Link this paper to"
      : from.kind === "Finding"
        ? `Link your finding ${from.number ?? 1} to`
        : "Link this lead to";
  const link = async (kind: LinkType, swap: boolean, note: string) => {
    const made = await create(from, target!.end, kind, swap, note);
    close();
    onLinked(made.link);
    linkedToast(shell, made);
  };
  return (
    <Popover
      label={target ? "Link to" : header}
      anchor={anchor}
      onClose={onClose}
      wide
      flush
      align={align}
    >
      {target ? (
        <TypePicker
          title="Link to"
          from={from}
          to={target.end}
          taken={target.linked}
          action="Link"
          onBack={() => setTarget(null)}
          onCancel={close}
          onDone={link}
        />
      ) : (
        <Find from={from} header={header} query={query} setQuery={setQuery} onPick={setTarget} />
      )}
    </Popover>
  );
}

/** `from`: where you started; `swap`: turned round in the picker. */
function create(from: End, to: End, kind: LinkType, swap: boolean, note: string) {
  const back = startsBack(from) !== swap;
  const [a, b] = back ? [to, from] : [from, to];
  return commands.createLink(ref(a), ref(b), kind, note);
}

/** A link drawn on the map (D98, D196): the picker alone where it was dropped, both ends known. */
export function LinkBetween({
  anchor,
  from,
  to,
  taken,
  onClose,
}: {
  anchor: RefObject<HTMLElement | null>;
  from: End;
  to: End;
  taken: LinkType[];
  onClose: () => void;
}) {
  const shell = useShell();
  return (
    <Popover label="Link" anchor={anchor} onClose={onClose} wide flush align="start">
      <TypePicker
        title="Link"
        from={from}
        to={to}
        ends
        taken={taken}
        action="Link"
        onCancel={onClose}
        onDone={async (kind, swap, note) => {
          const made = await create(from, to, kind, swap, note);
          onClose();
          linkedToast(shell, made);
        }}
      />
    </Popover>
  );
}

/** Undo takes the link away again, and a lead it resolved is open again (D208). */
function linkedToast(shell: Shell, made: LinkMade) {
  shell.toast({
    text: made.resolved ? "Resolved" : "Linked",
    action: {
      label: "Undo",
      undo: true,
      run: () => void kept(() => commands.deleteLink(made.link.id)),
    },
  });
}

/** A Related row's Link (C12, D201): the picker alone, both ends known. */
export function LinkSuggested({
  anchor,
  from,
  to,
  onClose,
  onLink,
}: {
  anchor: RefObject<HTMLElement | null>;
  from: End;
  to: End;
  onClose: () => void;
  onLink: (kind: LinkType, swap: boolean, note: string) => Promise<LinkMade>;
}) {
  const shell = useShell();
  const close = () => {
    onClose();
    anchor.current?.focus();
  };
  return (
    <Popover label="Link to" anchor={anchor} onClose={onClose} wide flush align="end">
      <TypePicker
        title="Link to"
        from={from}
        to={to}
        taken={[]}
        action="Link"
        onCancel={close}
        onDone={async (kind, swap, note) => {
          const made = await onLink(kind, swap, note);
          close();
          linkedToast(shell, made);
        }}
      />
    </Popover>
  );
}

/** Change type… (D200): the picker with the link's own type chosen and its note; Save keeps it. */
export function ChangeType({
  anchor,
  link,
  near,
  taken,
  align = "end",
  onClose,
}: {
  anchor: RefObject<HTMLElement | null>;
  align?: "end" | "center";
  link: Link;
  /** The end you see it from: the sentence reads from it. */
  near: End;
  /** The other types these two already share. */
  taken: LinkType[];
  onClose: () => void;
}) {
  const far = near === link.from ? link.to : link.from;
  // The note the edit starts from: one that arrives meanwhile isn't taken (D214).
  const [{ note: before, note_version }] = useState(link);
  const close = () => {
    onClose();
    anchor.current?.focus();
  };
  return (
    <Popover label="Change type" anchor={anchor} onClose={onClose} wide flush align={align}>
      <TypePicker
        title="Change type"
        from={near}
        to={far}
        ends
        taken={taken}
        kind={link.kind}
        back={near !== link.from}
        note={before}
        action="Save"
        onCancel={close}
        onDone={async (kind, swap, note) => {
          await commands.changeLink(
            link.id,
            kind,
            swap,
            note === before ? null : note,
            note_version,
          );
          close();
        }}
      />
    </Popover>
  );
}

const plural = (n: number, one: string, many = `${one}s`) =>
  n ? `${count(n)} ${n === 1 ? one : many}` : null;

/** LinkTarget: your papers with their matching findings under them, then leads. */
function Find({
  from,
  header,
  query,
  setQuery,
  onPick,
}: {
  from: End;
  header: string;
  query: string;
  setQuery: (q: string) => void;
  onPick: (target: LinkTarget) => void;
}) {
  const [found, setFound] = useState<{ query: string; rows: LinkTarget[] } | null>(null);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayoutEffect(() => input.current?.focus(), []);
  const { kind, id: start } = from;
  useEffect(() => {
    let current = true;
    void commands
      .linkTargets({ kind, id: start }, query.trim(), query.trim() ? [] : openedLately())
      .then((rows) => {
        if (!current) return;
        setFound({ query, rows });
        // Typing makes the first match the active one; an empty field waits for ↓.
        setActive(query.trim() && rows.length ? 0 : -1);
      });
    return () => {
      current = false;
    };
  }, [kind, start, query]);
  const rows = found?.rows ?? [];
  const words = query.trim();
  useLayoutEffect(() => {
    list.current
      ?.querySelector<HTMLElement>("[aria-selected=true]")
      ?.scrollIntoView?.({ block: "nearest" });
  }, [active]);
  const keys = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!rows.length) return;
      const by = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => Math.max(0, Math.min(rows.length - 1, i + by)));
    } else if (e.key === "Enter") {
      e.preventDefault();
      // Not a row of the search before this one.
      if (found?.query === query && rows[active]) onPick(rows[active]);
    } else if (e.key === "Escape" && query) {
      // The first Esc clears the field, the second closes the popover.
      e.preventDefault();
      setQuery("");
    }
  };
  const of = (kind: End["kind"]) => rows.filter((r) => r.end.kind === kind).length;
  const summary = [
    plural(of("Paper"), "paper"),
    plural(of("Finding"), "finding"),
    plural(of("Lead"), "lead"),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="link-find" onKeyDown={keys}>
      <h2 className="link-header">{header}</h2>
      <div className="link-field">
        <Icon name="search" />
        <input
          ref={input}
          className="search-input"
          type="search"
          role="combobox"
          aria-expanded={rows.length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
          aria-label="Find a paper, finding or lead"
          placeholder="Find a paper, finding or lead"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="button quiet icon-only small"
            aria-label="Clear"
            onClick={() => {
              setQuery("");
              input.current?.focus();
            }}
          >
            <Icon name="close" />
          </button>
        )}
      </div>
      {found && !rows.length && (
        <div className="link-none">
          {found.query.trim() ? (
            <Empty
              compact
              icon="no-results"
              title={`Nothing in your vault matches “${found.query.trim()}”`}
            >
              Links join what you've saved. To find new papers, use Find papers.
            </Empty>
          ) : (
            <Empty compact icon="no-results" title="Nothing to link yet">
              Save another paper first.
            </Empty>
          )}
        </div>
      )}
      {rows.length > 0 && (
        <>
          <p className="mini-heading" id={`${id}-label`} role="status">
            {found?.query.trim() ? summary : "Opened recently"}
          </p>
          <div
            ref={list}
            id={`${id}-list`}
            role="listbox"
            aria-labelledby={`${id}-label`}
            className="link-list"
          >
            {rows.map((row, i) => (
              <TargetRow
                key={`${row.end.kind}-${row.end.id}`}
                id={`${id}-${i}`}
                row={row}
                active={i === active}
                words={words}
                onPick={() => onPick(row)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function TargetRow({
  id,
  row: { end, linked },
  active,
  words,
  onPick,
}: {
  id: string;
  row: LinkTarget;
  active: boolean;
  words: string;
  onPick: () => void;
}) {
  const meta =
    end.kind === "Paper"
      ? compactMeta(end)
      : end.kind === "Finding"
        ? `Finding ${end.number ?? 1}`
        : endMeta(end);
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      className={`link-target ${end.kind.toLowerCase()}`}
      // Before the field loses the focus.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPick}
    >
      {end.kind === "Paper" ? (
        <StatusDot status={end.status ?? "Inbox"} retracted={isRetracted(end.retraction)} />
      ) : (
        <Icon name={end.kind === "Lead" ? "lead" : "finding"} />
      )}
      <span className={end.kind === "Paper" ? "row-title" : "row-words"}>
        <Marked text={end.text || "Untitled"} words={words} />
      </span>
      <span className="link-meta">
        <RetractionBadge value={end.retraction} />
        <span>
          {meta}
          {linked.length > 0 && (
            <span className="stronger">
              {" "}
              · Linked · {linked.map((kind) => typeOf(kind).name).join(", ")}
            </span>
          )}
        </span>
      </span>
    </div>
  );
}

/** The words you typed, semibold where a word of the text starts with them, accents or not. */
function Marked({ text, words }: { text: string; words: string }) {
  // Letters and digits alone, so nothing in them is special to a RegExp.
  const typed = words
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => [...word].map((letter) => `${letter}\\p{M}*`).join(""));
  if (!typed.length) return text;
  const starts = new RegExp(`((?<![\\p{L}\\p{N}\\p{M}])(?:${typed.join("|")}))`, "giu");
  const parts = text.normalize("NFD").split(starts);
  return parts.map((part, i) => {
    const shown = part.normalize("NFC");
    return i % 2 ? <mark key={i}>{shown}</mark> : shown;
  });
}

/** LinkTypePicker. `back` is the link's direction when it exists; `ends`: both ends on one line. */
function TypePicker({
  title,
  from,
  to,
  ends,
  taken,
  kind: first = null,
  back: firstBack,
  note: firstNote = "",
  action,
  onBack,
  onCancel,
  onDone,
}: {
  title: string;
  from: End;
  to: End;
  ends?: boolean;
  taken: LinkType[];
  kind?: LinkType | null;
  back?: boolean;
  note?: string;
  action: string;
  onBack?: () => void;
  onCancel: () => void;
  /** `swap`: turned round from how it started. */
  onDone: (kind: LinkType, swap: boolean, note: string) => Promise<void>;
}) {
  const shell = useShell();
  const [kind, setKind] = useState<LinkType | null>(first);
  const [swap, setSwap] = useState(false);
  const [note, setNote] = useState(firstNote);
  const [busy, setBusy] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const noteId = useId();
  const free = linkTypes.filter((t) => !taken.includes(t.kind));
  const stop = kind ?? free[0]?.kind;
  const focusOn = (k: LinkType) =>
    group.current?.querySelector<HTMLElement>(`[data-kind="${k}"]`)?.focus();
  useLayoutEffect(() => {
    const at = first ?? linkTypes.find((t) => !taken.includes(t.kind))?.kind;
    if (at) focusOn(at);
    // Once, when it opens: choosing moves the focus itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const choose = (k: LinkType) => {
    if (taken.includes(k)) return;
    setKind(k);
    focusOn(k);
  };
  const done = async () => {
    if (!kind || busy) return;
    setBusy(true);
    try {
      await onDone(kind, swap, note.trim());
    } catch {
      setBusy(false);
      shell.toast({ text: "Couldn't save the link. Nothing changed.", icon: "error" });
    }
  };
  const back = (firstBack ?? startsBack(from)) !== swap;
  const names = [endName(from, true), endName(to, false)];
  const read = back && kind && oneWay(kind) ? sentence(kind, names[1], names[0]) : null;
  const says = read ?? sentence(kind, names[0], names[1]);
  const inNote = (e: KeyboardEvent) => e.target === field.current;
  const meta = (
    <span className="link-meta">
      <RetractionBadge value={to.retraction} />
      {endMeta(to)}
    </span>
  );
  return (
    <div
      className="link-picker"
      onKeyDown={(e) => {
        const n = Number(e.key);
        if (!inNote(e) && n >= 1 && n <= 5 && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          choose(linkTypes[n - 1].kind);
        } else if (e.key === "Escape" && onBack) {
          // A step back to the search, not out of the popover.
          e.preventDefault();
          onBack();
        } else if (
          e.key === "Enter" &&
          !e.shiftKey &&
          (inNote(e) || group.current?.contains(e.target as Node))
        ) {
          e.preventDefault();
          void done();
        }
      }}
    >
      <div className={`link-header${onBack ? " with-back" : ""}`}>
        {onBack && (
          <button
            type="button"
            className="button quiet icon-only small"
            aria-label="Back to the search"
            onClick={onBack}
          >
            <Icon name="back" />
          </button>
        )}
        <h2>{title}</h2>
      </div>
      <div className="link-end">
        {ends ? (
          <span className="link-meta">
            {capital(endName(from, true))} and {endName(to, false)}
          </span>
        ) : (
          <>
            {/* A paper under its title; your words under where they're from (LinkTypePicker). */}
            {to.kind !== "Paper" && meta}
            <span className={to.kind === "Paper" ? "row-title" : "row-words"}>
              {to.text || "Untitled"}
            </span>
            {to.kind === "Paper" && meta}
          </>
        )}
      </div>
      <div
        ref={group}
        role="radiogroup"
        aria-label="Type"
        className="link-types"
        onKeyDown={(e) => {
          const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
          if (!by || !free.length) return;
          e.preventDefault();
          const here = (e.target as HTMLElement).dataset.kind;
          const at = free.findIndex((t) => t.kind === here);
          choose(free[(at + by + free.length) % free.length].kind);
        }}
      >
        {linkTypes.map((t, i) => {
          const off = taken.includes(t.kind);
          const on = kind === t.kind;
          return (
            <button
              key={t.kind}
              type="button"
              role="radio"
              aria-checked={on}
              aria-disabled={off || undefined}
              tabIndex={t.kind === stop ? 0 : -1}
              data-kind={t.kind}
              className="link-type"
              onClick={() => choose(t.kind)}
            >
              <Icon name={t.icon} size="m" />
              <span className="link-type-name">{t.name}</span>
              <span className="link-meta">{off ? "Already linked" : t.means}</span>
              {on ? <Icon name="check" /> : <kbd className="keycap">{i + 1}</kbd>}
            </button>
          );
        })}
      </div>
      <div className="link-sentence">
        <p role="status">
          {says.before}
          {says.verb && <strong>{says.verb}</strong>}
          {says.after}
        </p>
        {kind && oneWay(kind) && (
          <button
            type="button"
            className="button quiet small"
            aria-label="Swap the direction"
            onClick={() => setSwap(!swap)}
          >
            Swap
          </button>
        )}
      </div>
      <div className="link-note-field">
        <label htmlFor={noteId}>
          Note <span className="optional">· optional</span>
        </label>
        <textarea
          id={noteId}
          ref={field}
          className="text-field note-field"
          rows={2}
          maxLength={1000}
          placeholder="Why they're linked, in your words"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <div className="link-footer">
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="button primary"
          disabled={!kind || busy}
          onClick={() => void done()}
        >
          {action}
        </button>
      </div>
    </div>
  );
}
