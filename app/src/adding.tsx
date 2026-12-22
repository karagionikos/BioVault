// Adding by identifier (S3, D147, D149, D159, D164): the Add by DOI or PMID popover under Home's
// +, and the search box, which recognises the same and adds on Enter. The outcomes (adder.tsx):
// saved, already in your vault, likely the same (the comparison), not found, or a lookup that
// errors.

import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { idNames, useAdder, type AddState } from "./adder";
import { commands, type Identifier, type Input, type Recognized } from "./bindings.gen";
import { Icon, Spinner } from "./components/Icon";
import { Popover } from "./components/overlays";
import { list, sourceNames } from "./lib/format";
import { isLink } from "./lib/links";
import { useShell } from "./state";

/** The line under a field that says how adding goes (D147, D159, D164). */
function AddStatus({
  state,
  onRetry,
  onByHand,
  popover,
  named,
}: {
  state: AddState;
  onRetry: (id: Identifier) => void;
  onByHand: (id: Identifier | null) => void;
  /** In the popover the words are its help line and the buttons its footer (PasteDoiPopover). */
  popover?: boolean;
  /** What the popover recognised, "a PMID", for "Looks like a PMID · looking it up in …". */
  named?: string | null;
}) {
  if (state.kind === "adding")
    return (
      <p className={popover ? "form-note" : "add-status"} role="status">
        {!popover && <Spinner />}
        {popover ? (named ? `Looks like ${named} · looking it up` : "Looking it up") : "Adding…"}
        {state.pending.length > 0 &&
          (popover
            ? ` in ${list(state.pending.map((s) => sourceNames[s]))}…`
            : ` Looking in ${list(state.pending.map((s) => sourceNames[s]))}.`)}
      </p>
    );
  if (state.kind === "waiting")
    return (
      <p className={popover ? "form-note" : "add-status"} role="status">
        <Icon name="offline" />
        <span>
          You're offline. Adding waits for the internet; Add by hand works now.{" "}
          {/* Windows may say it's online with no internet behind it: no "online" signal comes. */}
          <button type="button" className="text-button" onClick={() => onRetry(state.id)}>
            Retry
          </button>{" "}
          <button type="button" className="text-button" onClick={() => onByHand(state.id)}>
            Add by hand
          </button>
        </span>
      </p>
    );
  const buttons = (children: ReactNode) =>
    popover ? <div className="popover-footer">{children}</div> : children;
  if (state.kind === "notFound") {
    // "this DOI" (a DOI is long), "PMID 4123456" (PasteDoiPopover).
    const what =
      state.id.kind === "Doi" ? "this DOI" : `${idNames[state.id.kind]} ${state.id.value}`;
    return (
      <div className={popover ? undefined : "add-status"} role="status">
        <p className={popover ? "form-note" : undefined}>
          No source has {what}. Check it, or add the paper by hand.
        </p>
        {buttons(
          <button type="button" className="button primary small" onClick={() => onByHand(state.id)}>
            Add by hand
          </button>,
        )}
      </div>
    );
  }
  if (state.kind === "failed") {
    const name = idNames[state.id.kind];
    const failed = state.failed.map((f) => f.source);
    const every = !state.asked.length || state.asked.every((s) => failed.includes(s));
    const text = every
      ? `Couldn't reach the sources. Your ${name} may be fine.`
      : `Couldn't reach ${list(failed.map((s) => sourceNames[s]))}, and the other sources don't have this ${name}. It may still be fine.`;
    return (
      <div className={popover ? undefined : "add-status"} role="status">
        <p className={popover ? "form-note caution" : undefined}>
          {popover && <Icon name="warning" />}
          {text}
        </p>
        {buttons(
          <>
            <button
              type="button"
              className="button primary small"
              onClick={() => onRetry(state.id)}
            >
              Retry
            </button>
            <button
              type="button"
              className="button secondary small"
              onClick={() => onByHand(state.id)}
            >
              Add by hand
            </button>
          </>,
        )}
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
  onClear,
  placeholder,
  onByHand,
  children,
  className = "search-box",
}: {
  inputRef?: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSearch: (query: string) => void;
  /** Find papers' box: its × and Esc clear the search too, not only the text (D178). */
  onClear?: () => void;
  placeholder: string;
  onByHand: (id: Identifier | null) => void;
  children?: ReactNode;
  className?: string;
}) {
  const [answer, setRecognized] = useState<{ text: string; r: Recognized } | null>(null);
  // What the text holds now: an answer for older text, or for an empty box, counts for nothing.
  const recognized = answer && answer.text === value && value.trim() ? answer.r : null;
  const adder = useAdder(() => onChange(""));
  const { reset } = adder;
  // A lookup's message belongs to the text it was for: new text, however it came (typed, a recent
  // search, Home's box), drops it (D178).
  const was = useRef(value);
  useEffect(() => {
    if (was.current !== value) reset();
    was.current = value;
  }, [value, reset]);
  const clear = () => (onClear ? onClear() : onChange(""));
  // A link with no DOI or PMID in it would only search its own text (D178).
  const link = !recognized?.id && /^https?:\/\/\S+$/i.test(value.trim());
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
        {!className.includes("home-box") && <Icon name="search" size="m" />}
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
              clear();
            }
          }}
        />
        {onClear && value && (
          <button
            type="button"
            className="button quiet icon-only small"
            aria-label="Clear the search"
            onClick={() => {
              clear();
              inputRef?.current?.focus();
            }}
          >
            <Icon name="close" />
          </button>
        )}
        {children}
      </form>
      {id && adder.state.kind === "idle" && (
        <p className="search-hint">
          <Icon name="check" />
          Looks like {idNames[id.kind] === "DOI" ? "a DOI" : `a ${idNames[id.kind]}`} · Enter adds
          it to the Inbox
        </p>
      )}
      {link && adder.state.kind === "idle" && (
        <p className="search-hint">
          <Icon name="info" />
          <span>
            That link has no DOI or PMID in it, so searching it finds nothing. Copy the DOI from the
            paper's page, or{" "}
            <button type="button" className="text-button" onClick={() => onByHand(null)}>
              add it by hand
            </button>
            .
          </span>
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
 * `link` is Add link: a paper's link adds the paper, and any other can start a lead (D209). `forPaper` adds the identifier to a hand-entered paper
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
  const shell = useShell();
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
  const fieldId = useId();
  // Not a paper's: the core has read it and found no identifier in it.
  const other = !!link && !id && !!recognized && isLink(value);
  const submit = () => {
    if (other) {
      onClose();
      return shell.go("inbox", { lead: { link: value.trim() } });
    }
    if (!id) return setError(true);
    if (forPaper) {
      forPaper(id);
      onClose();
    } else void adder.add(id);
  };
  const busy = adder.state.kind === "adding";
  const named = id && (idNames[id.kind] === "DOI" ? "a DOI" : `a ${idNames[id.kind]}`);
  return (
    <Popover label={title} anchor={anchor} onClose={onClose} wide>
      <h2 className="popover-title">{title}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {/* PasteDoiPopover: the field's label, the paste-doi icon inside it, one help line. */}
        <div className={`form-row tight${error ? " invalid" : ""}`}>
          <label htmlFor={fieldId} className="form-label">
            {link ? "A link" : "DOI, PMID or PMCID"}
          </label>
          <div className="field-with-icon">
            <Icon name={link ? "add-link" : "paste-doi"} />
            <input
              id={fieldId}
              className={`text-field${link ? "" : " identifier-field"}`}
              placeholder={link ? "https://" : "DOI, PMID, PMCID or a paper's URL"}
              aria-invalid={error}
              aria-describedby={`${fieldId}-note`}
              value={value}
              onChange={(e) => {
                setError(false);
                adder.reset();
                setValue(e.target.value);
              }}
            />
            {busy && <Spinner />}
          </div>
          <div id={`${fieldId}-note`}>
            {error ? (
              <p className="form-note error">
                <Icon name="error" />
                {link
                  ? "That isn't a link. A link starts with http:// or https://."
                  : "That isn't a DOI, PMID, PMCID or URL. To search for papers, use the search box."}
              </p>
            ) : adder.state.kind !== "idle" ? (
              <AddStatus
                popover
                named={named}
                state={adder.state}
                onRetry={(i) => void adder.add(i)}
                onByHand={(i) => (onClose(), onByHand(i))}
              />
            ) : id ? (
              <p className="form-note ok">
                <Icon name="check" />
                <span className="ok-words">
                  {value.trim().startsWith("http")
                    ? `A link with ${named} in it`
                    : `Looks like ${named}`}
                </span>
              </p>
            ) : other ? (
              <p className="form-note" role="status">
                <Icon name="info" />
                No DOI or PMID in this link. If it's a paper's page, copy its DOI from there; any
                other link can start a lead.
              </p>
            ) : (
              <p className="form-note">
                {link
                  ? "A paper's page adds the paper; any other link can start a lead."
                  : "Paste or type one identifier."}
              </p>
            )}
          </div>
        </div>
        {adder.state.kind !== "notFound" && adder.state.kind !== "failed" && (
          <div className="popover-footer">
            {other ? (
              <button type="submit" className="button primary small">
                <Icon name="lead" />
                New lead
              </button>
            ) : (
              <button type="submit" className="button primary small" disabled={!id || busy}>
                {busy && <Spinner />}
                {busy ? "Adding…" : forPaper ? "Add and look it up" : "Add to Inbox"}
              </button>
            )}
          </div>
        )}
      </form>
      {adder.dialog}
    </Popover>
  );
}
