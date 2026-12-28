// Adding by identifier (S3, D147, D149, D159, D164): the Add by DOI or PMID popover under Home's
// +, and the search box, which recognises the same and adds on Enter. The outcomes (adder.tsx):
// saved, already in your vault, likely the same (the comparison), not found, or a lookup that
// errors.

import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { idNames, useAdder, type AddState } from "./adder";
import { commands, type Identifier, type Input, type Recognized } from "./bindings.gen";
import { Icon, Spinner } from "./components/Icon";
import { Popover } from "./components/overlays";
import { an, list, sourceNames } from "./lib/format";
import { isLink } from "./lib/links";
import { useShell } from "./state";

/** Where an answer shows: under a box, in a popover (its help line and footer) or in Home's foot. */
type Place = "under" | "popover" | "foot";

/**
 * The line that says how adding goes (D147, D159, D164). In Home's foot its actions are text buttons at
 * the end, Add by hand first: Send is the one accent fill there (D129, D256).
 */
function AddStatus({
  state,
  onRetry,
  onByHand,
  place = "under",
  named,
}: {
  state: AddState;
  onRetry: (id: Identifier) => void;
  onByHand: (id: Identifier | null) => void;
  place?: Place;
  /** What the popover recognised, "a PMID", for "Looks like a PMID · looking it up in …". */
  named?: string | null;
}) {
  if (state.kind === "idle") return null;
  const popover = place === "popover";
  if (state.kind === "adding")
    return (
      // The foot is a status itself.
      <p
        className={popover ? "form-note" : "add-status"}
        role={place === "foot" ? undefined : "status"}
      >
        {!popover && <Spinner />}
        {popover ? (named ? `Looks like ${named} · looking it up` : "Looking it up") : "Adding…"}
        {state.pending.length > 0 &&
          (popover
            ? ` in ${list(state.pending.map((s) => sourceNames[s]))}…`
            : ` Looking in ${list(state.pending.map((s) => sourceNames[s]))}.`)}
      </p>
    );
  const { id } = state;
  const button = (words: string, run: () => void, className = "text-button") => (
    <button type="button" className={className} onClick={run}>
      {words}
    </button>
  );
  const byHand = (className?: string) => button("Add by hand", () => onByHand(id), className);
  const again = (className?: string) => button("Retry", () => onRetry(id), className);
  // Windows may say it's online with no internet behind it, and no "online" signal comes: Retry.
  const offline = "You're offline. Adding waits for the internet; Add by hand works now.";
  // "this DOI" (a DOI is long), "PMID 4123456" (PasteDoiPopover).
  const what = id.kind === "Doi" ? "this DOI" : `${idNames[id.kind]} ${id.value}`;
  const words =
    state.kind === "waiting"
      ? offline
      : state.kind === "notFound"
        ? `No source has ${what}. Check it, or add the paper by hand.`
        : failedWords(state);
  if (place === "foot")
    return (
      <div className={`add-status${state.kind === "failed" ? " caution" : ""}`}>
        {state.kind === "waiting" && <Icon name="offline" />}
        {state.kind === "failed" && <Icon name="warning" />}
        <p>{words}</p>
        <span className="foot-actions">
          {byHand()}
          {state.kind !== "notFound" && again()}
        </span>
      </div>
    );
  if (state.kind === "waiting")
    return (
      <p className={popover ? "form-note" : "add-status"} role="status">
        <Icon name="offline" />
        <span>
          {words} {again()} {byHand()}
        </span>
      </p>
    );
  const failed = state.kind === "failed";
  const buttons = (
    <>
      {failed && again("button primary small")}
      {byHand(`button ${failed ? "secondary" : "primary"} small`)}
    </>
  );
  return (
    <div className={popover ? undefined : "add-status"} role="status">
      <p className={popover ? `form-note${failed ? " caution" : ""}` : undefined}>
        {popover && failed && <Icon name="warning" />}
        {words}
      </p>
      {popover ? <div className="popover-footer">{buttons}</div> : buttons}
    </div>
  );
}

function failedWords(state: Extract<AddState, { kind: "failed" }>) {
  const name = idNames[state.id.kind];
  const failed = state.failed.map((f) => f.source);
  const every = !state.asked.length || state.asked.every((s) => failed.includes(s));
  return every
    ? `Couldn't reach the sources. Your ${name} may be fine.`
    : `Couldn't reach ${list(failed.map((s) => sourceNames[s]))}, and the other sources don't have this ${name}. It may still be fine.`;
}

/**
 * The search box (C2): it searches, and recognises an identifier in either form D147 lists, with
 * the hint "Looks like a DOI · Enter adds it to the Inbox". Bare digits search; 5 to 8 of them
 * offer "Add PMID … instead" (D149). Esc clears it. On Home the box ends in a foot (D256): how your
 * vault stands, or what the box answers, in one place and one height, so nothing moves.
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
  foot,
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
  /** Home's box: what its foot says at rest. */
  foot?: string;
}) {
  const [answer, setRecognized] = useState<{ text: string; r: Recognized } | null>(null);
  // What the text holds now: an answer for older text, or for an empty box, counts for nothing.
  const recognized = answer && answer.text === value && value.trim() ? answer.r : null;
  const home = foot !== undefined;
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
  const pmid = recognized?.maybe_pmid;
  const answers =
    adder.state.kind !== "idle" ? (
      <AddStatus
        place={home ? "foot" : "under"}
        state={adder.state}
        onRetry={(i) => void adder.add(i)}
        onByHand={onByHand}
      />
    ) : id ? (
      <p className="search-hint">
        <Icon name="check" />
        Looks like {an(idNames[id.kind])} · Enter adds it to the Inbox
      </p>
    ) : link ? (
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
    ) : pmid ? (
      <p className="search-hint">
        <button
          type="button"
          className="text-button"
          onClick={() => void adder.add({ kind: "Pmid", value: pmid })}
        >
          Add PMID {pmid} instead
        </button>
      </p>
    ) : null;
  return (
    <div className="search-area">
      <form
        className={`search-box${home ? " home-box" : ""}`}
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (adder.state.kind === "adding") return;
          if (id) void adder.add(id);
          else if (value.trim()) onSearch(value.trim());
        }}
      >
        {!home && <Icon name="search" size="m" />}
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
        {home && (
          <div className="home-foot" role="status">
            {answers ?? <p>{foot}</p>}
          </div>
        )}
      </form>
      {!home && answers}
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
    if (unfit) return;
    if (forPaper) {
      forPaper(id);
      onClose();
    } else void adder.add(id);
  };
  const busy = adder.state.kind === "adding";
  const named = id && an(idNames[id.kind]);
  // A paper typed by hand keeps the identifiers its form has.
  const unfit = !!forPaper && id?.kind === "OpenAlex";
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
        <div className={`form-row tight${error || unfit ? " invalid" : ""}`}>
          <label htmlFor={fieldId} className="form-label">
            {link ? "A link" : "DOI, PMID or PMCID"}
          </label>
          <div className="field-with-icon">
            <Icon name={link ? "add-link" : "paste-doi"} />
            <input
              id={fieldId}
              className={`text-field${link ? "" : " identifier-field"}`}
              placeholder={link ? "https://" : "DOI, PMID, PMCID or a paper's URL"}
              aria-invalid={error || unfit}
              aria-describedby={`${fieldId}-note`}
              value={value}
              onKeyDown={(e) => {
                // Add is off until something is recognised, and a form with its button off isn't sent:
                // Enter still says why.
                if (e.key !== "Enter" || id || other || !value.trim()) return;
                e.preventDefault();
                submit();
              }}
              onChange={(e) => {
                setError(false);
                adder.reset();
                setValue(e.target.value);
              }}
            />
            {busy && <Spinner />}
          </div>
          <div id={`${fieldId}-note`}>
            {error || unfit ? (
              <p className="form-note error">
                <Icon name="error" />
                {unfit
                  ? "An OpenAlex ID can't be added to this paper. Use its DOI, PMID or PMCID."
                  : link
                    ? "That isn't a link. A link starts with http:// or https://."
                    : "That isn't a DOI, PMID, PMCID or URL. To search for papers, use the search box."}
              </p>
            ) : adder.state.kind !== "idle" ? (
              <AddStatus
                place="popover"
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
              <button
                type="submit"
                className="button primary small"
                disabled={!id || unfit || busy}
              >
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
