// Feedback (C15, D141): one toast at a time, notices in place, empty states and error blocks.

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";
import { duration } from "../lib/dom";
import { useLeaving } from "../lib/leaving";

export type Toast = {
  text: string;
  icon?: "check" | "warning" | "error";
  /**
   * At most one action. An undo also answers to Ctrl Z, after the toast has gone too (D259, `useToasts`): its
   * `run` may return the promise of what it brings back.
   */
  action?: { label: string; run: () => unknown; undo?: boolean };
};

/**
 * The toast: paper, at the foot of the page, up to 360 wide; it leaves after `duration-toast`,
 * held while hovered or focused, and a new one replaces it. `role="status"`.
 */
export function ToastView({ toast, onDone }: { toast: Toast; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  useLeaving(root, "fast-exit");
  const held = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const start = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => !held.current && onDone(), duration("toast"));
    };
    start();
    return () => window.clearTimeout(timer.current);
  }, [toast, onDone]);
  const hold = (on: boolean) => {
    held.current = on;
    window.clearTimeout(timer.current);
    if (!on) timer.current = window.setTimeout(onDone, duration("toast"));
  };
  return (
    <div
      ref={root}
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
            void toast.action?.run();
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
 * A list on its way (Progress, D258): still rows. `useSlow` says when the wait is worth showing.
 */
export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton-row">
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}

/** What couldn't be read (ErrorBlock, D258): never an empty state, it isn't empty. */
export function Unread({
  title,
  compact,
  onRetry,
}: {
  title: string;
  compact?: boolean;
  onRetry: () => void;
}) {
  return (
    <div role="alert">
      <Empty
        icon="error"
        error
        compact={compact}
        title={title}
        actions={
          <button
            type="button"
            className={`button secondary${compact ? " small" : ""}`}
            onClick={onRetry}
          >
            <Icon name="refresh" />
            Retry
          </button>
        }
      >
        Nothing in it is lost.
      </Empty>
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
