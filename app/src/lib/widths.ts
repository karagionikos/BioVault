// The two pane widths (D121, D238): a choice in Settings, or a drag of the pane's edge. Each is a
// share of the canvas, kept on this device and never synced; layout.css holds it between the
// pane's limits, and leaves the map its 240.

export type Pane = "panel" | "list";
export type Width = "narrow" | "default" | "wide";

const key = (pane: Pane) => `${pane}-share`;
// Past any limit, so the width is the narrowest or the widest the window has room for.
const shares: Record<Width, string | null> = { narrow: "0", default: null, wide: "1" };

/** Sets a pane's share, or with `null` gives it back its default. */
export function setShare(pane: Pane, share: string | null) {
  const { style } = document.documentElement;
  if (share === null) {
    localStorage.removeItem(key(pane));
    style.removeProperty(`--${key(pane)}`);
  } else {
    localStorage.setItem(key(pane), share);
    style.setProperty(`--${key(pane)}`, share);
  }
  // Only a width you set goes past the list's own 400, to 480.
  if (pane === "list" && share !== null)
    style.setProperty("--list-limit", "var(--size-list-pane-max)");
  else if (pane === "list") style.removeProperty("--list-limit");
}

/** The widths as you left them, at launch. */
export function restoreWidths() {
  for (const pane of ["panel", "list"] as const) setShare(pane, localStorage.getItem(key(pane)));
}

/** The choice that's on; `null` after a drag. */
export function widthOf(pane: Pane): Width | null {
  const share = localStorage.getItem(key(pane));
  return (Object.keys(shares) as Width[]).find((w) => shares[w] === share) ?? null;
}

export const chooseWidth = (pane: Pane, width: Width) => setShare(pane, shares[width]);
