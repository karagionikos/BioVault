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
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { byKeyboard, duration, focusables, gap, trapTab } from "../lib/dom";
import { useLeaving } from "../lib/leaving";
import { Icon } from "./Icon";

type Side = "below" | "beside";
type Align = "start" | "end" | "center";

/**
 * Where a tooltip, menu or popover goes (D178): drawn above everything, in the window's top layer,
 * so nothing that clips its own content (the sidebar, a list, a pane) can cut it off. Below its
 * control (or beside it, for a submenu), aligned to it, flipped above (or to the other side) when
 * there's no room, and shifted to stay `space-2` inside `room`: the window, or what you see of the map.
 */
function place(
  anchor: DOMRect,
  size: { width: number; height: number },
  side: Side,
  align: Align,
  apart: string,
  room: DOMRect,
) {
  const margin = gap("space-2");
  const space = side === "beside" ? 0 : gap(apart);
  let top: number;
  let left: number;
  if (side === "beside") {
    left = anchor.right + gap("space-1");
    if (left + size.width > room.right - margin) left = anchor.left - gap("space-1") - size.width;
    top = anchor.top - gap("space-1");
  } else {
    top = anchor.bottom + space;
    if (
      top + size.height > room.bottom - margin &&
      anchor.top - space - size.height >= room.top + margin
    )
      top = anchor.top - space - size.height;
    left =
      align === "start"
        ? anchor.left
        : align === "end"
          ? anchor.right - size.width
          : anchor.left + anchor.width / 2 - size.width / 2;
  }
  left = Math.max(room.left + margin, Math.min(left, room.right - margin - size.width));
  top = Math.max(room.top + margin, Math.min(top, room.bottom - margin - size.height));
  return { top, left, above: side === "below" && top < anchor.top };
}

/** Where a popover at a point of the map may be: what no pane covers, unless it's too narrow for it. */
function roomOnMap(anchor: Element, width: number): DOMRect | null {
  const seen = anchor.matches(".map-point") && anchor.parentElement?.querySelector(".map-over");
  const room = seen && seen.getBoundingClientRect();
  return room && room.width >= width + 2 * gap("space-2") ? room : null;
}

/**
 * Keeps `floating` placed against `anchor` while it's open, as the window scrolls or resizes, and
 * as its own content changes size (a popover's message).
 */
function useAnchored(
  anchor: RefObject<Element | null>,
  floating: RefObject<HTMLElement | null>,
  side: Side,
  align: Align,
  apart = "space-1",
  popover = false,
) {
  useLayoutEffect(() => {
    const update = () => {
      const a = anchor.current;
      const f = floating.current;
      if (!a || !f) return;
      // Its layout size: while it opens it's drawn scaled down (open-from-trigger).
      const size = { width: f.offsetWidth, height: f.offsetHeight };
      const onMap = popover ? roomOnMap(a, size.width) : null;
      const room = onMap ?? new DOMRect(0, 0, window.innerWidth, window.innerHeight);
      const { top, left, above } = place(a.getBoundingClientRect(), size, side, align, apart, room);
      f.style.setProperty("top", `${Math.round(top)}px`);
      f.style.setProperty("left", `${Math.round(left)}px`);
      // It opens from its opener's side, and goes back to it.
      f.toggleAttribute("data-above", above);
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    if (floating.current) watch?.observe(floating.current);
    // A dialog that grows moves its controls: the viewer's, once its image is there.
    const dialog = anchor.current?.closest("[role=dialog]");
    if (dialog) watch?.observe(dialog);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      watch?.disconnect();
    };
  }, [anchor, floating, side, align, apart, popover]);
}

/** The top layer: overlays render at the end of the page, not inside their control. */
function Layer({ children }: { children: ReactNode }) {
  return createPortal(children, document.body);
}

// Once a tooltip has shown, the next opens at once, with no fade (D162).
let warmUntil = 0;
const warm = () => Date.now() < warmUntil;
/** One at a time: the next takes the place of the one still leaving. */
let closeLast: (() => void) | null = null;
function takePlace(close: () => void) {
  if (closeLast !== close) closeLast?.();
  closeLast = close;
}

/**
 * A tooltip (D142, D161, D178): paper, one line of caption words, after the hover delay or at once
 * on keyboard focus. Since D178 only controls that show no name of their own have one (icon-only
 * buttons, the sidebar's rail). It stays while the pointer is on its control or on itself, and
 * goes on Esc, on a click, or when the pointer leaves both; never while `off` (its menu is open),
 * always while `show` (a drag, which sends no hover). `keys` adds keycaps. An icon button's tooltip repeats its name, so it's hidden from screen
 * readers; `describes` makes it the control's description.
 */
export function Tip({
  text,
  keys,
  describes,
  off,
  show: forced,
  children,
}: {
  text: string;
  keys?: string[];
  describes?: boolean;
  off?: boolean;
  show?: boolean;
  children: ReactElement<{ "aria-describedby"?: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [next, setNext] = useState(false);
  const [close] = useState(() => () => setOpen(false));
  const timer = useRef<number | undefined>(undefined);
  const anchor = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const id = useId();
  const show = (now: boolean) => {
    window.clearTimeout(timer.current);
    setNext(warm());
    const appear = () => {
      takePlace(close);
      setOpen(true);
    };
    if (now || warm()) appear();
    else timer.current = window.setTimeout(appear, duration("hover-delay"));
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    if (open) warmUntil = Date.now() + 600;
    setOpen(false);
  };
  // Leaving the control for the tooltip itself keeps it (D161).
  const leave = () => {
    window.clearTimeout(timer.current);
    if (open) warmUntil = Date.now() + 600;
    timer.current = window.setTimeout(hide, duration("fast"));
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const shown = (open || forced) && !off;
  return (
    <span
      ref={anchor}
      className="tip-anchor"
      onMouseEnter={() => show(false)}
      onMouseLeave={leave}
      onFocus={() => byKeyboard() && show(true)}
      onBlur={hide}
      onMouseDown={hide}
      onKeyDown={(e) => {
        if (e.key === "Escape" && shown) {
          e.preventDefault();
          hide();
        }
      }}
    >
      {describes ? cloneElement(children, { "aria-describedby": id }) : children}
      {describes && !shown && (
        <span className="sr-only" id={id}>
          {text}
        </span>
      )}
      {shown && (
        <Layer>
          <TipBody
            tip={tip}
            anchor={anchor}
            id={id}
            text={text}
            keys={keys}
            next={next}
            hidden={!describes}
            onEnter={() => window.clearTimeout(timer.current)}
            onLeave={leave}
          />
        </Layer>
      )}
    </span>
  );
}

function TipBody({
  tip,
  anchor,
  id,
  text,
  keys,
  next,
  hidden,
  onEnter,
  onLeave,
}: {
  tip: RefObject<HTMLSpanElement | null>;
  anchor: RefObject<HTMLElement | null>;
  id: string;
  /** One line of words, or a cut row's lines. */
  text: string | string[];
  keys?: string[];
  /** Right after another: no fade. */
  next: boolean;
  hidden: boolean;
  onEnter: () => void;
  onLeave: () => void;
}) {
  useAnchored(anchor, tip, "below", "center");
  return (
    <span
      ref={tip}
      className={`tooltip${next ? " next" : ""}`}
      role="tooltip"
      id={id}
      aria-hidden={hidden ? true : undefined}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      {typeof text === "string" ? (
        text
      ) : (
        <span>
          {text.map((line) => (
            <span key={line} className="tip-line">
              {line}
            </span>
          ))}
        </span>
      )}
      {keys?.map((k) => (
        <kbd key={k} className="keycap">
          {k}
        </kbd>
      ))}
    </span>
  );
}

/**
 * A cut line's tooltip (PaperRow, D269): the row's `lines` whole, when one of them is cut. One for the
 * whole list, so a thousand rows don't each have their own: over a line after the hover delay, and at
 * once with the keyboard's focus on the row.
 */
export function CutTip({
  within,
  rows,
  lines,
}: {
  within: RefObject<HTMLElement | null>;
  rows: string;
  lines: string;
}) {
  const [text, setText] = useState<string[] | null>(null);
  const [next, setNext] = useState(false);
  const at = useRef<HTMLElement | null>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const id = useId();
  const timer = useRef<number | undefined>(undefined);
  const leaveSoon = useRef(() => {});
  useEffect(() => {
    const root = within.current;
    if (!root) return;
    const hide = () => {
      window.clearTimeout(timer.current);
      if (at.current) warmUntil = Date.now() + 600;
      at.current = null;
      setText(null);
    };
    const show = (line: HTMLElement, now: boolean) => {
      window.clearTimeout(timer.current);
      const cut = [...(line.closest(rows)?.querySelectorAll<HTMLElement>(lines) ?? [])];
      if (!cut.some(isCut)) return hide();
      const after = warm();
      const open = () => {
        takePlace(hide);
        at.current = line;
        setNext(after);
        setText(cut.map((l) => l.dataset.whole ?? l.textContent ?? ""));
      };
      if (now || after) open();
      else timer.current = window.setTimeout(open, duration("hover-delay"));
    };
    leaveSoon.current = () => {
      window.clearTimeout(timer.current);
      if (at.current) warmUntil = Date.now() + 600;
      timer.current = window.setTimeout(hide, duration("fast"));
    };
    const over = (e: PointerEvent) => {
      const line = (e.target as Element).closest<HTMLElement>(lines);
      if (line && line === at.current) window.clearTimeout(timer.current);
      else if (line) show(line, false);
      else leaveSoon.current();
    };
    const focus = (e: FocusEvent) => {
      const row = e.target as HTMLElement;
      const line = byKeyboard() && row.matches(rows) && row.querySelector<HTMLElement>(lines);
      if (line) show(line, true);
      else hide();
    };
    // Esc closes it before anything else.
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || !at.current) return;
      e.preventDefault();
      hide();
    };
    const leave = () => leaveSoon.current();
    root.addEventListener("pointerover", over);
    root.addEventListener("pointerleave", leave);
    root.addEventListener("focusin", focus);
    root.addEventListener("focusout", hide);
    root.addEventListener("pointerdown", hide);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.clearTimeout(timer.current);
      root.removeEventListener("pointerover", over);
      root.removeEventListener("pointerleave", leave);
      root.removeEventListener("focusin", focus);
      root.removeEventListener("focusout", hide);
      root.removeEventListener("pointerdown", hide);
      window.removeEventListener("keydown", esc, true);
    };
  }, [within, rows, lines]);
  if (!text) return null;
  return (
    <Layer>
      <TipBody
        tip={tip}
        anchor={at}
        id={id}
        text={text}
        next={next}
        // Its words are the row's own, whole for a screen reader.
        hidden
        onEnter={() => window.clearTimeout(timer.current)}
        onLeave={() => leaveSoon.current()}
      />
    </Layer>
  );
}

/** Whether some of a line's text is off the screen: past its lines, or a part of it cut with "…". */
const isCut = (line: HTMLElement) =>
  line.scrollHeight > line.clientHeight + 1 ||
  [...line.querySelectorAll<HTMLElement>("*")].some((x) => x.scrollWidth > x.clientWidth + 1) ||
  (!!line.dataset.whole && plain(line.textContent) !== plain(line.dataset.whole));
const plain = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

export type MenuItem = {
  label: string;
  icon?: string;
  keys?: string;
  danger?: boolean;
  checked?: boolean;
  separatorBefore?: boolean;
  /** The heading of the items it starts ("Layers"). */
  group?: string;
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
  note,
  className = "button quiet",
  align = "end",
  buttonRef,
  trailing,
  large,
}: {
  label: string;
  icon?: string;
  text?: string;
  /** Its icon at 20. */
  large?: boolean;
  /** An icon after the words: a Select's chevron-down. */
  trailing?: string;
  items: MenuItem[];
  /** A line of caption words above the items (a label's source, D178). */
  note?: string;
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
      {icon && <Icon name={icon} size={large ? "m" : "s"} />}
      {text}
      {trailing && <Icon name={trailing} />}
    </button>
  );
  return (
    <span className="menu-anchor">
      {text ? (
        button_
      ) : (
        <Tip text={label} off={open}>
          {button_}
        </Tip>
      )}
      {open && (
        <Layer>
          <Menu
            items={items}
            note={note}
            align={align}
            anchor={button}
            onClose={(_, away) => {
              setOpen(false);
              // Before the item's action runs, so one that opens a field or a popover moves it on.
              if (!away) button.current?.focus();
            }}
          />
        </Layer>
      )}
    </span>
  );
}

/** A menu at a point (a right click, Shift F10): `anchor` is a mark there. */
export function ContextMenu({
  anchor,
  label,
  items,
  onClose,
}: {
  anchor: RefObject<HTMLElement | null>;
  label: string;
  items: MenuItem[];
  /** `away`: a click outside, which keeps the focus. */
  onClose: (away: boolean) => void;
}) {
  return (
    <Layer>
      <Menu
        label={label}
        items={items}
        align="start"
        anchor={anchor}
        onClose={(_, away) => onClose(!!away)}
      />
    </Layer>
  );
}

function Menu({
  label,
  items,
  note,
  align,
  anchor,
  onClose,
  submenu,
}: {
  label?: string;
  items: MenuItem[];
  note?: string;
  align: "start" | "end";
  /** The button it opened from, or for a submenu the item. */
  anchor: RefObject<HTMLElement | null>;
  /** `chosen`: an item ran, so a submenu's parent closes too. `away`: a click outside. */
  onClose: (chosen: boolean, away?: boolean) => void;
  submenu?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [sub, setSub] = useState<number | null>(null);
  const subAnchor = useRef<HTMLElement | null>(null);
  useAnchored(anchor, root, submenu ? "beside" : "below", align);
  useLeaving(root, "fast-exit");
  // Focus goes to the first item, so the arrows work at once; the ring shows only when the menu
  // was opened from the keyboard (D178). A row's menu may open before its paper has loaded: its
  // items take the focus when they come, else Esc would close the paper view instead.
  const any = items.length > 0;
  useLayoutEffect(() => {
    if (any) root.current?.querySelector<HTMLElement>("[role^=menuitem]")?.focus();
  }, [any]);
  useEffect(() => {
    const away = (e: MouseEvent) => {
      const target = e.target as Node;
      if (root.current?.contains(target) || anchor.current?.contains(target)) return;
      if ((target as Element).closest?.(".menu")) return;
      onClose(true, true);
    };
    if (submenu) return;
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [onClose, submenu, anchor]);
  const entries = () => {
    const found = root.current?.querySelectorAll<HTMLElement>(
      ":scope > .menu-entry > [role^=menuitem]",
    );
    const all = [...(found ?? [])];
    return { all, at: all.indexOf(document.activeElement as HTMLElement) };
  };
  /** To the next item that starts with this letter (Menu). */
  const find = (letter: string) => {
    const { all, at } = entries();
    const starts = (el: HTMLElement) =>
      el.querySelector(".menu-label")?.textContent?.toLowerCase().startsWith(letter.toLowerCase());
    [...all.slice(at + 1), ...all.slice(0, at + 1)].find(starts)?.focus();
  };
  const move = (by: number | "first" | "last") => {
    const { all, at } = entries();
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
      aria-label={label}
      className={`menu menu-${align}${submenu ? " submenu" : ""}`}
      // Drawn in the top layer, but its clicks stay its own (a row under it doesn't open).
      onClick={(e) => e.stopPropagation()}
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
        } else if (/^\p{L}$/u.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) find(e.key);
      }}
    >
      {note && <p className="menu-note">{note}</p>}
      {items.map((item, i) => (
        <div key={item.label} className="menu-entry">
          {item.separatorBefore && <div role="separator" className="menu-separator" />}
          {item.group && <p className="menu-group">{item.group}</p>}
          <button
            type="button"
            role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={item.checked}
            aria-haspopup={item.items ? "menu" : undefined}
            aria-expanded={item.items ? sub === i : undefined}
            className={`menu-item${item.danger ? " danger" : ""}`}
            tabIndex={-1}
            onClick={(e) => {
              if (item.items) subAnchor.current = e.currentTarget;
              choose(item, i);
            }}
            onKeyDown={(e) => {
              if (item.items && e.key === "ArrowRight") {
                e.preventDefault();
                subAnchor.current = e.currentTarget;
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
              anchor={subAnchor}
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
 * `anchor`. `flush`: its content draws its own padding and hairlines (LinkTarget, LinkTypePicker) and
 * says itself what has the focus first.
 */
type PopoverProps = {
  label: string;
  anchor: RefObject<HTMLElement | null>;
  /** `byKey`: Esc, not a click away. */
  onClose: (byKey?: boolean) => void;
  wide?: boolean;
  align?: Align;
  flush?: boolean;
  /** `space-2` from its anchor, as `flush` ones are. */
  apart?: boolean;
  children: ReactNode;
};
export function Popover({ children, ...body }: PopoverProps) {
  return (
    <Layer>
      <PopoverBody {...body}>{children}</PopoverBody>
    </Layer>
  );
}

function PopoverBody({
  label,
  anchor,
  onClose,
  wide,
  align = "start",
  flush,
  apart,
  children,
}: PopoverProps) {
  const root = useRef<HTMLDivElement>(null);
  useLeaving(root, "fast-exit");
  // The linking popovers sit a step further away (LinkTarget, LinkPopover).
  useAnchored(anchor, root, "below", align, flush || apart ? "space-2" : "space-1", true);
  useLayoutEffect(() => {
    if (!flush) focusables(root.current)[0]?.focus();
  }, [flush]);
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
      // Pressed beside its controls, it keeps the focus: Esc still closes it.
      tabIndex={-1}
      className={`popover${wide ? " wide" : ""}${flush ? " flush" : ""} popover-${align}`}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        trapTab(e, root.current);
        if (e.key === "Escape" && !e.defaultPrevented) {
          e.preventDefault();
          e.stopPropagation();
          onClose(true);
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
  size,
  onCancel,
  footer,
  children,
  initial,
}: {
  title: string;
  wide?: boolean;
  /** Settings (D234): one size of its own, and its content draws its own body. */
  size?: "settings";
  onCancel: () => void;
  footer: ReactNode;
  children: ReactNode;
  initial?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useLeaving(scrim, "base-exit");
  // Focus starts once, when it opens (D178: typing never moves it). `initial` is a selector, or
  // "title" for the dialog's title, so nothing is focused for typing until you click or Tab.
  const start = useRef(initial);
  useLayoutEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const first =
      start.current === "title"
        ? root.current?.querySelector<HTMLElement>(".dialog-title")
        : start.current
          ? root.current?.querySelector<HTMLElement>(start.current)
          : focusables(root.current?.querySelector(".dialog-body") ?? null)[0];
    (first ?? focusables(root.current)[0])?.focus();
    return () => opener?.focus?.();
  }, []);
  return (
    // A press beside the controls leaves the focus in the dialog, so Esc still closes it (D219).
    <div
      ref={scrim}
      className="scrim"
      onMouseDown={(e) => e.target === e.currentTarget && e.preventDefault()}
    >
      <div
        ref={root}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`dialog${wide ? " wide" : ""}${size ? ` ${size}` : ""}`}
        onKeyDown={(e) => {
          trapTab(e, root.current);
          if (e.key === "Escape" && !e.defaultPrevented) {
            e.preventDefault();
            onCancel();
          }
        }}
      >
        <h2 id={titleId} className="dialog-title" tabIndex={-1}>
          {title}
        </h2>
        {size ? children : <div className="dialog-body">{children}</div>}
        <div className="dialog-footer">{footer}</div>
      </div>
    </div>
  );
}
