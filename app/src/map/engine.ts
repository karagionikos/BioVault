// The map as it stands: its graph, the camera, what is bright, and what is moving (D124, D134, D171).
// `MapView` tells it what you do; it draws when something changed, and never otherwise. No React and no
// PixiJS in here, so engine.test.ts can run it with a pen that only writes.

import type { CategoryNode } from "../bindings.gen";
import {
  centerOn,
  frame,
  fromLine,
  keepInside,
  middle,
  nearest,
  nextIn,
  toMap,
  toScreen,
  zoomAt,
  type Box,
  type Camera,
  type Direction,
  type Point,
} from "./geometry";
import { dotFor, nearby, noGraph, type Dot, type Graph, type Line, type Small } from "./graph";
import {
  chooseLabels,
  labelled,
  labelOf,
  wordsOf,
  type Candidate,
  type Label,
  type Measure,
} from "./labels";
import { enter, mix, reducedMotion, settle } from "./motion";
import { labelGap, MARGIN, paint, spotsOf, type Pen, type Spot } from "./paint";
import { num } from "./tokens";

export interface Surface extends Pen {
  show(dx: number, dy: number): void;
  resize(width: number, height: number): void;
}

/** What is under the pointer: a dot, a finding or note, a link, or the ground. */
export type Hit =
  { kind: "dot"; dot: Dot } | { kind: "small"; small: Small } | { kind: "line"; line: Line } | null;

type Run = { from: number; ms: number };
/** One dot's own motion. */
type Motion = {
  /** A new dot, or a node beside its paper (D115). */
  appear?: Run;
  /** Faint → full (D124). */
  fill?: Run & { reduced: boolean };
  /** A lead resolving, or opening again. */
  fade?: Run & { start: number };
  move?: Run & { start: Point; end: Point };
  /** A dot that gained or lost links takes its new size. */
  grow?: Run & { start: number; end: number };
  /** A finding or a note goes round to its new slot. */
  turn?: Run & { start: number; end: number };
};
const kinds = ["appear", "fill", "fade", "move", "grow", "turn"] as const;

/** The camera follows the keyboard's dot once it comes this near an edge (D171). */
const FOLLOW = 64;
const IDLE = 140;

export class Engine {
  graph: Graph = noGraph;
  private categories: CategoryNode[] = [];
  cam: Camera = { x: 0, y: 0, zoom: 1 };
  size = { width: 0, height: 0 };
  /** What you see of the map: what no pane covers. */
  seen: Box = { left: 0, top: 0, right: 0, bottom: 0 };

  selected: string | null = null;
  hovered: string | null = null;
  focused: string | null = null;
  target: string | null = null;
  line: string | null = null;
  dragged: string | null = null;
  drawing: { from: string; to: Point } | null = null;
  /** Behind Home's box: no labels, which would only smudge. */
  private plain = false;
  /** A filter's or a search's matches; `null` without one. */
  private lit: ReadonlySet<string> | null = null;

  private surface: Surface | null = null;
  private measure: Measure;
  private now: () => number;
  private spots = new Map<string, Spot>();
  /** Where the camera was for the picture on the surface. */
  private drawnAt: Camera | null = null;
  private stale = true;
  private frame: number | null = null;
  private camera: (Run & { start: Camera; end: Camera }) | null = null;
  private motions = new Map<string, Motion>();
  private alphas = new Map<string, number>();
  private dim: Run | null = null;
  private labels: Label[] = [];
  private born = new Map<string, number>();
  private relabel = 0;
  private drawn: (() => void) | null = null;

  constructor(measure: Measure, now: () => number = () => performance.now()) {
    this.measure = measure;
    this.now = now;
  }

  /** `drawn` runs after each picture, for what goes with it: the ground, Home's blurred copy. */
  attach(surface: Surface | null, drawn: (() => void) | null = null) {
    this.surface = surface;
    this.drawn = drawn;
    this.redraw();
  }

  see(seen: Box) {
    this.seen = seen;
  }

  resize(width: number, height: number) {
    this.size = { width, height };
    this.surface?.resize(width, height);
    this.redraw();
  }

  /** The map's left edge moved, and what's on it stays where it was on screen (D134). */
  shift(dx: number) {
    const move = (cam: Camera) => ({ ...cam, x: cam.x + dx });
    this.cam = move(this.cam);
    if (this.camera) {
      const { start, end } = this.camera;
      this.camera = { ...this.camera, start: move(start), end: move(end) };
    }
    this.wake();
    this.settleSoon();
  }

  /** The line you're drawing and the dot under it, or the dot you're dragging. */
  hold(what: Partial<Pick<Engine, "drawing" | "target" | "dragged">>) {
    Object.assign(this, what);
    this.redraw();
  }

  /** A dot under your pointer, or back where it was. */
  put(id: string, at: Point) {
    const dot = this.graph.dots.get(id);
    if (dot) Object.assign(dot, { x: at.x, y: at.y });
    delete this.motions.get(id)?.move;
    this.redraw();
  }

  /** Something changed: the next frame draws it. */
  redraw() {
    this.stale = true;
    this.wake();
  }

  private wake() {
    if (this.frame === null && this.surface) this.frame = requestAnimationFrame(() => this.tick());
  }

  stop() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    window.clearTimeout(this.relabel);
  }

  // ---- The camera -----------------------------------------------------------------------------

  /** To a camera, easing there; a cut with reduced motion, or when `cut`. */
  moveTo(end: Camera, cut = false) {
    if (cut || reducedMotion()) {
      this.camera = null;
      this.cam = end;
      this.redraw();
    } else {
      const ms = num("map-duration-camera");
      this.camera = { from: this.now(), ms, start: this.cam, end };
    }
    this.wake();
    this.settleSoon();
  }

  /** The camera it's on its way to, so a second move starts from where the first one ends. */
  get aim(): Camera {
    return this.camera?.end ?? this.cam;
  }

  pan(dx: number, dy: number) {
    this.camera = null;
    this.cam = { ...this.cam, x: this.cam.x + dx, y: this.cam.y + dy };
    this.wake();
    this.settleSoon();
  }

  zoom(factor: number, at: Point = middle(this.seen)) {
    this.camera = null;
    this.cam = zoomAt(this.cam, factor, at);
    this.redraw();
    this.settleSoon();
  }

  /** Frame all: every dot, or a filter's matches (MapControls). */
  frameAll(cut = false) {
    const dots = [...this.graph.dots.values()];
    const matches = this.lit ? dots.filter((d) => this.lit!.has(d.id)) : dots;
    this.moveTo(frame((matches.length ? matches : dots).map(this.resting), this.seen), cut);
  }

  center(id: string, cut = false) {
    const dot = dotFor(this.graph, id);
    if (dot) this.moveTo(centerOn(this.aim, this.resting(dot), this.seen), cut);
  }

  /** Just enough for a dot to be well inside what you see. */
  follow(id: string) {
    const dot = dotFor(this.graph, id);
    if (!dot) return;
    const to = keepInside(this.aim, toScreen(this.aim, this.resting(dot)), this.seen, FOLLOW);
    if (to !== this.aim) this.moveTo(to);
  }

  /** Once the camera and the dots rest, the labels are chosen again: not every frame (D194). */
  private settleSoon() {
    window.clearTimeout(this.relabel);
    this.relabel = window.setTimeout(() => {
      if (this.camera || [...this.motions.values()].some((m) => m.move)) return this.settleSoon();
      this.chooseLabels();
      this.redraw();
    }, IDLE);
  }

  // ---- What it shows --------------------------------------------------------------------------

  /**
   * The vault as it is now. What differs from before moves there: a new dot arrives, a processed one
   * fills, a lead fades, a node takes its new slot; with `glide`, dots go to their new places. With `play`
   * off (nobody sees the map) nothing moves, and it says what to play later.
   */
  setGraph(
    graph: Graph,
    categories: CategoryNode[],
    { play = true, glide = false } = {},
  ): { arrived: string[]; processed: string[] } {
    const before = this.graph;
    const first = !before.dots.size;
    const arrived: string[] = [];
    const processed: string[] = [];
    const moves = play && !reducedMotion();
    const run = (ms: number): Run => ({ from: this.now(), ms });
    const soon = num("map-duration-dim");
    for (const dot of graph.dots.values()) {
      const old = before.dots.get(dot.id);
      if (!old) {
        if (!first) arrived.push(dot.id);
        continue;
      }
      if (old.inbox && !dot.inbox && dot.kind === "paper") processed.push(dot.id);
      if (old.resolved !== dot.resolved && play)
        this.motion(dot.id).fade = { ...run(soon), start: this.resolvedAlpha(old) };
      if (moves && old.radius !== dot.radius) {
        this.motion(dot.id).grow = { ...run(soon), start: old.radius, end: dot.radius };
        dot.radius = old.radius;
      }
      // Under your hand: neither the vault's old place nor the layout's new one takes it away.
      if (dot.id === this.dragged) Object.assign(dot, { x: old.x, y: old.y });
      else if (moves && glide && (old.x !== dot.x || old.y !== dot.y)) {
        const start = { x: old.x, y: old.y };
        const end = { x: dot.x, y: dot.y };
        this.motion(dot.id).move = { ...run(num("map-duration-tidy")), start, end };
        Object.assign(dot, start);
      }
    }
    for (const small of graph.smalls.values()) {
      const old = before.smalls.get(small.id);
      if (!old) {
        if (play && !first && before.dots.has(small.paper)) this.appear(small.id);
      } else if (moves && old.parent === small.parent && old.angle !== small.angle) {
        // The short way round.
        const by = Math.atan2(Math.sin(small.angle - old.angle), Math.cos(small.angle - old.angle));
        this.motion(small.id).turn = { ...run(soon), start: old.angle, end: old.angle + by };
        small.angle = old.angle;
      }
    }
    this.graph = graph;
    this.categories = categories;
    for (const id of this.motions.keys())
      if (!graph.dots.has(id) && !graph.smalls.has(id)) this.motions.delete(id);
    if (play) {
      arrived.forEach((id) => this.appear(id));
      processed.forEach((id) => this.fill(id));
    }
    this.brighten();
    this.chooseLabels();
    this.redraw();
    if (glide) this.settleSoon();
    return { arrived, processed };
  }

  /** The dots that stay bright: an open dot and its neighbors, else a filter's matches. */
  private bright: ReadonlySet<string> | null = null;
  private brighten() {
    const open = this.selected ? dotFor(this.graph, this.selected) : undefined;
    this.bright = open ? nearby(this.graph, open.id) : this.lit;
  }

  /** What changed in who is selected or lit fades over `map-duration-dim`. */
  private relight(change: () => void) {
    for (const id of this.graph.dots.keys()) this.alphas.set(id, this.alpha(id));
    change();
    this.brighten();
    this.dim = { from: this.now(), ms: num("map-duration-dim") };
    this.chooseLabels();
    this.redraw();
  }

  behind(plain: boolean) {
    this.plain = plain;
    this.chooseLabels();
    this.redraw();
  }

  light(ids: ReadonlySet<string> | null) {
    if (ids !== this.lit) this.relight(() => (this.lit = ids));
  }

  select(id: string | null) {
    if (id !== this.selected) this.relight(() => (this.selected = id));
  }

  point(at: { hovered?: string | null; focused?: string | null; line?: string | null }) {
    const same = (Object.keys(at) as (keyof typeof at)[]).every((k) => this[k] === at[k]);
    if (same) return;
    Object.assign(this, at);
    this.chooseLabels();
    this.redraw();
  }

  isBright(id: string) {
    return this.bright?.has(id) ?? true;
  }

  // ---- Motion ---------------------------------------------------------------------------------

  private motion(id: string): Motion {
    let motion = this.motions.get(id);
    if (!motion) this.motions.set(id, (motion = {}));
    return motion;
  }

  /** A new dot, or a node beside its paper (D115). */
  appear(id: string) {
    const ms = num("map-duration-appear");
    this.motion(id).appear = { from: this.now(), ms };
    this.redraw();
  }

  /** Processed: the dot fills and swells, once (D124). */
  fill(id: string) {
    const reduced = reducedMotion();
    const ms = num(reduced ? "map-duration-fill-reduced" : "map-duration-settle");
    this.motion(id).fill = { from: this.now(), ms, reduced };
    this.redraw();
  }

  /** Where a dot is, or is going. */
  resting = (dot: Dot): Point => this.motions.get(dot.id)?.move?.end ?? dot;

  private at(run: Run) {
    return Math.min(1, Math.max(0, (this.now() - run.from) / run.ms));
  }

  private alpha = (id: string): number => {
    const dimmed = num("map-dimmed-alpha");
    const to = this.bright?.has(id) === false ? dimmed : 1;
    return this.dim ? mix(this.alphas.get(id) ?? to, to, enter(this.at(this.dim))) : to;
  };

  private scale = (id: string): number => {
    const motion = this.motions.get(id);
    if (motion?.appear) {
      const t = enter(this.at(motion.appear));
      return reducedMotion() ? 1 : mix(num("map-appear-scale"), 1, t);
    }
    if (motion?.fill && !motion.fill.reduced) {
      const t = this.at(motion.fill);
      const swell = num("map-swell-scale");
      // Up for the first 40%, and back.
      return t < 0.4 ? mix(1, swell, enter(t / 0.4)) : mix(swell, 1, settle((t - 0.4) / 0.6));
    }
    return 1;
  };

  /** Also with reduced motion: a fade stays, only the growing goes (D124). */
  private arrived = (id: string): number => {
    const appear = this.motions.get(id)?.appear;
    return appear ? enter(this.at(appear)) : 1;
  };

  private filled = (id: string): number | null => {
    const fill = this.motions.get(id)?.fill;
    if (!fill) return null;
    const ms = fill.reduced ? fill.ms : num("map-duration-fill");
    return enter(Math.min(1, (this.now() - fill.from) / ms));
  };

  private resolvedAlpha = (dot: Dot): number => {
    const to = dot.resolved ? num("map-lead-resolved-alpha") : 1;
    const fade = this.motions.get(dot.id)?.fade;
    return fade ? mix(fade.start, to, enter(this.at(fade))) : to;
  };

  /** Ends what is over, and says whether anything still moves. */
  private advance(): boolean {
    let moving = false;
    const over = (run: Run | null | undefined) => {
      const done = !run || this.at(run) >= 1;
      if (!done) moving = true;
      return done;
    };
    if (this.camera) {
      const { start, end } = this.camera;
      const t = enter(this.at(this.camera));
      // The point in the middle moves evenly, and the zoom with it.
      const zoom = start.zoom * (end.zoom / start.zoom) ** t;
      const k = end.zoom === start.zoom ? t : (zoom - start.zoom) / (end.zoom - start.zoom);
      this.cam = { zoom, x: mix(start.x, end.x, k), y: mix(start.y, end.y, k) };
      if (over(this.camera)) {
        this.cam = end;
        this.camera = null;
      }
    }
    for (const [id, motion] of this.motions) {
      const dot = this.graph.dots.get(id);
      if (motion.move && dot) {
        const { start, end } = motion.move;
        const t = settle(this.at(motion.move));
        dot.x = mix(start.x, end.x, t);
        dot.y = mix(start.y, end.y, t);
      }
      if (motion.grow && dot) {
        const { start, end } = motion.grow;
        dot.radius = mix(start, end, enter(this.at(motion.grow)));
      }
      const small = this.graph.smalls.get(id);
      if (motion.turn && small) {
        const { start, end } = motion.turn;
        small.angle = mix(start, end, enter(this.at(motion.turn)));
      }
      for (const key of kinds) if (motion[key] && over(motion[key])) delete motion[key];
      if (!Object.keys(motion).length) this.motions.delete(id);
      this.stale = true;
    }
    if (this.dim) {
      if (over(this.dim)) this.dim = null;
      this.stale = true;
    }
    for (const [id, at] of this.born) {
      if (this.now() - at > FADE) this.born.delete(id);
      else moving = true;
      this.stale = true;
    }
    return moving;
  }

  // ---- The picture ----------------------------------------------------------------------------

  private tick() {
    this.frame = null;
    const moving = this.advance();
    this.draw();
    if (moving) this.wake();
  }

  /** Draws now what the next frame would (Home's blurred picture is taken right after). */
  draw() {
    const { surface, cam, drawnAt } = this;
    if (!surface || !this.size.width) return;
    const dx = drawnAt ? cam.x - drawnAt.x : 0;
    const dy = drawnAt ? cam.y - drawnAt.y : 0;
    // A pan only moves the picture, until it runs out past an edge.
    const covered =
      drawnAt?.zoom === cam.zoom && Math.max(Math.abs(dx), Math.abs(dy)) < MARGIN - 40;
    if (!this.stale && covered) {
      surface.show(dx, dy);
      return this.drawn?.();
    }
    this.stale = false;
    this.drawnAt = cam;
    this.spots = spotsOf(this.graph, cam, this.scale);
    paint(surface, this.graph, this.spots, cam.zoom, this.size, {
      alpha: this.alpha,
      scale: this.scale,
      arrived: this.arrived,
      fill: this.filled,
      resolved: this.resolvedAlpha,
      selected: this.selected,
      hovered: this.hovered,
      focused: this.focused,
      target: this.target,
      line: this.line,
      dragged: this.dragged,
      drawing: this.drawing,
      labels: this.labels,
      labelAlpha: (id) => {
        const born = this.born.get(id);
        return born === undefined || reducedMotion() ? 1 : Math.min(1, (this.now() - born) / FADE);
      },
    });
    surface.show(0, 0);
    this.drawn?.();
  }

  /** Where a dot or a node is on screen now. */
  spot(id: string): Spot | null {
    const { cam, drawnAt } = this;
    if (this.stale || drawnAt?.zoom !== cam.zoom)
      return spotsOf(this.graph, cam, () => 1).get(id) ?? null;
    const at = this.spots.get(id);
    return at ? { r: at.r, x: at.x + cam.x - drawnAt.x, y: at.y + cam.y - drawnAt.y } : null;
  }

  private chooseLabels() {
    const { cam, graph } = this;
    if (this.plain) return void (this.labels = []);
    const spots = spotsOf(graph, cam, () => 1);
    const { bright } = this;
    const always = new Set([this.hovered, this.focused, this.selected]);
    const open = this.selected ? dotFor(graph, this.selected) : undefined;
    const inView = (p: Point) =>
      p.x > this.seen.left &&
      p.x < this.seen.right &&
      p.y > this.seen.top &&
      p.y < this.seen.bottom;
    const candidates: Candidate[] = [];
    const dots: (Spot & { id: string })[] = [];
    for (const dot of graph.dots.values()) {
      const spot = spots.get(dot.id)!;
      if (!inView(spot)) continue;
      if (bright?.has(dot.id) === false && !always.has(dot.id)) continue;
      dots.push({ id: dot.id, ...spot });
      const shown = always.has(dot.id) || dot === open;
      if (!shown && !labelled(dot, cam.zoom)) continue;
      const detail = cam.zoom >= num("map-zoom-label-detail") || dot === open;
      candidates.push({
        id: dot.id,
        ...spot,
        gap: labelGap(
          dot,
          spot.r,
          dot.id === this.focused,
          dot.id === this.hovered || dot.id === this.selected,
        ),
        lines: labelOf(dot, this.categories, detail),
        always: shown,
        order: (dot.inbox ? 1000 : 0) - (dot.kind === "lead" ? 5 : dot.radius),
      });
    }
    // An open paper's findings and notes say their first words (D194).
    for (const small of graph.around.get(open?.id ?? "") ?? []) {
      if (!small.text.trim()) continue;
      candidates.push({
        id: small.id,
        ...spots.get(small.id)!,
        gap: labelGap(undefined, 0, small.id === this.focused, false),
        lines: [{ text: wordsOf(small.text), as: "title" }],
        beside: open!.id,
        order: -100,
      });
    }
    const labels = chooseLabels(candidates, dots, this.seen, cam.zoom, this.measure);
    const had = new Set(this.labels.map((l) => l.id));
    for (const l of labels) if (!had.has(l.id)) this.born.set(l.id, this.now());
    this.labels = labels;
  }

  // ---- Finding things -------------------------------------------------------------------------

  /** What is at a point on screen: the nearest center wins, dots before lines (D169). */
  hit(p: Point, onlyEnds = false): Hit {
    const { graph } = this;
    const pad = num("map-hit-padding");
    const least = 12;
    let best: Hit = null;
    let near = Infinity;
    const spots = this.stale ? spotsOf(graph, this.cam, () => 1) : this.spots;
    const { x: ox, y: oy } =
      !this.stale && this.drawnAt
        ? { x: this.cam.x - this.drawnAt.x, y: this.cam.y - this.drawnAt.y }
        : { x: 0, y: 0 };
    const q = { x: p.x - ox, y: p.y - oy };
    for (const [id, spot] of spots) {
      const far = Math.hypot(spot.x - q.x, spot.y - q.y);
      if (far > Math.max(least, spot.r + pad) || far >= near) continue;
      const dot = graph.dots.get(id);
      const small = graph.smalls.get(id);
      if (onlyEnds && small?.kind === "note") continue;
      near = far;
      best = dot ? { kind: "dot", dot } : { kind: "small", small: small! };
    }
    if (best || onlyEnds) return best;
    let within = num("map-link-hit-width") / 2;
    for (const line of graph.lines) {
      const [a, b] = [spots.get(line.from)!, spots.get(line.to)!];
      // Beside the middle of the pair, as it's drawn.
      const angle = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
      const [sx, sy] = [Math.cos(angle) * line.aside, Math.sin(angle) * line.aside];
      const far = fromLine(q, { x: a.x + sx, y: a.y + sy }, { x: b.x + sx, y: b.y + sy });
      if (far <= within) [within, best] = [far, { kind: "line", line }];
    }
    return best;
  }

  /** Where the keyboard starts: the open dot, else the paper nearest the middle (D171). */
  start(): string | null {
    if (this.selected && this.graph.dots.has(this.selected)) return this.selected;
    const at = toMap(this.cam, middle(this.seen));
    const dots = [...this.graph.dots.values()];
    const papers = dots.filter((d) => d.kind === "paper");
    return nearest(at, papers.length ? papers : dots)?.id ?? null;
  }

  /**
   * The next dot in a direction. With a paper open, the keys stay among what is bright: the paper, its
   * findings and notes, and its neighbors.
   */
  next(way: Direction): string | null {
    const from = this.focused && this.spot(this.focused);
    if (!from) return this.start();
    const open = this.selected ? dotFor(this.graph, this.selected) : undefined;
    const ids = open
      ? [...nearby(this.graph, open.id), ...(this.graph.around.get(open.id) ?? []).map((s) => s.id)]
      : [...this.graph.dots.keys()];
    const others = ids.flatMap((id) => {
      const spot = id === this.focused ? null : this.spot(id);
      return spot ? [{ id, ...spot }] : [];
    });
    return nextIn(from, way, others)?.id ?? null;
  }
}

/** A label fades in as small things do (`duration-fast`). */
const FADE = 160;
