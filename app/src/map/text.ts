// The labels' letters: the interface's own font, measured as the stage draws it.

import { styleOf, type LabelLine } from "./labels";

export const fontOf = (line: LabelLine) => {
  const { weight, size, family } = styleOf(line);
  return `${weight} ${size}px ${family}`;
};

let ruler: CanvasRenderingContext2D | null | undefined;
/** A label line's width. */
export function measure(line: LabelLine): number {
  ruler ??= document.createElement("canvas").getContext("2d");
  if (!ruler) return line.text.length * 6;
  ruler.font = fontOf(line);
  ruler.letterSpacing = `${styleOf(line).letterSpacing ?? 0}px`;
  return ruler.measureText(line.text).width;
}
