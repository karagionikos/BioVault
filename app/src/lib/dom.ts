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
