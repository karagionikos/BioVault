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

/** A spacing token in px (`space-2` → 8), for placing overlays (D178). */
export function gap(name: string): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`);
  return parseFloat(value) || 0;
}

/** Keeps Tab inside `root` (dialogs, popovers with controls). */
export function trapTab(
  e: Pick<KeyboardEvent, "key" | "shiftKey" | "preventDefault">,
  root: HTMLElement | null,
) {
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
