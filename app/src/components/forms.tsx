// Text inputs and form rows (C2, D130) and the switch (C3). A form row has its label above,
// "required" in words, help below; an error replaces the help and says how to fix it.

import { useId, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

export function FormRow({
  label,
  required,
  help,
  error,
  saved,
  id: fieldId,
  children,
}: {
  label: string;
  /** The field's id, when something else finds it by id (focus on the first error). */
  id?: string;
  required?: boolean;
  help?: ReactNode;
  error?: string | null;
  /** "Saved", at the end of the label's line: this field has no Save button (D236). */
  saved?: boolean;
  children: (field: {
    id: string;
    "aria-describedby": string;
    "aria-invalid": boolean;
  }) => ReactNode;
}) {
  const auto = useId();
  const id = fieldId ?? auto;
  const note = `${id}-note`;
  return (
    <div className={`form-row${error ? " invalid" : ""}`}>
      <div className="form-head">
        <label htmlFor={id} className="form-label">
          {label}
          {required && <span className="form-required">required</span>}
        </label>
        {saved !== undefined && <SavedMark saved={saved} />}
      </div>
      {children({ id, "aria-describedby": note, "aria-invalid": !!error })}
      <p id={note} className={`form-note${error ? " error" : ""}`}>
        {error ? (
          <>
            <Icon name="error" />
            {error}
          </>
        ) : (
          // One child, so the flex gap doesn't open spaces around a link inside the help.
          <span>{help}</span>
        )}
      </p>
    </div>
  );
}

/** "Saved" with a check, announced once (D236). */
export function SavedMark({ saved }: { saved: boolean }) {
  return (
    <span className="form-saved" role="status">
      {saved && (
        <>
          <Icon name="check" />
          Saved
        </>
      )}
    </span>
  );
}

/**
 * A key (C2, D151, SecretField): 12 dots and its last 4 characters until you choose Show; while
 * you edit it, dots only. The eye sits inside the field (D178), and pressing it keeps the caret
 * where it is. Paste with Ctrl V. WebView2's own reveal button is hidden (app.css), so there's
 * one eye, and it works. Esc hides a shown key first. `onLeave`: the caret has left it (D236).
 */
export function SecretInput({
  value,
  onChange,
  onLeave,
  field,
}: {
  value: string;
  onChange: (value: string) => void;
  onLeave?: () => void;
  field: { id: string; "aria-describedby": string; "aria-invalid": boolean };
}) {
  const [shown, setShown] = useState(false);
  const [editing, setEditing] = useState(false);
  const masked = !shown && !editing && value.length > 4;
  return (
    <span
      className="secret"
      onKeyDown={(e) => {
        if (e.key === "Escape" && shown) {
          e.preventDefault();
          setShown(false);
        }
      }}
    >
      <input
        {...field}
        className="text-field"
        type={shown || masked ? "text" : "password"}
        autoComplete="off"
        spellCheck={false}
        placeholder="Paste your key"
        value={masked ? "•".repeat(12) + value.slice(-4) : value}
        readOnly={masked}
        onFocus={() => setEditing(true)}
        onBlur={() => {
          setEditing(false);
          onLeave?.();
        }}
        onChange={(e) => !masked && onChange(e.target.value)}
      />
      <button
        type="button"
        className="button quiet icon-only small secret-eye"
        aria-label={shown ? "Hide key" : "Show key"}
        aria-pressed={shown}
        // Keeps focus (and the caret) in the field while you look.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setShown(!shown)}
      >
        <Icon name={shown ? "hide" : "show"} />
      </button>
    </span>
  );
}

/**
 * Publication years, From – To (C3, YearRange): digits only, four of them, either side empty for
 * open-ended. `label` writes "Year" before them. The message for a wrong one is the caller's
 * (`yearError`), since each bar has its own place for it.
 */
export function YearRange({
  from,
  to,
  invalid,
  label,
  onChange,
}: {
  from: string;
  to: string;
  invalid: boolean;
  label?: boolean;
  onChange: (years: { from?: string; to?: string }) => void;
}) {
  const field = (side: "from" | "to", word: "From" | "To", value: string) => (
    <input
      className="text-field year"
      inputMode="numeric"
      placeholder={word}
      aria-label={`${word} year`}
      aria-invalid={invalid}
      value={value}
      onChange={(e) => onChange({ [side]: e.target.value.replace(/\D/g, "").slice(0, 4) })}
    />
  );
  return (
    <span role="group" aria-label="Year" className={`year-range${invalid ? " invalid" : ""}`}>
      {label && (
        <span className="year-label" aria-hidden="true">
          Year
        </span>
      )}
      {field("from", "From", from)}
      <span className="year-dash" aria-hidden="true">
        –
      </span>
      {field("to", "To", to)}
    </span>
  );
}

export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="switch"
      onClick={() => onChange(!checked)}
    >
      <span className="switch-track" aria-hidden="true">
        <span className="switch-thumb" />
      </span>
      {label}
    </button>
  );
}
