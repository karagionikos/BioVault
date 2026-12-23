// The pen that draws on the screen, with PixiJS on WebGL (D72). Every dot, line and marker is a
// particle cut from one sheet, drawn once with the theme's colors, alphas included, so nothing is
// tinted (D126). It draws only when it's told to: nothing here runs per frame by itself.

// The CSP allows no eval: this swaps PixiJS's generated functions for plain ones.
import "pixi.js/unsafe-eval";
import {
  CanvasSource,
  Container,
  Graphics,
  Particle,
  ParticleContainer,
  Rectangle,
  Sprite,
  Texture,
  WebGLRenderer,
} from "pixi.js";
import pinIcon from "../assets/icons/pin.svg?raw";
import type { Point } from "./geometry";
import { styleOf, type Label, type LabelLine } from "./labels";
import type { Pen, Shape, Stroke } from "./paint";
import { fontOf } from "./text";
import { color, num } from "./tokens";

/** Each size of a shape is a tenth bigger than the one before, so none is drawn far from its size. */
const STEP = 1.1;
const LABELS_KEPT = 400;

type Piece = { texture: Texture; ax: number; ay: number; sx: number; sy: number };
type Draw = (ctx: CanvasRenderingContext2D) => void;

/** Shapes cut from one canvas, packed in rows. */
class Sheet {
  private canvas = document.createElement("canvas");
  private ctx: CanvasRenderingContext2D;
  readonly source: CanvasSource;
  private x = 0;
  private y = 0;
  private row = 0;

  private density: number;

  constructor(density: number) {
    this.density = density;
    this.canvas.width = this.canvas.height = density > 1.5 ? 2048 : 1024;
    this.ctx = this.canvas.getContext("2d")!;
    this.source = new CanvasSource({ resource: this.canvas, scaleMode: "linear" });
  }

  /**
   * Draws around the piece's middle, in px of the interface; `width`, `height` in px too. `fine`: at
   * twice the screen's density, for what is drawn turned.
   */
  piece(width: number, height: number, draw: Draw, fine = false): Piece {
    const density = this.density * (fine ? 2 : 1);
    const [w, h] = [Math.ceil(width * density) + 2, Math.ceil(height * density) + 2];
    if (this.x + w > this.canvas.width) [this.x, this.y, this.row] = [0, this.y + this.row, 0];
    const { ctx } = this;
    ctx.save();
    // Centered in its frame, so a shape's middle is the particle's.
    ctx.translate(this.x + w / 2, this.y + h / 2);
    ctx.scale(density, density);
    draw(ctx);
    ctx.restore();
    const texture = new Texture({
      source: this.source,
      frame: new Rectangle(this.x, this.y, w, h),
    });
    this.x += w + 1;
    this.row = Math.max(this.row, h + 1);
    return { texture, ax: 0.5, ay: 0.5, sx: 1 / density, sy: 1 / density };
  }
}

const circle =
  (r: number, fill: string): Draw =>
  (ctx) => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
  };

export class Stage implements Pen {
  readonly canvas: HTMLCanvasElement;
  private root = new Container();
  private under: ParticleContainer;
  private marks = new Graphics();
  private labels = new Container();
  private top: ParticleContainer;
  private pools: { particles: Particle[]; used: number }[] = [
    { particles: [], used: 0 },
    { particles: [], used: 0 },
  ];
  private layer = 0;
  private shapes = new Map<Shape, { r: number; piece: Piece }[]>();
  private strokes = new Map<string, Piece>();
  private markers = new Map<string, Piece>();
  private pinPiece!: Piece;
  private cut = new Map<string, Sprite>();
  private shown = new Set<string>();

  private renderer: WebGLRenderer;
  private density: number;

  private constructor(renderer: WebGLRenderer, density: number) {
    this.renderer = renderer;
    this.density = density;
    this.canvas = renderer.canvas as HTMLCanvasElement;
    const sheet = new Sheet(density);
    this.drawSheet(sheet);
    const layer = () =>
      new ParticleContainer({
        texture: new Texture({ source: sheet.source }),
        dynamicProperties: {
          position: true,
          vertex: true,
          rotation: true,
          uvs: true,
          color: true,
        },
      });
    this.under = layer();
    this.top = layer();
    this.root.addChild(this.under, this.marks, this.labels, this.top);
  }

  /** Refused where there's no WebGL: the map says so in its place (D196). */
  static async open(width: number, height: number): Promise<Stage> {
    const density = window.devicePixelRatio || 1;
    const renderer = new WebGLRenderer();
    await renderer.init({
      width,
      height,
      resolution: density,
      autoDensity: true,
      antialias: true,
      backgroundAlpha: 0,
    });
    return new Stage(renderer, density);
  }

  resize(width: number, height: number) {
    this.renderer.resize(width, height);
  }

  /** Whether the window moved to a screen of another density: the stage is opened again. */
  get stale() {
    return this.density !== (window.devicePixelRatio || 1);
  }

  destroy() {
    this.root.destroy({ children: true });
    this.cut.forEach((sprite) => sprite.destroy({ texture: true, textureSource: true }));
    this.renderer.destroy({ removeView: true });
  }

  /** Moves the whole picture, and shows it. */
  show(dx: number, dy: number) {
    const whole = (n: number) => Math.round(n * this.density) / this.density;
    this.root.position.set(whole(dx), whole(dy));
    this.renderer.render(this.root);
  }

  // ---- The sheet ------------------------------------------------------------------------------

  private drawSheet(sheet: Sheet) {
    const papers = num("map-paper-max-radius") * num("map-node-max-zoom") * num("map-swell-scale");
    const sizes = (most: number) => {
      const all = [0.8];
      while (all.at(-1)! < most) all.push(all.at(-1)! * STEP);
      return all;
    };
    const add = (shape: Shape, most: number, draw: (r: number) => Draw) =>
      this.shapes.set(
        shape,
        sizes(most).map((r) => ({ r, piece: sheet.piece(2 * r, 2 * r, draw(r)) })),
      );
    add("paper", papers, (r) => circle(r, color("map-paper")));
    add("halo", papers + 2 * num("map-paper-selected-halo-spread"), (r) =>
      circle(r, color("map-paper-selected-halo")),
    );
    add("finding", num("map-finding-radius") * num("map-node-max-zoom") + 1, (r) =>
      circle(r, color("map-finding-fill")),
    );
    add("note", num("map-note-radius") * num("map-node-max-zoom") + 1, (r) =>
      circle(r, color("map-note-fill")),
    );
    const base = num("map-paper-radius");
    add("inbox", base * num("map-node-max-zoom") * num("map-swell-scale"), (r) => (ctx) => {
      // The outline lies inside the radius, and keeps its share of it.
      const width = Math.max((num("map-paper-muted-stroke-width") * r) / base, 0.6);
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(r - width / 2, 0.1), 0, 2 * Math.PI);
      ctx.fillStyle = color("map-paper-muted-fill");
      ctx.fill();
      ctx.lineWidth = width;
      ctx.strokeStyle = color("map-paper-muted-stroke");
      ctx.stroke();
    });
    const lead = num("map-lead-radius");
    add("lead", lead * num("map-node-max-zoom") * num("map-swell-scale"), (r) => (ctx) => {
      const width = Math.max(num("map-lead-stroke-width") * Math.min(1, r / lead), 0.6);
      const h = Math.max(r - width / 2, 0.5);
      ctx.beginPath();
      ctx.moveTo(0, -h);
      ctx.lineTo(h, 0);
      ctx.lineTo(0, h);
      ctx.lineTo(-h, 0);
      ctx.closePath();
      ctx.lineJoin = "round";
      ctx.fillStyle = color("map-lead-fill");
      ctx.fill();
      ctx.lineWidth = width;
      ctx.strokeStyle = color("map-lead-stroke");
      ctx.stroke();
    });

    const rest = {
      single: color("map-link-stroke"),
      double: color("map-link-stroke"),
      heavy: color("map-link-same-mechanism-stroke"),
      thin: color("map-link-related-stroke"),
      hair: color("map-link-related-stroke"),
      tether: color("map-tether-stroke"),
    };
    const widths = {
      single: num("map-link-width"),
      double: num("map-link-contradicts-width"),
      heavy: num("map-link-same-mechanism-width"),
      thin: num("map-link-related-width"),
      hair: num("map-link-thin-width"),
      tether: num("map-tether-width"),
    };
    for (const active of [false, true]) {
      const paintOf = (stroke: Stroke) => (active ? color("map-link-active-stroke") : rest[stroke]);
      for (const stroke of Object.keys(rest) as Stroke[]) {
        const width = widths[stroke];
        const apart = stroke === "double" ? num("map-link-contradicts-gap") : 0;
        const length = 8;
        const piece = sheet.piece(
          length,
          width + apart,
          (ctx) => {
            ctx.fillStyle = paintOf(stroke);
            for (const y of apart ? [-apart / 2, apart / 2] : [0])
              ctx.fillRect(-length, y - width / 2, 2 * length, width);
          },
          true,
        );
        // Its middle stretched along the line: the ends of the piece never show.
        const { frame, source } = piece.texture;
        const texture = new Texture({
          source,
          frame: new Rectangle(frame.x + frame.width / 2 - 1, frame.y, 2, frame.height),
        });
        this.strokes.set(`${stroke}${active}`, { ...piece, texture, ax: 0, sx: 0.5 });
      }
      const r = num("map-link-same-mechanism-width") / 2;
      this.markers.set(
        `cap${active}`,
        sheet.piece(2 * r, 2 * r, (ctx) => {
          // Half a circle: the line has the other half.
          ctx.beginPath();
          ctx.arc(0, 0, r, Math.PI / 2, -Math.PI / 2);
          ctx.fillStyle = paintOf("heavy");
          ctx.fill();
        }),
      );
      const [long, wide] = [num("map-link-arrow-length"), num("map-link-arrow-width")];
      this.markers.set(
        `arrow${active}`,
        sheet.piece(2 * long, wide, (ctx) => {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-long, -wide / 2);
          ctx.lineTo(-long, wide / 2);
          ctx.closePath();
          ctx.fillStyle = paintOf("single");
          ctx.fill();
        }),
      );
      const arm = num("map-link-chevron-arm") * Math.SQRT1_2;
      const line = num("map-link-chevron-width");
      this.markers.set(
        `chevron${active}`,
        sheet.piece(2 * arm + line, 2 * arm + line, (ctx) => {
          ctx.beginPath();
          ctx.moveTo(-arm / 2, -arm);
          ctx.lineTo(arm / 2, 0);
          ctx.lineTo(-arm / 2, arm);
          ctx.lineJoin = ctx.lineCap = "round";
          ctx.lineWidth = line;
          ctx.strokeStyle = paintOf("single");
          ctx.stroke();
        }),
      );
    }

    const pin = num("map-pin-size");
    const paths = [...pinIcon.matchAll(/ d="([^"]+)"/g)].map((m) => new Path2D(m[1]));
    const [, tx, ty, k] = /translate\((\S+) (\S+)\) scale\((\S+)\)/.exec(pinIcon) ?? [0, 0, 0, 1];
    this.pinPiece = sheet.piece(pin, pin, (ctx) => {
      ctx.translate(-pin / 2, -pin / 2);
      ctx.scale(pin / 24, pin / 24);
      ctx.translate(Number(tx), Number(ty));
      ctx.scale(Number(k), Number(k));
      // 1.5 px at any size, as every icon's line (D128).
      ctx.lineWidth = 1.5 / ((pin / 24) * Number(k));
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.strokeStyle = color("map-pin");
      paths.forEach((p) => ctx.stroke(p));
    });
  }

  // ---- The pen --------------------------------------------------------------------------------

  private put(piece: Piece, at: Point, angle: number, sx: number, sy: number, alpha: number) {
    const pool = this.pools[this.layer];
    const p = (pool.particles[pool.used++] ??= new Particle(piece.texture));
    p.texture = piece.texture;
    p.x = at.x;
    p.y = at.y;
    p.anchorX = piece.ax;
    p.anchorY = piece.ay;
    p.rotation = angle;
    p.scaleX = piece.sx * sx;
    p.scaleY = piece.sy * sy;
    p.alpha = alpha;
  }

  begin() {
    this.layer = 0;
    this.pools.forEach((pool) => (pool.used = 0));
    this.marks.clear();
    this.shown.clear();
  }

  line(stroke: Stroke, active: boolean, from: Point, to: Point, alpha: number) {
    const piece = this.strokes.get(`${stroke}${active}`)!;
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    this.put(piece, from, angle, Math.hypot(to.x - from.x, to.y - from.y), 1, alpha);
    if (stroke !== "heavy") return;
    const cap = this.markers.get(`cap${active}`)!;
    this.put(cap, from, angle, 1, 1, alpha);
    this.put(cap, to, angle + Math.PI, 1, 1, alpha);
  }

  marker(kind: "arrow" | "chevron", active: boolean, at: Point, angle: number, alpha: number) {
    this.put(this.markers.get(`${kind}${active}`)!, at, angle, 1, 1, alpha);
  }

  shape(kind: Shape, at: Point, radius: number, alpha: number) {
    const sizes = this.shapes.get(kind)!;
    // The first that isn't smaller: scaling down keeps the edge crisp.
    let i = Math.ceil(Math.log(radius / sizes[0].r) / Math.log(STEP));
    i = Math.max(0, Math.min(sizes.length - 1, i));
    const { r, piece } = sizes[i];
    this.put(piece, at, 0, radius / r, radius / r, alpha);
  }

  ring(kind: "retracted" | "focus", at: Point, radius: number, width: number, alpha: number) {
    const stroke = color(kind === "focus" ? "map-focus-ring" : "map-paper-retracted-ring");
    this.marks.circle(at.x, at.y, radius).stroke({ width, color: stroke, alpha });
  }

  pin(at: Point, alpha: number) {
    this.put(this.pinPiece, at, 0, 1, 1, alpha);
  }

  label(label: Label, at: Point, alpha: number) {
    const key = label.lines.map((l) => `${l.as}\t${l.text}`).join("\n");
    let sprite = this.cut.get(key);
    if (!sprite) sprite = this.labels.addChild(this.write(label));
    // The newest used last, so the oldest go first.
    this.cut.delete(key);
    this.cut.set(key, sprite);
    this.shown.add(key);
    sprite.visible = true;
    sprite.alpha = alpha;
    const whole = (n: number) => Math.round(n * this.density) / this.density;
    sprite.position.set(whole(at.x), whole(at.y));
  }

  over() {
    this.layer = 1;
  }

  end() {
    for (const [i, layer] of [this.under, this.top].entries()) {
      const { particles, used } = this.pools[i];
      if (layer.particleChildren.length !== used) layer.particleChildren = particles.slice(0, used);
      layer.update();
    }
    for (const [key, sprite] of this.cut) {
      if (this.shown.has(key)) continue;
      sprite.visible = false;
      if (this.cut.size <= LABELS_KEPT) continue;
      this.cut.delete(key);
      sprite.destroy({ texture: true, textureSource: true });
    }
  }

  /** A label's own texture: every line's halo first, then the letters over all of them. */
  private write(label: Label): Sprite {
    const { density } = this;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(label.width * density);
    canvas.height = Math.ceil(label.height * density);
    const ctx = canvas.getContext("2d")!;
    ctx.scale(density, density);
    ctx.lineJoin = "round";
    const halo = num("map-label-halo-width");
    ctx.lineWidth = 2 * halo;
    ctx.strokeStyle = color("map-label-halo");
    const each = (draw: (line: LabelLine, y: number) => void) => {
      let bottom = 0;
      for (const line of label.lines) {
        bottom += styleOf(line).lineHeight;
        ctx.font = fontOf(line);
        ctx.letterSpacing = `${styleOf(line).letterSpacing ?? 0}px`;
        // The boards' baseline, 4 over the line's foot.
        draw(line, bottom - 4);
      }
    };
    each((line, y) => ctx.strokeText(line.text, halo, y));
    each((line, y) => {
      ctx.fillStyle = color(line.as === "title" ? "map-label-text" : "map-label-category-text");
      ctx.fillText(line.text, halo, y);
    });
    return new Sprite(
      new Texture({ source: new CanvasSource({ resource: canvas, resolution: density }) }),
    );
  }
}
