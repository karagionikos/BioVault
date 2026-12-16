// Feedback (C15, D141): one toast at a time, notices in place, empty states and error blocks.

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";
import { duration, isTyping } from "../lib/dom";

export type Toast = {
  text: string;
  icon?: "check" | "warning" | "error";
  /** At most one action; an undo also answers to Ctrl Z while the toast is up. */
  action?: { label: string; run: () => void; undo?: boolean };
};

/**
 * The toast: paper, at the foot of the page, up to 360 wide; it leaves after `duration-toast`,
 * held while hovered or focused, and a new one replaces it. `role="status"`.
 */
export function ToastView({ toast, onDone }: { toast: Toast; onDone: () => void }) {
  const held = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const start = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => !held.current && onDone(), duration("toast"));
    };
    start();
    const undo = (e: KeyboardEvent) => {
      if (toast.action?.undo && e.ctrlKey && e.key.toLowerCase() === "z" && !isTyping(e.target)) {
        e.preventDefault();
        onDone();
        toast.action.run();
      }
    };
    window.addEventListener("keydown", undo);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("keydown", undo);
    };
  }, [toast, onDone]);
  const hold = (on: boolean) => {
    held.current = on;
    window.clearTimeout(timer.current);
    if (!on) timer.current = window.setTimeout(onDone, duration("toast"));
  };
  return (
    <div
      className="toast"
      role="status"
      data-region="toast"
      onMouseEnter={() => hold(true)}
      onMouseLeave={() => hold(false)}
      onFocus={() => hold(true)}
      onBlur={() => hold(false)}
    >
      {toast.icon && (
        <span className={`toast-icon ${toast.icon}`}>
          <Icon name={toast.icon} />
        </span>
      )}
      <span>{toast.text}</span>
      {toast.action && (
        <button
          type="button"
          className="button quiet small toast-action"
          onClick={() => {
            onDone();
            toast.action?.run();
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  );
}

const noticeIcons = {
  info: "info",
  /** Correction issued: the EvidenceBadge's notice outline, words and icon in `notice`. */
  correction: "info",
  success: "check",
  warning: "warning",
  danger: "error",
} as const;

/**
 * A notice in place (D141): loud by form, an outline for info and success, a tint for warning and
 * danger. It says what failed, what still works and what to do, and stays while it's true.
 */
export function Notice({
  tone,
  children,
  actions,
}: {
  tone: keyof typeof noticeIcons;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className={`notice ${tone}`}>
      <span className="notice-icon">
        <Icon name={noticeIcons[tone]} />
      </span>
      <div className="notice-text">{children}</div>
      {actions && <div className="notice-actions">{actions}</div>}
    </div>
  );
}

/**
 * An empty state or error block (D141): centred with the 48 icon on a page, compact with a 20
 * icon in a pane or a section. Error blocks put Retry first.
 */
export function Empty({
  icon,
  title,
  children,
  actions,
  compact,
  error,
}: {
  icon: string;
  title?: string;
  children?: ReactNode;
  actions?: ReactNode;
  compact?: boolean;
  error?: boolean;
}) {
  return (
    <div className={`empty${compact ? " compact" : ""}${error ? " error" : ""}`}>
      <Icon name={icon} size={compact ? "m" : "empty"} />
      <div className="empty-text">
        {title && <p className="empty-title">{title}</p>}
        {children && <p>{children}</p>}
        {actions && <div className="empty-actions">{actions}</div>}
      </div>
    </div>
  );
}
