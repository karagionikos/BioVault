// The map's motion (D124): its curves as functions, since PixiJS has no CSS easing. Reduced motion
// follows Windows' Animation effects.

import { curve } from "./tokens";

/** A cubic-bezier's progress at `t`, both from 0 to 1. */
export function bezier([x1, y1, x2, y2]: readonly [number, number, number, number]) {
  const at = (a: number, b: number, t: number) =>
    3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3;
  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let low = 0;
    let high = 1;
    // 20 halvings: finer than a pixel at any size.
    for (let i = 0; i < 20; i++) {
      const mid = (low + high) / 2;
      if (at(x1, x2, mid) < t) low = mid;
      else high = mid;
    }
    return at(y1, y2, (low + high) / 2);
  };
}

export const enter = bezier(curve("map-easing-enter"));
export const settle = bezier(curve("map-easing-settle"));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const reducedMotion = () =>
  typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
