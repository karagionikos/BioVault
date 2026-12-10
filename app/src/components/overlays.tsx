// Overlays (C16, D142, D161, D162): tooltips, menus, popovers and dialogs. Each closes on Esc and
// marks the key handled (preventDefault), so Esc closes the topmost thing first: a tooltip, then a
// menu or popover, then a dialog, then the paper view (D140).

import {
  cloneElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import { duration, focusables } from "../lib/dom";
import { Icon } from "./Icon";

/** Keeps Tab inside `root` (dialogs, popovers with controls). */
function trapTab(e: KeyboardEvent, root: HTMLElement | null) {
  if (e.key !== "Tab") return;
  const items = focusables(root);
  if (!items.length) return;
  const [first, last] = [items[0], items[items.length - 1]];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

// Once a tooltip has shown, the next opens at once (D162).
let warmUntil = 0;

/**
 * A tooltip (D142, D161): paper, one line of caption words, after the hover delay or at once on
 * keyboard focus. It stays while the pointer is on its control or on itself, and goes on Esc, on
 * a click, or when the pointer leaves both. `keys` adds keycaps. An icon button's tooltip repeats
 * its name, so it's hidden from screen readers; `describes` makes it the control's description.
 */
export function Tip({
  text,
  keys,
  describes,
  children,
}: {
  text: string;
  keys?: string[];
  describes?: boolean;
  children: ReactElement<{ "aria-describedby"?: string }>;
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const id = useId();
  const show = (now: boolean) => {
    window.clearTimeout(timer.current);
    if (now || Date.now() < warmUntil) setOpen(true);
    else timer.current = window.setTimeout(() => setOpen(true), duration("hover-delay"));
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    if (open) warmUntil = Date.now() + 600;
    setOpen(false);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <span
      className="tip-anchor"
      onMouseEnter={() => show(false)}
      onMouseLeave={hide}
      onFocus={(e) => (e.target as HTMLElement).matches(":focus-visible") && show(true)}
      onBlur={hide}
      onMouseDown={hide}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          hide();
        }
      }}
    >
      {describes ? cloneElement(children, { "aria-describedby": id }) : children}
      {open && (
        <span className="tooltip" role="tooltip" id={id} aria-hidden={describes ? undefined : true}>
          {text}
          {keys?.map((k) => (
            <kbd key={k} className="keycap">
              {k}
            </kbd>
          ))}
        </span>
      )}
    </span>
  );
}

export type MenuItem = {
  label: string;
  icon?: string;
  keys?: string;
  danger?: boolean;
  checked?: boolean;
  separatorBefore?: boolean;
  /** A multi-select's item: choosing it keeps the menu open. */
  stay?: boolean;
  onSelect?: () => void;
  items?: MenuItem[];
};

/**
 * A menu button (C16): items 32 high with a 16 icon, a keycap, a submenu chevron or a check at
 * the end; Delete last, after a separator, in crimson. ↑ ↓ move, → opens a submenu, ← and Esc
 * close it, Enter and Space choose. Focus returns to the button when it closes.
 */
export function MenuButton({
  label,
  icon,
  text,
  items,
  className = "button quiet",
  align = "end",
  buttonRef,
}: {
  label: string;
  icon?: string;
  text?: string;
  items: MenuItem[];
  className?: string;
  align?: "start" | "end";
  /** For a popover a menu item opens, anchored to this button. */
  buttonRef?: RefObject<HTMLButtonElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const own = useRef<HTMLButtonElement>(null);
  const button = buttonRef ?? own;
  const button_ = (
    <button
      ref={button}
      type="button"
      className={className}
      aria-label={text ? undefined : label}
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setOpen(true);
        }
      }}
    >
      {icon && <Icon name={icon} />}
      {text}
    </button>
  );
  return (
    <span className="menu-anchor">
      {text ? button_ : <Tip text={label}>{button_}</Tip>}
      {open && (
        <Menu
          items={items}
          align={align}
          onClose={(chosen) => {
            setOpen(false);
            if (!chosen) button.current?.focus();
          }}
        />
      )}
    </span>
  );
}

function Menu({
  items,
  align,
  onClose,
  submenu,
}: {
  items: MenuItem[];
  align: "start" | "end";
  onClose: (chosen: boolean) => void;
  submenu?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [sub, setSub] = useState<number | null>(null);
  useLayoutEffect(() => root.current?.querySelector<HTMLElement>("[role^=menuitem]")?.focus(), []);
  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) onClose(true);
    };
    if (submenu) return;
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [onClose, submenu]);
  const move = (by: number | "first" | "last") => {
    const all = [
      ...(root.current?.querySelectorAll<HTMLElement>(":scope > [role^=menuitem]") ?? []),
    ];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next =
      by === "first" ? 0 : by === "last" ? all.length - 1 : (at + by + all.length) % all.length;
    all[next]?.focus();
  };
  const choose = (item: MenuItem, index: number) => {
    if (item.items) return setSub(index);
    if (!item.stay) onClose(true);
    item.onSelect?.();
  };
  return (
    <div
      ref={root}
      role="menu"
      className={`menu menu-${align}${submenu ? " submenu" : ""}`}
      onKeyDown={(e) => {
        const keys: Record<string, () => void> = {
          ArrowDown: () => move(1),
          ArrowUp: () => move(-1),
          Home: () => move("first"),
          End: () => move("last"),
          Escape: () => onClose(false),
          ArrowLeft: () => submenu && onClose(false),
          Tab: () => onClose(false),
        };
        const run = keys[e.key];
        if (run) {
          if (e.key !== "Tab") e.preventDefault();
          e.stopPropagation();
          run();
        }
      }}
    >
      {items.map((item, i) => (
        <div key={item.label} className="menu-entry">
          {item.separatorBefore && <div role="separator" className="menu-separator" />}
          <button
            type="button"
            role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={item.checked}
            aria-haspopup={item.items ? "menu" : undefined}
            aria-expanded={item.items ? sub === i : undefined}
            className={`menu-item${item.danger ? " danger" : ""}`}
            tabIndex={-1}
            onClick={() => choose(item, i)}
            onKeyDown={(e) => {
              if (item.items && e.key === "ArrowRight") {
                e.preventDefault();
                setSub(i);
              }
            }}
          >
            <span className="menu-icon">{item.icon && <Icon name={item.icon} />}</span>
            <span className="menu-label">{item.label}</span>
            {item.keys && <kbd className="keycap">{item.keys}</kbd>}
            {item.checked && <Icon name="check" />}
            {item.items && <Icon name="chevron-right" />}
          </button>
          {item.items && sub === i && (
            <Menu
              items={item.items}
              align="start"
              submenu
              onClose={(chosen) => {
                setSub(null);
                if (chosen) onClose(true);
                else
                  root.current
                    ?.querySelectorAll<HTMLElement>(":scope > .menu-entry > [role^=menuitem]")
                    [i]?.focus();
              }}
            />
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * A popover with controls (C16): a non-modal dialog that keeps focus inside, 280 wide (or `wide`,
 * 360, for an identifier field, D147). Esc or a click away closes it, and focus returns to
 * `anchor`.
 */
export function Popover({
  label,
  anchor,
  onClose,
  wide,
  children,
}: {
  label: string;
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => focusables(root.current)[0]?.focus(), []);
  useEffect(() => {
    const away = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!root.current?.contains(target) && !anchor.current?.contains(target)) onClose();
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [anchor, onClose]);
  return (
    <div
      ref={root}
      role="dialog"
      aria-label={label}
      className={`popover${wide ? " wide" : ""}`}
      onKeyDown={(e) => {
        trapTab(e, root.current);
        if (e.key === "Escape" && !e.defaultPrevented) {
          e.preventDefault();
          onClose();
          anchor.current?.focus();
        }
      }}
    >
      {children}
    </div>
  );
}

/**
 * A dialog (C16, D142): no ×, so Cancel and Esc close it; the footer is Cancel first, then the
 * action. Focus starts on `initial` (the safest choice, or the first field), is trapped inside,
 * and returns to what had it when the dialog closes.
 */
export function Dialog({
  title,
  wide,
  onCancel,
  footer,
  children,
  initial,
}: {
  title: string;
  wide?: boolean;
  onCancel: () => void;
  footer: ReactNode;
  children: ReactNode;
  initial?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const first = initial
      ? root.current?.querySelector<HTMLElement>(initial)
      : focusables(root.current?.querySelector(".dialog-body") ?? null)[0];
    (first ?? focusables(root.current)[0])?.focus();
    return () => opener?.focus?.();
  }, [initial]);
  return (
    <div className="scrim">
      <div
        ref={root}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`dialog${wide ? " wide" : ""}`}
        onKeyDown={(e) => {
          trapTab(e, root.current);
          if (e.key === "Escape" && !e.defaultPrevented) {
            e.preventDefault();
            onCancel();
          }
        }}
      >
        <h2 id={titleId} className="dialog-title">
          {title}
        </h2>
        <div className="dialog-body">{children}</div>
        <div className="dialog-footer">{footer}</div>
      </div>
    </div>
  );
}
