// Adding by identifier (S3, D147, D149, D159, D164): the Add by DOI or PMID popover under Home's
// +, and the search box, which recognises the same and adds on Enter. The outcomes (adder.tsx):
// saved, already in your vault, likely the same (the comparison), not found, or a lookup that
// errors.

import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { idNames, useAdder, type AddState } from "./adder";
import { commands, type Identifier, type Input, type Recognized } from "./bindings.gen";
import { Icon, Spinner } from "./components/Icon";
import { Popover } from "./components/overlays";
import { list, sourceNames } from "./lib/format";

/** The line under a field that says how adding goes (D147, D159, D164). */
function AddStatus({
  state,
  onRetry,
  onByHand,
}: {
  state: AddState;
  onRetry: (id: Identifier) => void;
  onByHand: (id: Identifier | null) => void;
}) {
  if (state.kind === "adding")
    return (
      <p className="add-status" role="status">
        <Spinner />
        Adding…
        {state.pending.length > 0 &&
          ` Looking in ${list(state.pending.map((s) => sourceNames[s]))}.`}
      </p>
    );
  if (state.kind === "waiting")
    return (
      <p className="add-status" role="status">
        <Icon name="offline" />
        You're offline. Adding waits for the internet; Add by hand works now.
        {/* Windows may say it's online with no internet behind it: no "online" signal comes. */}
        <button type="button" className="text-button" onClick={() => onRetry(state.id)}>
          Retry
        </button>
        <button type="button" className="text-button" onClick={() => onByHand(state.id)}>
          Add by hand
        </button>
      </p>
    );
  if (state.kind === "notFound")
    return (
      <div className="add-status" role="status">
        <p>
          No source has {idNames[state.id.kind]} {state.id.value}.
        </p>
        <button type="button" className="button primary small" onClick={() => onByHand(state.id)}>
          Add by hand
        </button>
      </div>
    );
  if (state.kind === "failed") {
    const name = idNames[state.id.kind];
    const failed = state.failed.map((f) => f.source);
    const every = !state.asked.length || state.asked.every((s) => failed.includes(s));
    const text = every
      ? `Couldn't reach the sources. Your ${name} may be fine.`
      : `Couldn't reach ${list(failed.map((s) => sourceNames[s]))}, and the other sources don't have this ${name}. It may still be fine.`;
    return (
      <div className="add-status" role="status">
        <p>{text}</p>
        <button type="button" className="button primary small" onClick={() => onRetry(state.id)}>
          Retry
        </button>
        <button type="button" className="button secondary small" onClick={() => onByHand(state.id)}>
          Add by hand
        </button>
      </div>
    );
  }
  return null;
}

/**
 * The search box (C2): it searches, and recognises an identifier in either form D147 lists, with
 * the hint "Looks like a DOI · Enter adds it to the Inbox". Bare digits search; 5 to 8 of them
 * offer "Add PMID … instead" (D149). Esc clears it.
 */
export function SearchBox({
  inputRef,
  value,
  onChange,
  onSearch,
  placeholder,
  onByHand,
  children,
  className = "search-box",
}: {
  inputRef?: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSearch: (query: string) => void;
  placeholder: string;
  onByHand: (id: Identifier | null) => void;
  children?: ReactNode;
  className?: string;
}) {
  const [answer, setRecognized] = useState<{ text: string; r: Recognized } | null>(null);
  // What the text holds now: an answer for older text, or for an empty box, counts for nothing.
  const recognized = answer && answer.text === value && value.trim() ? answer.r : null;
  const adder = useAdder(() => onChange(""));
  useEffect(() => {
    let current = true;
    if (value.trim())
      void commands
        .recognize(value, "SearchBox")
        .then((r) => current && setRecognized({ text: value, r }));
    return () => {
      current = false;
    };
  }, [value]);
  const id = recognized?.id;
  return (
    <div className="search-area">
      <form
        className={className}
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (id) void adder.add(id);
          else if (value.trim()) onSearch(value.trim());
        }}
      >
        <Icon name="search" size="m" />
        <input
          ref={inputRef}
          className="search-input"
          type="search"
          aria-label={placeholder}
          placeholder={placeholder}
          value={value}
          onChange={(e) => {
            adder.reset();
            onChange(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && value) {
              e.preventDefault();
              onChange("");
            }
          }}
        />
        {children}
      </form>
      {id && adder.state.kind === "idle" && (
        <p className="search-hint">
          <Icon name="check" />
          Looks like {idNames[id.kind] === "DOI" ? "a DOI" : `a ${idNames[id.kind]}`} · Enter adds
          it to the Inbox
        </p>
      )}
      {recognized?.maybe_pmid && (
        <p className="search-hint">
          <button
            type="button"
            className="text-button"
            onClick={() => void adder.add({ kind: "Pmid", value: recognized.maybe_pmid! })}
          >
            Add PMID {recognized.maybe_pmid} instead
          </button>
        </p>
      )}
      <AddStatus state={adder.state} onRetry={(i) => void adder.add(i)} onByHand={onByHand} />
      {adder.dialog}
    </div>
  );
}

/**
 * The Add by DOI or PMID popover (D147, D159), 360 wide: one identifier field and Add to Inbox,
 * disabled until something is recognised. Enter adds; Esc closes and returns focus to +.
 * `link` is Add link (a paper's URL, 07). `forPaper` adds the identifier to a hand-entered paper
 * and looks it up, so a found record joins it (D150).
 */
export function AddPopover({
  anchor,
  link,
  forPaper,
  onClose,
  onByHand,
}: {
  anchor: RefObject<HTMLElement | null>;
  link?: boolean;
  forPaper?: (id: Identifier) => void;
  onClose: () => void;
  onByHand: (id: Identifier | null) => void;
}) {
  const [value, setValue] = useState("");
  const [answer, setRecognized] = useState<{ text: string; r: Recognized } | null>(null);
  // What the text holds now: an answer for older text, or for an empty box, counts for nothing.
  const recognized = answer && answer.text === value && value.trim() ? answer.r : null;
  const [error, setError] = useState(false);
  const adder = useAdder(onClose);
  const input: Input = "Popover";
  useEffect(() => {
    let current = true;
    if (value.trim())
      void commands
        .recognize(value, input)
        .then((r) => current && setRecognized({ text: value, r }));
    return () => {
      current = false;
    };
  }, [value, input]);
  const id = recognized?.id ?? null;
  const title = link ? "Add link" : "Add by DOI or PMID";
  const submit = () => {
    if (!id) return setError(true);
    if (forPaper) {
      forPaper(id);
      onClose();
    } else void adder.add(id);
  };
  return (
    <Popover label={title} anchor={anchor} onClose={onClose} wide>
      <h2 className="popover-title">{title}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          className="text-field identifier-field"
          aria-label={link ? "A paper's link" : "DOI, PMID or PMCID"}
          placeholder={link ? "A paper's link" : "DOI, PMID or PMCID"}
          aria-invalid={error}
          value={value}
          onChange={(e) => {
            setError(false);
            adder.reset();
            setValue(e.target.value);
          }}
        />
        {id && !error && (
          <p className="form-note ok">
            <Icon name="check" />
            Looks like {idNames[id.kind] === "DOI" ? "a DOI" : `a ${idNames[id.kind]}`}
          </p>
        )}
        {error && (
          <p className="form-note error">
            <Icon name="error" />
            That isn't a DOI, PMID, PMCID or URL. To search for papers, use the search box.
          </p>
        )}
        <AddStatus
          state={adder.state}
          onRetry={(i) => void adder.add(i)}
          onByHand={(i) => (onClose(), onByHand(i))}
        />
        {adder.state.kind !== "notFound" && adder.state.kind !== "failed" && (
          <div className="popover-footer">
            <button
              type="submit"
              className="button primary"
              disabled={!id || adder.state.kind === "adding"}
            >
              {forPaper ? "Add and look it up" : "Add to Inbox"}
            </button>
          </div>
        )}
      </form>
      {adder.dialog}
    </Popover>
  );
}
