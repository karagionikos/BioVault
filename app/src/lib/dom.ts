// Small helpers on the page itself: focus, the theme's timings, typing.

/** Everything Tab can reach inside `root`. */
export function focusables(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  const all = root.querySelectorAll<HTMLElement>(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
  );
  return [...all].filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true",
  );
}

/** A CSS duration from the theme file, in ms. */
export function duration(name: string): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--duration-${name}`);
  return parseFloat(value) || 0;
}

/** Whether a key event comes from a text field, where Ctrl Z and `/` belong to the field. */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
}

/**
 * Keyboard or pointer, for the focus ring (usability, D178): the ring shows only once the
 * keyboard is moving focus. A key pressed outside a text field (Tab, the arrows, Enter on a
 * button, a shortcut) sets "keyboard"; in a text field only Tab and F6 do, so typing never
 * brings the ring back. A pointer press sets "pointer". Read by app.css as
 * `:root[data-input="keyboard"]`.
 */
export function watchInput(root: HTMLElement = document.documentElement) {
  const set = (input: "keyboard" | "pointer") => {
    if (root.dataset.input !== input) root.dataset.input = input;
  };
  const key = (e: KeyboardEvent) => {
    if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
    if (!isTyping(e.target) || e.key === "Tab" || e.key === "F6") set("keyboard");
  };
  const pointer = () => set("pointer");
  window.addEventListener("keydown", key, true);
  window.addEventListener("pointerdown", pointer, true);
  return () => {
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("pointerdown", pointer, true);
  };
}

/** Whether the keyboard is moving focus now (see `watchInput`). */
export const byKeyboard = () => document.documentElement.dataset.input === "keyboard";

const seen = (el: HTMLElement) => el.checkVisibility?.({ visibilityProperty: true }) ?? true;

/**
 * Where focus goes in an area of the window (F6, D140): the paper's title or the lead's claim, the
 * list's own row, or its first control. On a page the paper view is inside the main area, and is an
 * area of its own.
 */
export function landing(region: HTMLElement): HTMLElement | undefined {
  const first = (all: Iterable<HTMLElement>) =>
    [...all].find((el) => el.closest("[data-region]") === region);
  const find = (selector: string) => first(region.querySelectorAll<HTMLElement>(selector));
  return (
    find("h2:is(.paper-title, .claim)") ??
    find(':is([role=row], [role=treeitem])[tabindex="0"]') ??
    find("[aria-current=page]") ??
    first(focusables(region))
  );
}

type Had = { el: HTMLElement; around: HTMLElement[]; from: Had | null };

/**
 * Focus never falls off the page (D218). When the control that has it goes away (Save once it's
 * saved, Clear all, a link that moves to another group) and nothing else takes it, it goes to the
 * same row, else to the nearest thing still there, so the keys go on from the same place. From an
 * overlay or a toast, that's where it was before. A press on empty ground still lets it go.
 */
export function keepFocus(root: HTMLElement = document.body) {
  let had: Had | null = null;
  const inside = (e: FocusEvent) => {
    const el = e.target as HTMLElement;
    const around = [el];
    for (let up = el.parentElement; up && up !== root; up = up.parentElement) {
      around.push(up);
      if (up.dataset.region === "toast") break;
    }
    // Overlays are drawn beside the page, and a toast over it: another top element is one of them,
    // come to from where the focus was.
    let at = had;
    while (at && at.around.at(-1) !== around.at(-1)) at = at.from;
    had = { el, around, from: at ? at.from : had };
  };
  const press = () => {
    had = null;
  };
  // What leaves with a move is still on the screen for a moment, but gone (lib/leaving).
  const there = (el: HTMLElement) => el.isConnected && !el.closest("[data-leaving]");
  const lost = () =>
    (document.activeElement ?? document.body) === document.body && !!had && !there(had.el);
  const place = ({ around }: Had) => {
    const key = around.find((el) => el.dataset.key)?.dataset.key;
    for (const el of around) {
      if (!there(el) || !seen(el)) continue;
      const row = key && el.querySelector<HTMLElement>(`[role=row][data-key="${key}"]`);
      const to =
        row ||
        (el.hasAttribute("tabindex") && el) ||
        (el.dataset.region ? landing(el) : focusables(el).find(seen));
      if (to) return to;
    }
  };
  const land = () => {
    if (!lost()) return;
    let to: HTMLElement | undefined;
    for (let at = had; at && !to; at = at.from) to = place(at);
    to?.focus({ preventScroll: !byKeyboard() });
  };
  // A moment later, so what closes, or arrives next, can take it first.
  const watch = new MutationObserver(
    () => void (lost() && window.setTimeout(land, duration("fast"))),
  );
  watch.observe(root, { childList: true, subtree: true });
  document.addEventListener("focusin", inside);
  window.addEventListener("pointerdown", press, true);
  return () => {
    watch.disconnect();
    document.removeEventListener("focusin", inside);
    window.removeEventListener("pointerdown", press, true);
  };
}

/** A spacing token in px (`space-2` → 8), for placing overlays (D178). */
export function gap(name: string): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`);
  return parseFloat(value) || 0;
}

/**
 * A letter pressed as a shortcut: alone, not while typing, in an overlay, or in the category tree,
 * where letters find a name. On a keyboard set to another alphabet, the key in the letter's place
 * counts (π for P).
 */
export function shortcut(e: KeyboardEvent, letter: string): boolean {
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || isTyping(e.target)) return false;
  const latin = /^[a-z]$/i.test(e.key);
  if (latin ? e.key.toLowerCase() !== letter : e.code !== `Key${letter.toUpperCase()}`)
    return false;
  const at = e.target instanceof Element ? e.target : null;
  return (
    !at?.closest("[role=dialog], [role=menu], [role=tree]") &&
    !document.querySelector("[aria-modal=true]")
  );
}

/** Keeps Tab inside `root` (dialogs, popovers with controls). */
export function trapTab(
  e: Pick<KeyboardEvent, "key" | "shiftKey" | "preventDefault">,
  root: HTMLElement | null,
) {
  if (e.key !== "Tab") return;
  // Only what Tab stops at: a list of tabs or a set of choices has one.
  const items = focusables(root).filter((el) => el.tabIndex >= 0);
  if (!items.length) return;
  const [first, last] = [items[0], items[items.length - 1]];
  const at = document.activeElement;
  // A press can leave the focus before the first control: on the heading, or on `root` itself.
  const before = at && first.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_PRECEDING;
  if (e.shiftKey && (at === first || before)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && at === last) {
    e.preventDefault();
    first.focus();
  }
}
