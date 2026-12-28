// A paper's findings (C10, D177, D183, D184): the editor while processing, cards once processed.
// A finding is at most one key result, exactly one takeaway and any number of notes, a note with
// subnotes one level deep (D96). Blocks save as you type, each save with the version of the text it
// started from (AS-10, D89). A new finding is a draft until one of its blocks has text. From step 1.5
// its links and attachments sit under its blocks (D200, D202).

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  commands,
  type Attachment,
  type Block,
  type BlockKind,
  type End,
  type Finding,
  type Link,
} from "../bindings.gen";
import { useShell } from "../state";
import type { AddRequest } from "./attachmentMenu";
import { AttachmentRows } from "./Attachments";
import { Notice } from "./feedback";
import { Icon } from "./Icon";
import { FindingLinks } from "./Links";
import { MenuButton, type MenuItem } from "./overlays";
import { kept, undone } from "../lib/kept";

const labelOf: Record<BlockKind, string> = {
  KeyResult: "Key result",
  Takeaway: "Takeaway",
  Note: "Note",
};
const thisOf: Record<BlockKind, string> = {
  KeyResult: "this key result",
  Takeaway: "this takeaway",
  Note: "this note",
};
const placeholder: Partial<Record<BlockKind, string>> = {
  KeyResult: "What did the paper find? Optional.",
  Takeaway: "In your words: what does this mean for you?",
};

/** A block as the editor holds it: a draft's blocks have no id yet. */
type Shown = {
  id: string | null;
  kind: BlockKind;
  text: string;
  parent: string | null;
  version: string;
  /** A draft note's key, until the core has it. */
  local?: string;
};
type View = { id: string | null; key: string; blocks: Shown[] };

const draftBlocks = (): Shown[] => [
  { id: null, kind: "KeyResult", text: "", parent: null, version: "" },
  { id: null, kind: "Takeaway", text: "", parent: null, version: "" },
];

/**
 * The Findings section's body. `editing`: the editor (an Inbox paper being processed, or one that
 * became processed while open, D184); otherwise FindingCards, edited in place by a click or Enter.
 * `draft`: a paper with no finding yet shows one, its takeaway focused when `focusDraft` changes.
 */
export function Findings({
  paper,
  findings,
  editing,
  draft,
  focusDraft,
  addRequest,
  onDelete,
  onWorking,
  more = () => [],
  links = [],
  attachments = [],
  adding = null,
  found = null,
  onOpen = () => {},
}: {
  paper: string;
  findings: Finding[];
  editing: boolean;
  draft: boolean;
  focusDraft: number;
  /** Changes when the section header's Add finding is pressed. */
  addRequest: number;
  onDelete: (finding: string) => void;
  /** Whether you're typing in a takeaway: the moment waits until you leave it (D184). */
  onWorking: (typing: boolean) => void;
  /** A finding's More, from step 1.5: Link to… and Add attachment. */
  more?: (finding: string) => MenuItem[];
  /** The paper's links and attachments: each finding shows its own. */
  links?: Link[];
  attachments?: Attachment[];
  adding?: (AddRequest & { finding: string }) | null;
  /** The finding a link led to: tinted for a moment. */
  found?: string | null;
  onOpen?: (end: End) => void;
}) {
  const shell = useShell();
  // Findings created from a draft keep the draft's key, so its fields keep focus and their text.
  const [aliases, setAliases] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<string[]>([]);
  // The drafts' keys whose findings have arrived. Never a draft's again: deleting such a finding
  // must not bring its fields back, since they'd save into the deleted one.
  const [spent, setSpent] = useState<string[]>([]);
  const arrived = findings.map((f) => aliases[f.id]).filter((k) => k && !spent.includes(k));
  if (arrived.length) setSpent([...spent, ...arrived]);
  /** The draft a paper with no finding shows. */
  const first = `first-${spent.length}`;
  // Where focus goes next: a block by id, or a draft's field. `n` makes each request new.
  type Want = {
    n: number;
    block?: string;
    draftKey?: string;
    kind?: BlockKind;
    local?: string;
    caret?: number;
  };
  const [want, setWant] = useState<Want | null>(null);
  const focused = useRef(0);
  const focusOn = (w: Omit<Want, "n">) => setWant((now) => ({ ...w, n: (now?.n ?? 0) + 1 }));
  const root = useRef<HTMLDivElement>(null);

  // A paper with no finding gets one draft; Add finding adds another. Taken in as the request
  // changes, during render (React's pattern for state that follows a prop).
  const [seenAdd, setSeenAdd] = useState(addRequest);
  if (addRequest !== seenAdd) {
    setSeenAdd(addRequest);
    const key = `draft-${addRequest}`;
    setDrafts((d) => (d.includes(key) ? d : [...d, key]));
    focusOn({ draftKey: key, kind: "Takeaway" });
  }
  const [seenDraft, setSeenDraft] = useState(0);
  if (focusDraft !== seenDraft) {
    setSeenDraft(focusDraft);
    if (draft) focusOn({ draftKey: first, kind: "Takeaway" });
  }
  const views: View[] = [
    ...findings.map((f) => ({ id: f.id, key: aliases[f.id] ?? f.id, blocks: f.blocks })),
    ...(draft && findings.length === 0 ? [first] : [])
      .concat(drafts)
      // A draft stays until its finding comes back from the core, so its fields never unmount.
      .filter((k) => !spent.includes(k) && !arrived.includes(k))
      .map((k) => ({ id: null, key: k, blocks: draftBlocks() })),
  ];

  useLayoutEffect(() => {
    if (!want || want.n === focused.current || !root.current) return;
    let el: HTMLTextAreaElement | null = null;
    if (want.block) el = root.current.querySelector(`textarea[data-block="${want.block}"]`);
    else if (want.local) el = root.current.querySelector(`textarea[data-local="${want.local}"]`);
    else if (want.draftKey)
      el = root.current.querySelector(
        `[data-finding="${want.draftKey}"] textarea[data-kind="${want.kind ?? "Takeaway"}"]`,
      );
    if (el) {
      el.focus();
      if (want.caret !== undefined) {
        const caret = Math.min(want.caret, el.value.length);
        el.setSelectionRange(caret, caret);
      }
      focused.current = want.n;
    }
  });

  const create = useCallback(
    async (key: string, kind: BlockKind, text: string) => {
      const kr = kind === "KeyResult" ? text : "";
      const tk = kind === "Takeaway" ? text : "";
      const f = await commands.createFinding(paper, findings.at(-1)?.id ?? null, kr, tk);
      setAliases((a) => ({ ...a, [f.id]: key }));
      return f;
    },
    [paper, findings],
  );

  return (
    <div className="findings" ref={root}>
      {views.map((v, i) => (
        <FindingView
          key={v.key}
          view={v}
          index={i}
          several={views.length > 1}
          ids={views.map((x) => x.id)}
          editing={editing || !v.id}
          onCreate={(kind, text) => create(v.key, kind, text)}
          onFocusBlock={(id, caret) => focusOn({ block: id, caret })}
          onFocusLocal={(local) => focusOn({ local })}
          onFocusDraft={() => focusOn({ draftKey: v.key })}
          onDropDraft={() => setDrafts((d) => d.filter((k) => k !== v.key))}
          onDelete={onDelete}
          onWorking={onWorking}
          toast={shell.toast}
          more={v.id ? more(v.id) : []}
          found={!!v.id && found === v.id}
          foot={
            v.id && (
              <>
                <FindingLinks finding={v.id} links={links} onOpen={onOpen} />
                <AttachmentRows
                  owner={{ kind: "Finding", id: v.id }}
                  attachments={attachments.filter((a) => a.owner.id === v.id)}
                  add={adding?.finding === v.id ? adding : null}
                />
              </>
            )
          }
        />
      ))}
    </div>
  );
}

function FindingView({
  view,
  index,
  several,
  ids,
  editing: editor,
  onCreate,
  onFocusBlock,
  onFocusLocal,
  onFocusDraft,
  onDropDraft,
  onDelete,
  onWorking,
  toast,
  more,
  found,
  foot,
}: {
  view: View;
  index: number;
  several: boolean;
  /** Every finding's id in order (a draft's is null): Move up and Move down name the one to follow. */
  ids: (string | null)[];
  editing: boolean;
  onCreate: (kind: BlockKind, text: string) => Promise<Finding>;
  /** `caret`: where in its text; past the end is the end. */
  onFocusBlock: (id: string, caret?: number) => void;
  onFocusLocal: (local: string) => void;
  /** To the draft's takeaway. */
  onFocusDraft: () => void;
  onDropDraft: () => void;
  onDelete: (finding: string) => void;
  onWorking: (typing: boolean) => void;
  toast: ReturnType<typeof useShell>["toast"];
  more: MenuItem[];
  found: boolean;
  /** Its links and attachments, under its blocks. */
  foot: ReactNode;
}) {
  // A card turns into the editor in place, and back when focus leaves it (FindingCard).
  const [open, setOpen] = useState(false);
  const editing = editor || open;
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const [dragging, setDragging] = useState<string | null>(null);
  const creating = useRef<Promise<Finding> | null>(null);
  // Notes added to a draft, kept here until they have text (a draft saves nothing, D184); once in
  // the core a note keeps its draft's key, so its field keeps focus.
  const [locals, setLocals] = useState<string[]>([]);
  const [localOf, setLocalOf] = useState<Record<string, string>>({});
  const nextLocal = useRef(0);
  const blocks = view.blocks;
  const tops = blocks.filter((b) => !b.parent);
  const kids = (id: string | null) => blocks.filter((b) => id && b.parent === id);
  const hasKey = blocks.some((b) => b.kind === "KeyResult");
  const name = several ? `Finding ${index + 1}` : "Finding";

  const ensure = (kind: BlockKind, text: string) => {
    // A refused create can be tried again (Retry): only a pending or done one is shared.
    creating.current ??= onCreate(kind, text).catch((e: unknown) => {
      creating.current = null;
      throw e;
    });
    return creating.current;
  };

  /** The finding, made with a block's first words; if another block's made it, this one's go as an edit. */
  const createBlock = async (kind: BlockKind, text: string) =>
    (await ensure(kind, text)).blocks.find((b) => b.kind === kind)!;

  const addNote = (after: Shown | null) => {
    if (!view.id) {
      nextLocal.current += 1;
      const local = `note-${nextLocal.current}`;
      setLocals((l) => [...l, local]);
      onFocusLocal(local);
      return;
    }
    const anchor = after && (after.parent ? after.parent : after.id);
    // After a note, a new note goes after its subnotes too.
    const top = after
      ? after.parent
        ? blocks.find((b) => b.id === after.parent)
        : after
      : tops.at(-1);
    const lastKid = top ? kids(top.id).at(-1) : undefined;
    const finding = view.id;
    void kept(
      () => commands.addBlock(finding, "Note", lastKid?.id ?? top?.id ?? anchor ?? null, null, ""),
      "Couldn't add a note.",
    ).then((b) => onFocusBlock(b.id));
  };
  /** A draft note's first words: the finding first if it's still a draft, then the note. */
  const createNote = async (local: string, text: string) => {
    const made = view.id ? null : await ensure("Note", "");
    const finding = made?.id ?? view.id!;
    const after = (made?.blocks ?? blocks).filter((b) => b.id).at(-1)?.id ?? null;
    const b = await commands.addBlock(finding, "Note", after, null, text);
    setLocalOf((m) => ({ ...m, [b.id]: local }));
    return b;
  };
  // A draft note stays until the paper's reload brings its block, so its field never unmounts.
  const waiting = locals.filter((l) => !blocks.some((b) => b.id && localOf[b.id] === l));
  if (waiting.length < locals.length) setLocals(waiting);
  const addKey = () => {
    if (!view.id) return;
    void kept(
      () => commands.addBlock(view.id!, "KeyResult", null, null, ""),
      "Couldn't add a key result.",
    ).then((b) => onFocusBlock(b.id));
  };

  /** The block's siblings at its own level: top-level blocks, or its note's subnotes. */
  const siblings = (b: Shown) => (b.parent ? kids(b.parent) : tops);
  const place = (b: Shown) => siblings(b).findIndex((s) => s.id === b.id);
  const moveBlock = (id: string, after: string | null, parent: string | null) =>
    void kept(() => commands.moveBlock(id, after, parent), "Couldn't move the block.").then(() =>
      onFocusBlock(id),
    );
  const moveTo = (b: Shown, to: number) => {
    if (!b.id) return;
    const sib = siblings(b);
    if (to < 0 || to >= sib.length) return;
    // `after` names the sibling it will follow, by id; a top-level block keeps its subnotes.
    const rest = sib.filter((s) => s.id !== b.id);
    const after = to === 0 ? null : rest[to - 1].id;
    const lastOf = after && !b.parent ? (kids(after).at(-1)?.id ?? after) : after;
    moveBlock(b.id, lastOf, b.parent);
  };
  const move = (b: Shown, dir: -1 | 1) => moveTo(b, place(b) + dir);
  const canIndent = (b: Shown) => {
    if (b.kind !== "Note" || b.parent || kids(b.id).length) return false;
    const at = tops.findIndex((s) => s.id === b.id);
    return at > 0 && tops[at - 1].kind === "Note";
  };
  const indent = (b: Shown) => {
    if (!b.id || !canIndent(b)) return;
    const at = tops.findIndex((s) => s.id === b.id);
    const parent = tops[at - 1];
    moveBlock(b.id, kids(parent.id).at(-1)?.id ?? null, parent.id);
  };
  const outdent = (b: Shown) => {
    if (!b.id || !b.parent) return;
    const sib = kids(b.parent);
    const after = sib.filter((s) => s.id !== b.id).at(-1)?.id ?? b.parent;
    moveBlock(b.id, after, null);
  };
  const remove = (b: Shown) => {
    if (b.local) {
      const above = blocks.at(-1);
      setLocals((l) => l.filter((x) => x !== b.local));
      if (above?.id) onFocusBlock(above.id, Infinity);
      else onFocusDraft();
      return;
    }
    if (!b.id || b.kind === "Takeaway") return;
    const at = blocks.findIndex((x) => x.id === b.id);
    const next = blocks[at - 1] ?? blocks[at + 1];
    const what = b.kind === "KeyResult" ? "the key result" : "the note";
    void kept(() => commands.deleteBlock(b.id!), `Couldn't delete ${what}.`).then(() => {
      if (next?.id) onFocusBlock(next.id, Infinity);
      toast({
        text: b.kind === "KeyResult" ? "Deleted the key result" : "Deleted a note",
        action: {
          label: "Undo",
          undo: true,
          run: () => undone(() => commands.restoreBlock(b.id!)),
        },
      });
    });
  };

  const blockMenu = (b: Shown): MenuItem[] => {
    const items: MenuItem[] = [
      { label: "Move up", icon: "chevron-up", keys: "Alt ↑", onSelect: () => move(b, -1) },
      { label: "Move down", icon: "chevron-down", keys: "Alt ↓", onSelect: () => move(b, 1) },
    ];
    if (b.kind === "Note")
      items.push(
        b.parent
          ? {
              label: "Make it a note",
              icon: "chevron-up",
              keys: "Alt ←",
              onSelect: () => outdent(b),
            }
          : {
              label: "Make it a subnote",
              icon: "chevron-right",
              keys: "Alt →",
              onSelect: () => indent(b),
            },
      );
    if (b.kind !== "Takeaway")
      items.push({
        label: b.kind === "KeyResult" ? "Delete key result" : "Delete note",
        icon: "delete",
        // No key of its own: in a note, Del deletes a letter (D265).
        danger: true,
        separatorBefore: true,
        onSelect: () => remove(b),
      });
    return items;
  };
  const saved = ids.filter((x): x is string => !!x);
  const at = view.id ? saved.indexOf(view.id) : -1;
  const findingMenu: MenuItem[] = [];
  if (view.id && at > 0)
    findingMenu.push({
      label: "Move up",
      icon: "chevron-up",
      onSelect: () =>
        void kept(
          () => commands.moveFinding(view.id!, at >= 2 ? saved[at - 2] : null),
          "Couldn't move the finding.",
        ),
    });
  if (view.id && at >= 0 && at < saved.length - 1)
    findingMenu.push({
      label: "Move down",
      icon: "chevron-down",
      onSelect: () =>
        void kept(
          () => commands.moveFinding(view.id!, saved[at + 1]),
          "Couldn't move the finding.",
        ),
    });
  findingMenu.push(...more);
  if (view.id)
    findingMenu.push({
      label: "Delete finding",
      icon: "delete",
      danger: true,
      separatorBefore: true,
      onSelect: () => onDelete(view.id!),
    });

  const keys = (b: Shown) => (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && e.ctrlKey) {
      e.preventDefault();
      addNote(b);
    } else if (e.altKey && e.key === "ArrowUp") {
      e.preventDefault();
      move(b, -1);
    } else if (e.altKey && e.key === "ArrowDown") {
      e.preventDefault();
      move(b, 1);
    } else if (e.altKey && e.key === "ArrowRight") {
      e.preventDefault();
      indent(b);
    } else if (e.altKey && e.key === "ArrowLeft") {
      e.preventDefault();
      outdent(b);
    } else if (e.key === "Backspace" && b.kind === "Note" && e.currentTarget.value === "") {
      e.preventDefault();
      remove(b);
    }
  };

  const drop = (target: Shown) => (e: DragEvent) => {
    e.preventDefault();
    const id = dragging;
    setDragging(null);
    const b = blocks.find((x) => x.id === id);
    if (!b || !b.id || !target.id || b.id === target.id || b.parent !== target.parent) return;
    moveTo(b, place(target));
  };

  if (!editing) {
    // FindingCard: the same blocks without controls; one Tab stop, Enter edits the first block.
    const takeaway = blocks.find((b) => b.kind === "Takeaway")?.text ?? "";
    return (
      <section
        className={`finding card${several ? " several" : ""}${found ? " found" : ""}`}
        data-finding={view.key}
        role="group"
        tabIndex={0}
        aria-label={`${name}: ${takeaway.split(/\s+/).slice(0, 8).join(" ")}`}
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target === e.currentTarget) {
            e.preventDefault();
            setOpen(true);
            const id = blocks.find((b) => b.id)?.id;
            if (id) onFocusBlock(id);
          }
        }}
      >
        {several && <FindingHeader name={name} items={findingMenu} />}
        {blocks
          .filter((b) => b.text.trim() || b.kind === "Takeaway")
          .map((b) => (
            <div
              key={b.id ?? b.kind}
              className={`block read${b.parent ? " sub" : ""}`}
              onClick={(e) => {
                setOpen(true);
                if (b.id) onFocusBlock(b.id, clickedAt(e));
              }}
            >
              <span className="block-label">{b.parent ? "Subnote" : labelOf[b.kind]}</span>
              <p className={b.kind === "KeyResult" ? "key-result" : "your-words"}>{b.text}</p>
            </div>
          ))}
        {foot}
      </section>
    );
  }

  // Keys that survive a draft getting its ids: the key result and the takeaway by kind (one each),
  // a note by its draft's key.
  const keyOf = (b: Shown) =>
    b.kind === "Note" ? (b.id ? (localOf[b.id] ?? b.id) : b.local!) : `${view.key}-${b.kind}`;
  const shown: Shown[] = [
    ...blocks,
    ...locals.map((local) => ({
      id: null,
      kind: "Note" as const,
      text: "",
      parent: null,
      version: "",
      local,
    })),
  ];
  return (
    <section
      className={`finding${several ? " several" : ""}${found ? " found" : ""}`}
      data-finding={view.key}
      tabIndex={-1}
      aria-label={name}
      role="group"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open || e.defaultPrevented) return;
        // Only the card closes, not the paper (D140), and it takes the focus back.
        e.preventDefault();
        const card = e.currentTarget;
        setOpen(false);
        window.setTimeout(() => card.focus());
      }}
      onBlur={(e) => {
        // Not left: its own menu or popover (drawn in the top layer), or another window in front.
        if (e.target === document.activeElement) return;
        if (e.relatedTarget?.closest(".menu,.popover,.scrim")) return;
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        if (open) setOpen(false);
        // A draft you leave with nothing written goes (Add finding's, D184).
        const typed = [...e.currentTarget.querySelectorAll("textarea")].some((t) => t.value.trim());
        if (!view.id && !typed) onDropDraft();
        setLocals((l) =>
          l.filter((local) =>
            e.currentTarget
              .querySelector<HTMLTextAreaElement>(`textarea[data-local="${local}"]`)
              ?.value.trim(),
          ),
        );
      }}
    >
      {several && <FindingHeader name={name} items={findingMenu} />}
      {shown.map((b) => (
        <BlockField
          key={keyOf(b)}
          block={b}
          sub={!!b.parent}
          menu={b.id ? blockMenu(b) : []}
          // A draft's blocks have no id yet.
          dragging={!!b.id && dragging === b.id}
          onDragStart={() => setDragging(b.id)}
          onDrop={drop(b)}
          onKeyDown={keys(b)}
          onCreate={(text) => (b.local ? createNote(b.local, text) : createBlock(b.kind, text))}
          onSaving={setSaving}
          onWorking={b.kind === "Takeaway" ? onWorking : undefined}
        />
      ))}
      <div className="finding-adds">
        <button type="button" className="button quiet small" onClick={() => addNote(null)}>
          <Icon name="add" />
          Note
        </button>
        {view.id && !hasKey && (
          <button type="button" className="button quiet small" onClick={addKey}>
            <Icon name="add" />
            Key result
          </button>
        )}
        <span className="save-state" role="status">
          {saving === "saving" ? "Saving…" : saving === "saved" ? "Saved" : ""}
        </span>
      </div>
      {foot}
    </section>
  );
}

/** Where in a block's text a click landed, so the caret goes there (FindingCard). */
function clickedAt(e: MouseEvent): number {
  const at = document.caretPositionFromPoint?.(e.clientX, e.clientY);
  return at?.offsetNode.nodeType === Node.TEXT_NODE &&
    e.currentTarget.lastChild?.contains(at.offsetNode)
    ? at.offset
    : Infinity;
}

function FindingHeader({ name, items }: { name: string; items: MenuItem[] }) {
  return (
    <div className="finding-header">
      <span>{name}</span>
      {items.length > 0 && (
        <MenuButton
          label={`More: ${name}`}
          icon="more"
          className="button quiet icon-only small"
          items={items}
        />
      )}
    </div>
  );
}

/**
 * One block, a plain-text field that grows (FindingEditor). It saves as you type, a moment after
 * you stop; "Saving…" shows only when a save takes over a second. An emptied takeaway is saved when
 * you leave it, so retyping it never sends the paper back to the Inbox (D184).
 */
function BlockField({
  block,
  sub,
  menu,
  dragging,
  onDragStart,
  onDrop,
  onKeyDown,
  onCreate,
  onSaving,
  onWorking,
}: {
  block: Shown;
  sub: boolean;
  menu: MenuItem[];
  dragging: boolean;
  onDragStart: () => void;
  onDrop: (e: DragEvent) => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onCreate: (text: string) => Promise<Block>;
  onSaving: (s: "idle" | "saving" | "saved") => void;
  onWorking?: (typing: boolean) => void;
}) {
  const [text, setText] = useState(block.text);
  const [failed, setFailed] = useState(false);
  const [inField, setInField] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const focused = useRef(false);
  const id = useRef(block.id);
  // The version and text the next save starts from: the field's own last save, or what a reload
  // brought while you weren't in it. A version that arrives while you are isn't yours, so the save
  // still names the one you started from and 05's rule sees two concurrent edits (D89).
  const base = useRef(block.version);
  const sent = useRef(block.text);
  const writing = useRef<Promise<void> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const keep = (b: { id: string | null; version: string; text: string }) => {
    id.current = b.id;
    base.current = b.version;
    sent.current = b.text;
  };
  useEffect(() => {
    // Stamps sort as text: a reload older than your last save is ignored.
    if (!focused.current && block.version > base.current) keep(block);
  });

  // A reload brings the core's text: taken in only while you aren't in the field.
  const [known, setKnown] = useState(block.text);
  if (block.text !== known) {
    setKnown(block.text);
    if (!inField) setText(block.text);
  }

  const save = async (value: string) => {
    window.clearTimeout(timer.current);
    // One at a time, so each starts from the version the one before it returned.
    while (writing.current) await writing.current;
    if (!id.current && !value.trim()) return;
    let done = () => {};
    writing.current = new Promise((resolve) => (done = resolve));
    const slow = window.setTimeout(() => onSaving("saving"), 1000);
    try {
      if (!id.current) keep(await onCreate(value));
      if (value !== sent.current)
        keep(await commands.setBlockText(id.current!, value, base.current));
      setFailed(false);
      onSaving("saved");
    } catch {
      setFailed(true);
      onSaving("idle");
    } finally {
      window.clearTimeout(slow);
      writing.current = null;
      done();
    }
  };
  const schedule = (value: string) => {
    window.clearTimeout(timer.current);
    // An emptied takeaway waits for you to leave it (D184).
    if (block.kind === "Takeaway" && !value.trim()) return;
    timer.current = window.setTimeout(() => void save(value), 400);
  };

  const leave = () => {
    focused.current = false;
    setInField(false);
    onWorking?.(false);
    if (text !== sent.current) void save(text);
  };
  // Closing the paper takes the field away with no blur: that's leaving it too (D184).
  const left = useRef(leave);
  useEffect(() => {
    left.current = leave;
  });
  useEffect(() => () => void (focused.current && left.current()), []);

  const label = sub ? "Subnote" : labelOf[block.kind];
  const empty = !text.trim();
  return (
    <div
      className={`block${sub ? " sub" : ""}${dragging ? " dragging" : ""}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      {block.id && (
        <span
          className="block-handle"
          draggable
          aria-hidden="true"
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            onDragStart();
          }}
        >
          <Icon name="drag" />
        </span>
      )}
      <label className="block-label" htmlFor={fieldId}>
        {label}
        {block.kind === "Takeaway" && empty && <span className="needed"> · Needed to process</span>}
      </label>
      <textarea
        id={fieldId}
        ref={field}
        rows={1}
        data-block={block.id ?? undefined}
        data-local={block.local}
        data-kind={block.kind}
        className={block.kind === "KeyResult" ? "key-result" : "your-words"}
        value={text}
        placeholder={placeholder[block.kind]}
        aria-label={block.kind === "Takeaway" ? "Takeaway, needed to process" : label}
        onFocus={() => {
          focused.current = true;
          setInField(true);
        }}
        onChange={(e) => {
          setText(e.target.value);
          onWorking?.(true);
          schedule(e.target.value);
        }}
        onBlur={leave}
        onKeyDown={onKeyDown}
      />
      {menu.length > 0 && (
        <span className="block-more">
          <MenuButton
            label={`More: ${label}`}
            icon="more"
            className="button quiet icon-only small"
            items={menu}
          />
        </span>
      )}
      {failed && (
        <Notice
          tone="danger"
          actions={
            <button
              type="button"
              className="button secondary small"
              onClick={() => void save(text)}
            >
              Retry
            </button>
          }
        >
          Couldn't save {thisOf[block.kind]}. Your text is still here.
        </Notice>
      )}
    </div>
  );
}
