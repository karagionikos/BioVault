// Text inputs and form rows (C2, D130) and the switch (C3). A form row has its label above,
// "required" in words, help below; an error replaces the help and says how to fix it.

import { useId, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

export function FormRow({
  label,
  required,
  help,
  error,
  caution,
  id: fieldId,
  children,
}: {
  label: string;
  /** The field's id, when something else finds it by id (focus on the first error). */
  id?: string;
  required?: boolean;
  help?: ReactNode;
  error?: string | null;
  /** A line under the field that warns without blocking (D151: no OpenAlex key). */
  caution?: string | null;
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
      <label htmlFor={id} className="form-label">
        {label}
        {required && <span className="form-required">required</span>}
      </label>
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
      {caution && !error && (
        <p className="form-note caution">
          <Icon name="warning" />
          {caution}
        </p>
      )}
    </div>
  );
}

/**
 * A key (C2, D151, SecretField): 12 dots and its last 4 characters until you choose Show; while
 * you edit it, dots only. The eye sits inside the field (D178), and pressing it keeps the caret
 * where it is. Paste with Ctrl V. WebView2's own reveal button is hidden (app.css), so there's
 * one eye, and it works.
 */
export function SecretInput({
  value,
  onChange,
  field,
}: {
  value: string;
  onChange: (value: string) => void;
  field: { id: string; "aria-describedby": string; "aria-invalid": boolean };
}) {
  const [shown, setShown] = useState(false);
  const [editing, setEditing] = useState(false);
  const masked = !shown && !editing && value.length > 4;
  return (
    <span className="secret">
      <input
        {...field}
        className="text-field identifier-field"
        type={shown || masked ? "text" : "password"}
        autoComplete="off"
        spellCheck={false}
        placeholder="Paste your key"
        value={masked ? "•".repeat(12) + value.slice(-4) : value}
        readOnly={masked}
        onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)}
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
