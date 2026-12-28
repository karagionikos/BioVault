// The category picker (C9, D175, D176, D185): chips for what's chosen, a field that finds or
// creates, and the paper's suggestions, learned ones first. The row adds; Rename (new ones) and
// Ignore are its icon buttons. Once a paper is processed the picker folds into its chips, edited in
// place: × on hover and focus, and "+ Category" opens the field and suggestions right there.

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { commands, type CategoryNode, type Suggestion, type Suggestions } from "../bindings.gen";
import {
  buildTree,
  byName,
  flatten,
  matches,
  nameProblem,
  pathOf,
  sameName,
  suggestionName,
  suggestionPlace,
  suggestionWhy,
} from "../lib/processing";
import { count } from "../lib/format";
import { useShell, useVault } from "../state";
import { CategoryChip, MiniLabel } from "./categories";
import { Notice } from "./feedback";
import { Icon } from "./Icon";
import { Tip } from "./overlays";
import { kept, undone } from "../lib/kept";

type Row =
  | { kind: "suggestion"; s: Suggestion; ignored?: boolean }
  | { kind: "category"; node: CategoryNode }
  | { kind: "create"; name: string };
type Form = { name: string; parent: string | null; s?: Suggestion; error?: string | null };

const keyOf = (s: Suggestion) => `${s.source}:${s.key}`;

export function CategoryPicker({
  paper,
  chosen,
  nodes,
  processed,
  onOpen,
}: {
  paper: string;
  chosen: string[];
  nodes: CategoryNode[];
  /** A processed paper: the chips, edited in place (D185). */
  processed: boolean;
  /** A chip's click opens its category in the list pane (CategoryChip). */
  onOpen?: (category: string) => void;
}) {
  const shell = useShell();
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<Suggestions>({ shown: [], ignored: [] });
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [hi, setHi] = useState(0);
  const [more, setMore] = useState(false);
  const [showIgnored, setShowIgnored] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [browse, setBrowse] = useState(false);
  const [problem, setProblem] = useState<{ text: string; retry: () => void } | null>(null);
  const [said, setSaid] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const formId = useId();

  const load = useCallback(
    () =>
      void commands.suggestCategories(paper).then(
        (s) => {
          setFound(s);
          setLoaded(true);
        },
        () => setLoaded(true),
      ),
    [paper],
  );
  useVault(load);

  /** A row or link used from inside the picker goes away: focus stays here, in the field (D184). */
  const stay = () => {
    if (root.current?.contains(document.activeElement)) field.current?.focus();
  };
  const name = (id: string) => nodes.find((n) => n.id === id)?.name ?? "the category";
  const attempt = (label: string, run: () => Promise<unknown>, after?: () => void) =>
    run().then(
      () => {
        setProblem(null);
        setSaid(`Added ${label}`);
        stay();
        after?.();
      },
      () =>
        setProblem({
          text: `Couldn't add ${label}.`,
          retry: () => void attempt(label, run, after),
        }),
    );
  const accept = (s: Suggestion, rename?: Form, after?: () => void) =>
    attempt(
      rename?.name.trim() ?? suggestionName(s, nodes),
      () =>
        commands.acceptSuggestion(
          paper,
          s.source,
          s.key,
          rename ? rename.name.trim() : null,
          rename ? rename.parent : s.parent,
        ),
      after,
    );
  const addExisting = (n: CategoryNode) =>
    attempt(n.name, () => commands.addToCategory(paper, n.id));
  const create = (f: Form) => {
    // A renamed suggestion may have the name of a category there: it's that one (D188).
    const issue = nameProblem(f.name, f.parent, f.s ? [] : nodes);
    if (issue) return setForm({ ...f, error: issue });
    const done = () => {
      setForm(null);
      setQuery("");
      field.current?.focus();
    };
    if (f.s) return accept(f.s, f, done);
    return attempt(
      f.name.trim(),
      async () => {
        const id = await commands.createCategory(f.name.trim(), f.parent);
        await commands.addToCategory(paper, id);
      },
      done,
    );
  };
  const remove = (id: string) => {
    const label = name(id);
    void commands.removeFromCategory(paper, id).then(
      () => {
        // From the chip's own ×: on to the next chip, else the one before, else to adding one.
        const chips = [...(root.current?.querySelectorAll<HTMLElement>(".chip-remove") ?? [])];
        const at = chips.indexOf(document.activeElement as HTMLElement);
        const add = root.current?.querySelector<HTMLElement>(".chosen > button");
        if (at >= 0) (chips[at + 1] ?? chips[at - 1] ?? add ?? field.current)?.focus();
        shell.toast({
          text: `Removed ${label}`,
          action: {
            label: "Undo",
            undo: true,
            run: () => undone(() => commands.addToCategory(paper, id)),
          },
        });
      },
      () => setProblem({ text: `Couldn't remove ${label}.`, retry: () => remove(id) }),
    );
  };

  const shown = found.shown.filter((s) => !s.category || !chosen.includes(s.category));
  const rows: Row[] = useMemo(() => {
    if (!query.trim()) {
      const list: Row[] = (more ? shown : shown.slice(0, 5)).map((s) => ({
        kind: "suggestion",
        s,
      }));
      if (showIgnored)
        list.push(...found.ignored.map((s) => ({ kind: "suggestion" as const, s, ignored: true })));
      return list;
    }
    const mine: Row[] = nodes
      .filter((n) => !chosen.includes(n.id) && matches(query, n.name))
      .sort((a, b) => byName(a.name, b.name))
      .map((node) => ({ kind: "category", node }));
    const sugg: Row[] = shown
      .filter((s) => !s.category && matches(query, s.label))
      .map((s) => ({ kind: "suggestion", s }));
    return [...mine, ...sugg, { kind: "create", name: query.trim() }];
  }, [query, more, showIgnored, shown, found.ignored, nodes, chosen]);

  const choose = (r: Row) => {
    if (r.kind === "category") return addExisting(r.node).then(() => setQuery(""));
    if (r.kind === "suggestion") return accept(r.s).then(() => setQuery(""));
    // Create: if the name is already yours at the top level, that's the one (D175).
    const same = nodes.find((n) => !n.parent && sameName(n.name, r.name));
    if (same) return addExisting(same).then(() => setQuery(""));
    setForm({ name: r.name, parent: null });
  };

  const fieldKeys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!query) root.current?.querySelector<HTMLElement>(".suggestion-row .row-add")?.focus();
      else
        setHi((h) => Math.max(0, Math.min(rows.length - 1, h + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter" && query.trim() && rows[hi]) {
      e.preventDefault();
      void choose(rows[hi]);
    } else if (e.key === "Backspace" && !query && chosen.length) {
      root.current
        ?.querySelectorAll<HTMLElement>(".chosen .chip-remove")
        [chosen.length - 1]?.focus();
    }
  };
  const rowKeys = (e: KeyboardEvent<HTMLElement>) => {
    const row = (e.target as HTMLElement).closest(".suggestion-row");
    if (!row) return;
    const all = [...(root.current?.querySelectorAll<HTMLElement>(".suggestion-row") ?? [])];
    const i = all.indexOf(row as HTMLElement);
    const inRow = [...row.querySelectorAll<HTMLElement>("button")];
    const j = inRow.indexOf(e.target as HTMLElement);
    const go: Record<string, () => void> = {
      ArrowDown: () => all[i + 1]?.querySelector<HTMLElement>(".row-add")?.focus(),
      ArrowUp: () =>
        i > 0 ? all[i - 1].querySelector<HTMLElement>(".row-add")?.focus() : field.current?.focus(),
      ArrowRight: () => inRow[j + 1]?.focus(),
      ArrowLeft: () => inRow[j - 1]?.focus(),
    };
    if (go[e.key]) {
      e.preventDefault();
      go[e.key]();
    }
  };

  // Once processed, the picker folds into the chips until "+ Category" (D185).
  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);
  const folded = processed && !open;
  const chips = (
    <div className="chosen">
      {chosen.map((id) => (
        <CategoryChip
          key={id}
          id={id}
          nodes={nodes}
          removeOnHover={folded}
          onRemove={() => remove(id)}
          onOpen={onOpen ? () => onOpen(id) : undefined}
        />
      ))}
      {folded && (
        <button type="button" className="button quiet small" onClick={() => setOpen(true)}>
          <Icon name="add" />
          Category
        </button>
      )}
    </div>
  );
  const notice = problem && (
    <Notice
      tone="danger"
      actions={
        <button type="button" className="button secondary small" onClick={problem.retry}>
          Retry
        </button>
      }
    >
      {problem.text}
    </Notice>
  );
  if (folded)
    return (
      <div className="picker folded" ref={root}>
        {chosen.length === 0 && (
          <p className="caption-line">No category yet. A paper needs one to be processed.</p>
        )}
        {chips}
        {notice}
      </div>
    );

  const tree = flatten(buildTree(nodes));
  return (
    <div
      className="picker"
      ref={root}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !processed || e.defaultPrevented) return;
        e.preventDefault();
        setOpen(false);
        window.setTimeout(() =>
          root.current?.querySelector<HTMLElement>(".chosen > button")?.focus(),
        );
      }}
      onBlur={(e) => {
        if (e.target === document.activeElement) return; // another window in front
        if (processed && !e.currentTarget.contains(e.relatedTarget as Node) && !form)
          setOpen(false);
      }}
    >
      {chosen.length ? (
        chips
      ) : (
        <p className="caption-line">No category yet. A paper needs one to be processed.</p>
      )}
      <div className="field-with-icon picker-field">
        <Icon name="search" />
        <input
          ref={field}
          className="text-field"
          value={query}
          placeholder="Find or create a category"
          aria-label="Find or create a category"
          onChange={(e) => {
            setQuery(e.target.value);
            setHi(0);
          }}
          onKeyDown={fieldKeys}
        />
      </div>
      {form && (
        <div className="picker-form" role="group" aria-label="New category">
          <label className="form-label" htmlFor={`${formId}-name`}>
            New category
          </label>
          <input
            id={`${formId}-name`}
            className={`text-field${form.error ? " invalid" : ""}`}
            value={form.name}
            autoFocus
            onChange={(e) => setForm({ ...form, name: e.target.value, error: null })}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setForm(null);
                field.current?.focus();
              } else if (e.key === "Enter") {
                e.preventDefault();
                void create(form);
              }
            }}
          />
          {form.error && (
            <p className="form-note error">
              <Icon name="error" />
              {form.error}
            </p>
          )}
          <label className="form-label" htmlFor={`${formId}-under`}>
            Under
          </label>
          <select
            id={`${formId}-under`}
            className="select-field"
            value={form.parent ?? ""}
            onChange={(e) => setForm({ ...form, parent: e.target.value || null, error: null })}
          >
            <option value="">Top level</option>
            {tree.map((n) => (
              <option key={n.id} value={n.id}>
                {" ".repeat(n.depth)}
                {n.name}
              </option>
            ))}
          </select>
          <div className="picker-form-actions">
            <button
              type="button"
              className="button quiet small"
              onClick={() => {
                setForm(null);
                field.current?.focus();
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="button secondary small"
              onClick={() => void create(form)}
            >
              <Icon name="add" />
              Create and add
            </button>
          </div>
        </div>
      )}
      {!form && (
        <div className="suggestions" onKeyDown={rowKeys}>
          {!query && loaded && shown.length + found.ignored.length === 0 && (
            <p className="caption-line">
              {found.shown.length > 0
                ? "Every suggested category is on this paper."
                : "No suggestions: this paper has no OpenAlex topics or MeSH headings."}{" "}
              Type a name to find or create a category.
            </p>
          )}
          {!query && !loaded && (
            <div className="suggestion-skeleton" aria-hidden="true">
              <span />
              <span />
            </div>
          )}
          {!query && shown.length > 0 && <MiniLabel>Suggested</MiniLabel>}
          {query && rows.some((r) => r.kind === "category") && (
            <MiniLabel>Your categories</MiniLabel>
          )}
          {rows.map((r, i) => (
            <PickerRow
              key={
                r.kind === "suggestion" ? keyOf(r.s) : r.kind === "category" ? r.node.id : "create"
              }
              row={r}
              nodes={nodes}
              highlighted={!!query && i === hi}
              onChoose={() => void choose(r)}
              onRename={
                r.kind === "suggestion" && !r.s.category
                  ? () => setForm({ name: r.s.label, parent: r.s.parent, s: r.s })
                  : undefined
              }
              onIgnore={
                r.kind === "suggestion" && !r.ignored
                  ? () =>
                      void kept(
                        () => commands.ignoreSuggestion(paper, r.s.source, r.s.key),
                        "Couldn't ignore the suggestion.",
                      ).then(() => {
                        setSaid(`Ignored ${suggestionName(r.s, nodes)}`);
                        stay();
                      })
                  : undefined
              }
            />
          ))}
          {!query && (
            <div className="picker-links">
              {!more && shown.length > 5 && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setMore(true);
                    stay();
                  }}
                >
                  Show {count(shown.length - 5)} more
                </button>
              )}
              {!showIgnored && found.ignored.length > 0 && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setShowIgnored(true);
                    stay();
                  }}
                >
                  Show {count(found.ignored.length)} ignored
                </button>
              )}
              {nodes.length > 0 && (
                <button
                  type="button"
                  className="text-button"
                  aria-expanded={browse}
                  onClick={() => setBrowse(!browse)}
                >
                  {browse ? "Hide all categories" : "Browse all categories"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {browse && !form && (
        <div className="picker-browse" role="tree" aria-label="All categories">
          {tree.map((n) => {
            const on = chosen.includes(n.id);
            return (
              <button
                key={n.id}
                type="button"
                role="treeitem"
                aria-level={n.depth + 1}
                aria-selected={on}
                className={`browse-row${n.depth ? " child" : ""}`}
                style={{ paddingLeft: `calc(var(--space-2) + ${n.depth} * var(--space-4))` }}
                onClick={() => (on ? remove(n.id) : void addExisting(n))}
              >
                <span className="browse-name">{n.name}</span>
                {on && <Icon name="check" />}
              </button>
            );
          })}
        </div>
      )}
      {notice}
      <span className="sr-only" role="status">
        {said}
      </span>
    </div>
  );
}

function PickerRow({
  row,
  nodes,
  highlighted,
  onChoose,
  onRename,
  onIgnore,
}: {
  row: Row;
  nodes: CategoryNode[];
  highlighted: boolean;
  onChoose: () => void;
  onRename?: () => void;
  onIgnore?: () => void;
}) {
  let name: string;
  let place = "";
  let why: string;
  if (row.kind === "suggestion") {
    name = suggestionName(row.s, nodes);
    place = suggestionPlace(row.s, nodes);
    why = row.ignored ? "Ignored" : suggestionWhy(row.s);
  } else if (row.kind === "category") {
    name = row.node.name;
    place = pathOf(row.node.id, nodes).slice(0, -1).join(" › ") || "Top level";
    why = `${count(row.node.count)} ${row.node.count === 1 ? "paper" : "papers"}`;
  } else {
    name = `Create "${row.name}"`;
    why = "Choose where it goes";
  }
  return (
    <div className={`suggestion-row${highlighted ? " highlighted" : ""}`}>
      <button
        type="button"
        className="row-add"
        onClick={onChoose}
        aria-label={row.kind === "create" ? name : `Add ${name}`}
      >
        <span className="add-circle">
          <Icon name="add" />
        </span>
        <span className="suggestion-text">
          <span className="suggestion-line">
            <span className="suggestion-name">{name}</span>
            {place && <span className="suggestion-place">{place}</span>}
          </span>
          <span className="suggestion-why">{why}</span>
        </span>
      </button>
      {onRename && (
        <Tip text={`Rename ${name}`}>
          <button
            type="button"
            className="button quiet icon-only small"
            aria-label={`Rename ${name}`}
            onClick={onRename}
          >
            <Icon name="edit" />
          </button>
        </Tip>
      )}
      {onIgnore && (
        <Tip text={`Ignore ${name}`}>
          <button
            type="button"
            className="button quiet icon-only small"
            aria-label={`Ignore ${name}`}
            onClick={onIgnore}
          >
            <Icon name="close" />
          </button>
        </Tip>
      )}
    </div>
  );
}
