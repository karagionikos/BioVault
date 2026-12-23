// The tests' pen: jsdom has no WebGL, so this one writes down the last picture instead of drawing it.
// `vi.mock("./map/stage", () => import("./map/stage.fake"))`.

import type { Point } from "./geometry";
import type { Label } from "./labels";
import type { Surface } from "./engine";
import type { Shape } from "./paint";

export type Drawn = {
  shapes: { kind: Shape; at: Point; r: number; alpha: number }[];
  lines: { stroke: string; active: boolean; from: Point; to: Point; alpha: number }[];
  markers: string[];
  rings: string[];
  pins: number;
  labels: string[];
};
const blank = (): Drawn => ({
  shapes: [],
  lines: [],
  markers: [],
  rings: [],
  pins: 0,
  labels: [],
});

export class Pencil implements Surface {
  picture = blank();
  pictures = 0;
  begin() {
    this.picture = blank();
    this.pictures++;
  }
  line(stroke: string, active: boolean, from: Point, to: Point, alpha: number) {
    this.picture.lines.push({ stroke, active, from, to, alpha });
  }
  marker(kind: string) {
    this.picture.markers.push(kind);
  }
  shape(kind: Shape, at: Point, r: number, alpha: number) {
    this.picture.shapes.push({ kind, at, r, alpha });
  }
  ring(kind: string) {
    this.picture.rings.push(kind);
  }
  pin() {
    this.picture.pins++;
  }
  label(label: Label) {
    this.picture.labels.push(label.lines.map((l) => l.text).join(" | "));
  }
  over() {}
  end() {}
  show() {}
  resize() {}
}

/** What the open stage has drawn. */
export let pencil = new Pencil();
/** Set to refuse, as a computer with no WebGL does. */
export const refuse = { on: false };

export class Stage extends Pencil {
  canvas = document.createElement("canvas");
  static open() {
    if (refuse.on) return Promise.reject(new Error("no WebGL"));
    const stage = new Stage();
    pencil = stage;
    return Promise.resolve(stage);
  }
  destroy() {
    if (pencil === this) pencil = new Pencil();
  }
}
