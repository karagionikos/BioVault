// The map's numbers and colors from the theme file (D172), by name. One theme until dark comes (D104).

import { map } from "../theme/theme.gen";

const theme = map.light;
type Theme = typeof theme;
type Named<T> = { [K in keyof Theme]: Theme[K] extends T ? K : never }[keyof Theme];

/** A size, a zoom, a count or a time: `num("map-paper-radius")`. */
export const num = (name: Named<number>): number => theme[name] as number;
export const color = (name: Named<string>): string => theme[name] as string;
export const curve = (name: Named<readonly number[]>) =>
  theme[name] as readonly [number, number, number, number];
export type TextStyle = {
  family: string;
  size: number;
  weight: number;
  lineHeight: number;
  letterSpacing?: number;
};
export const style = (name: "map-label-title" | "map-label-category"): TextStyle => theme[name];
