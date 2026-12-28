// The map (S7, C17–C20, D169–D172, D194–D196): the picture, the pointer and the keyboard on it, and what
// lies over it. On Home it's the same map, blurred and faded behind the box (D102): one blurred picture,
// taken when the map changes, never blurred per frame.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { commands, type CategoryNode, type VaultMap } from "../bindings.gen";
import { Empty } from "../components/feedback";
import { Icon } from "../components/Icon";
import { LinkBetween, LinkTo } from "../components/LinkTo";
import { ContextMenu, type MenuItem } from "../components/overlays";
import { byKeyboard, duration, shortcut } from "../lib/dom";
import { failure } from "../lib/kept";
import { linksWord } from "../lib/links";
import { shownStatus } from "../lib/processing";
import { useMoments, useShell } from "../state";
import { MapChrome } from "./MapChrome";
import { toMap, type Direction, type Point } from "./geometry";
import { buildGraph, dotFor, endOf, NEW_LEAD, typesBetween, type Dot, type Graph } from "./graph";
import { Engine, type Hit } from "./engine";
import { HoverCard } from "./HoverCard";
import { LinkPopover } from "./LinkPopover";
import { measure } from "./text";
import { num } from "./tokens";
import { usePlaces } from "./usePlaces";
import { APP } from "../lib/app";

/** A dot or a node to open: a paper, at a finding, or a lead. */
export type MapEnd = { kind: "paper" | "lead"; id: string; finding?: string };

/** Moved this far, a press is a drag. */
const DRAG = 4;
/** One press of + or −. */
const ZOOM = 1.25;
const PAN = 64;

type Pressed =
  | { on: "ground"; at: Point }
  | { on: "dot"; at: Point; id: string; grab: Point; moved: boolean }
  | { on: "link"; from: string };
type Over =
  | { what: "menu"; at: Point; dot: string | null; focus: boolean }
  | { what: "line"; at: Point; id: string }
  | { what: "between"; at: Point; from: string; to: string }
  | { what: "linkTo"; at: Point; from: string };

const ways: Record<string, Direction> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

export function MapView({
  data,
  categories,
  home,
  live,
  moving,
  opened,
  lit,
  newLead,
  written,
  show,
  chrome,
  onOpen,
  onNewLead,
  onEscape,
  empty,
}: {
  data: VaultMap;
  categories: CategoryNode[];
  /** Behind Home's box, blurred. */
  home: boolean;
  /** In front, with its controls; otherwise nobody sees it. */
  live: boolean;
  /** On its way between the two (D145). */
  moving: "to-map" | "to-home" | null;
  /** What the paper view shows: focus mode is on it. `quick`: from the keys, so nothing eases (D156). */
  opened: { id: string; quick: boolean } | null;
  /** A filter's or a search's matches. */
  lit: ReadonlySet<string> | null;
  /** Where a lead you're writing sits, until its claim has text (D210). */
  newLead: Point | null;
  /** That lead, now that it has one: it stays where you put it. */
  written: { id: string; at: Point } | null;
  /** "See it on the map": this paper, without opening it (D136). */
  show: { id: string } | null;
  chrome: Omit<
    Parameters<typeof MapChrome>[0],
    "onFrame" | "onTidy" | "leads" | "onLeads" | "home" | "moving"
  >;
  onOpen: (end: MapEnd) => void;
  onNewLead: (at: Point) => void;
  /** Esc with nothing of the map's to end: the paper, then the pane. */
  onEscape: () => boolean;
  /** Nothing in the vault yet. */
  empty: ReactNode;
}) {
  const shell = useShell();
  const moments = useMoments();
  const { held } = moments;
  const status = useCallback(
    (row: { id: string; status: "Inbox" | "Processed" }) =>
      shownStatus(row.status, held.has(row.id)),
    [held],
  );
  const failed = useCallback(
    (why: unknown, retry: () => void) => {
      const safe = `They're still here until you close ${APP}.`;
      shell.toast(failure(why, "Couldn't save where your dots are.", retry, safe));
    },
    [shell],
  );
  const { placeOf, keep, lay } = usePlaces(data, categories, status, failed);
  useEffect(() => {
    if (written) keep({ [written.id]: { ...written.at, pinned: true } }, written.id);
  }, [written, keep]);
  const [leadsOn, setLeadsOn] = useState<boolean | null>(null);
  const leads = leadsOn ?? data.leads_shown;

  const host = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const blurred = useRef<HTMLCanvasElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const over = useRef<HTMLDivElement>(null);
  const point = useRef<HTMLSpanElement>(null);
  const [engine] = useState(() => new Engine(measure));
  const [broken, setBroken] = useState(false);
  const [open, setOpen] = useState<Over | null>(null);
  const [card, setCard] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [cursor, setCursor] = useState<"grab" | "grabbing" | "pointer" | "crosshair">("grab");
  const pressed = useRef<Pressed | null>(null);
  const seen = useRef({ live, home });

  // ---- The picture ----------------------------------------------------------------------------

  const readSeen = useCallback(() => {
    const [map, clear] = [host.current, over.current];
    if (!map || !clear) return;
    const a = map.getBoundingClientRect();
    const b = clear.getBoundingClientRect();
    engine.see({
      left: b.left - a.left,
      top: b.top - a.top,
      right: b.right - a.left,
      bottom: b.bottom - a.top,
    });
  }, [engine]);

  useEffect(() => {
    let gone = false;
    let close = () => {};
    const start = async () => {
      // PixiJS comes in a file of its own, after the first screen.
      const { Stage } = await import("./stage");
      await document.fonts?.ready;
      if (gone) return;
      const { width, height } = engine.size;
      const stage = await Stage.open(width || 1, height || 1);
      if (gone) return stage.destroy();
      picture.current?.replaceChildren(stage.canvas);
      // The graphics card's memory went (a driver restarted, the computer slept) and is back.
      stage.canvas.addEventListener("webglcontextrestored", () => engine.redraw());
      engine.attach(stage, () => {
        // The ground's dots go with a pan, and never grow (D169).
        const { x, y } = engine.cam;
        grid.current?.style.setProperty("background-position", `${x}px ${y}px`);
        if (seen.current.home) blur(stage.canvas, blurred.current);
      });
      close = () => {
        engine.attach(null);
        stage.destroy();
      };
      // A window moved to a screen of another density needs its shapes cut again.
      const density = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      density.addEventListener("change", again, { once: true });
      const stop = close;
      close = () => {
        density.removeEventListener("change", again);
        stop();
      };
    };
    const again = () => {
      close();
      void start().catch(() => setBroken(true));
    };
    void start().catch(() => setBroken(true));
    return () => {
      gone = true;
      engine.stop();
      close();
    };
  }, [engine]);

  // The map is as wide as the canvas: panes cover it, and it never scales with them (D134).
  const left = useRef<number | null>(null);
  const framed = useRef(false);
  const visited = useRef(false);
  /**
   * All of it, until you first open the map: before that there's no camera of yours to keep, so a window
   * that is maximised and the first papers of a new vault still show whole. Never while it's hidden,
   * when what you see of it has no size.
   */
  const frameFirst = useCallback(() => {
    if (framed.current && visited.current) return;
    if (!engine.graph.dots.size || !host.current?.getBoundingClientRect().width) return;
    framed.current = true;
    readSeen();
    engine.frameAll(true);
  }, [engine, readSeen]);
  useLayoutEffect(() => {
    const map = host.current;
    if (!map || typeof ResizeObserver === "undefined") return;
    const measureIt = () => {
      const { width, height, left: at } = map.getBoundingClientRect();
      if (!width || !height) return;
      const had = engine.size;
      const by = left.current === null ? 0 : left.current - at;
      left.current = at;
      const resized = width !== had.width || height !== had.height;
      if (resized) engine.resize(width, height);
      readSeen();
      // Folding the sidebar or resizing the window never rescales it, and nothing moves (D134).
      if (framed.current && by) engine.shift(by);
      frameFirst();
    };
    measureIt();
    const watch = new ResizeObserver(measureIt);
    watch.observe(map);
    if (over.current) watch.observe(over.current);
    return () => watch.disconnect();
  }, [engine, readSeen, frameFirst]);

  // ---- The vault, as it is now ----------------------------------------------------------------

  /** Processed while they were open: they go beside their links once you leave them. */
  const [settling, setSettling] = useState<string[]>([]);
  /** What happened while nobody saw the map, to play once when it's next seen (D136, D196). */
  const unseen = useRef({ arrived: new Set<string>(), processed: new Set<string>() });
  const glide = useRef(false);
  const draft = useMemo(
    () =>
      newLead && {
        id: NEW_LEAD,
        text: "",
        state: "Open" as const,
        resolved_at: null,
        links: 0,
        place: { ...newLead, pinned: true },
      },
    [newLead],
  );
  const graph: Graph = useMemo(
    () =>
      buildGraph(
        draft ? { ...data, leads: [...data.leads, draft] } : data,
        status,
        leads || !!draft,
        (id) => (draft && id === NEW_LEAD ? draft.place : placeOf(id)),
      ),
    [data, draft, status, leads, placeOf],
  );
  useLayoutEffect(() => {
    const { arrived, processed } = engine.setGraph(graph, categories, {
      play: live,
      glide: glide.current,
    });
    glide.current = false;
    if (!live) {
      arrived.forEach((id) => unseen.current.arrived.add(id));
      processed.forEach((id) => unseen.current.processed.add(id));
    }

    if (processed.length) {
      setSettling((had) => [...had, ...processed]);
      // What the dot's fill says to those who see it (D93): there's no toast on the map.
      if (live) setSaid(`Processed: ${graph.dots.get(processed[0])?.row?.title || "Untitled"}`);
    }
    frameFirst();
  }, [engine, graph, categories, live, frameFirst]);

  useLayoutEffect(() => {
    seen.current = { live, home };
    engine.behind(home);
    if (!live) return;
    visited.current = true;
    const { arrived, processed } = unseen.current;
    arrived.forEach((id) => engine.appear(id));
    processed.forEach((id) => engine.fill(id));
    unseen.current = { arrived: new Set(), processed: new Set() };
  }, [engine, live, home]);

  // A processed paper settles near its links (Flow 1), never while you have it open on the map. On a page
  // without the map nobody sees it move: it goes at once, and again with each link you add there (D233).
  const unseenHere = !live && !home;
  const openDot = opened && dotFor(graph, opened.id)?.id;
  const ready = settling
    .filter((id) => id !== openDot)
    .map((id) => [id, ...(graph.near.get(id) ?? [])].join(" "))
    .join("\n");
  useEffect(() => {
    if (!ready) return;
    const ids = ready.split("\n").map((line) => line.split(" ")[0]);
    // After its fill and swell.
    const wait = window.setTimeout(
      () => {
        if (!unseenHere) setSettling((had) => had.filter((id) => !ids.includes(id)));
        void lay(ids).then((places) => {
          if (!Object.keys(places).length) return;
          glide.current = true;
          keep(places);
        });
      },
      live ? num("map-duration-settle") : 0,
    );
    return () => window.clearTimeout(wait);
  }, [ready, unseenHere, lay, keep, live]);

  useEffect(() => engine.light(home ? null : lit), [engine, lit, home]);

  // Focus mode (D33): the camera goes to what the paper view shows, once its pane has its place.
  const openId = live ? (opened?.id ?? null) : null;
  const known = !!openId && !!dotFor(graph, openId);
  const quick = !!opened?.quick;
  useLayoutEffect(() => {
    engine.select(known ? openId : null);
    if (!known) return;
    readSeen();
    engine.center(openId!, quick);
  }, [engine, openId, known, quick, readSeen]);

  // Once for each time you ask (D136): coming back to the map later leaves it as it was.
  const showed = useRef<typeof show>(null);
  useEffect(() => {
    if (!show || show === showed.current || !live || !dotFor(engine.graph, show.id)) return;
    showed.current = show;
    engine.center(show.id);
    engine.fill(show.id);
  }, [engine, show, live]);

  // ---- Its controls ---------------------------------------------------------------------------

  const tidy = useCallback(async () => {
    const before: Record<string, Dot> = Object.fromEntries(engine.graph.dots);
    const places = await lay();
    const moved = Object.entries(places).filter(([id, p]) => {
      const at = placeOf(id);
      return !at || at.x !== p.x || at.y !== p.y;
    });
    if (moved.length) {
      glide.current = true;
      keep(Object.fromEntries(moved));
    }
    shell.toast({
      text: "Tidied up",
      action: {
        label: "Undo",
        undo: true,
        run: () => {
          glide.current = true;
          keep(
            Object.fromEntries(
              moved.flatMap(([id]) => {
                // Tidy up moves nothing pinned: you put this one down since.
                if (engine.graph.dots.get(id)?.pinned) return [];
                const at = placeOf(id) ?? before[id];
                return at ? [[id, { x: at.x, y: at.y, pinned: at.pinned }]] : [];
              }),
            ),
          );
        },
      },
    });
  }, [engine, lay, keep, placeOf, shell]);
  const frameAll = useCallback(() => engine.frameAll(), [engine]);
  const showLeads = (on: boolean) => {
    setLeadsOn(on);
    commands.showLeads(on).catch((why: unknown) => {
      setLeadsOn(!on);
      const what = `Couldn't ${on ? "show" : "hide"} the leads.`;
      shell.toast(failure(why, what, () => showLeads(on)));
    });
  };
  const hover = useRef<{ timer?: number; warm: number }>({ warm: 0 });
  const dropCard = useCallback(() => {
    window.clearTimeout(hover.current.timer);
    setCard((had) => {
      if (had) hover.current.warm = Date.now() + 600;
      return null;
    });
  }, []);

  // F and T, from the map or with nothing focused: in a list, letters are the list's (D107).
  useEffect(() => {
    if (!live) return;
    const keys = (e: globalThis.KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.defaultPrevented) return;
      if (target !== document.body && !host.current?.contains(target)) return;
      const [f, t] = [shortcut(e, "f"), shortcut(e, "t")];
      if (!f && !t) return;
      e.preventDefault();
      dropCard();
      if (f) frameAll();
      else void tidy();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [live, frameAll, tidy, dropCard]);

  // ---- The pointer ----------------------------------------------------------------------------

  const pointAt = (hit: Hit) => {
    const id = hit?.kind === "dot" ? hit.dot.id : null;
    setCursor(hit ? "pointer" : "grab");
    if (id !== engine.hovered) {
      dropCard();
      // None on the open dot: its paper view says all of it (D195).
      if (id && id !== openId && id !== NEW_LEAD) {
        const wait = Date.now() < hover.current.warm ? 0 : duration("hover-delay");
        hover.current.timer = window.setTimeout(() => setCard(id), wait);
      }
    }
    engine.point({ hovered: id, line: hit?.kind === "line" ? hit.line.id : null });
  };
  const here = (e: { clientX: number; clientY: number }): Point => {
    const box = host.current!.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  /** Closes what the map has open. `line`: a link you were drawing goes too. */
  const closeOver = useCallback(() => {
    setOpen(null);
    // Unless the press that closed it has begun another line.
    if (pressed.current?.on !== "link") {
      engine.hold({ drawing: null, target: null });
    }
    engine.point({ line: null });
  }, [engine]);
  const endOfHit = (hit: Hit): string | null =>
    hit?.kind === "dot" ? hit.dot.id : hit?.kind === "small" ? hit.small.finding : null;
  const openIt = (id: string) => {
    if (id === NEW_LEAD) return;
    const small = engine.graph.smalls.get(id);
    const dot = dotFor(engine.graph, id);
    if (dot) onOpen({ kind: dot.kind, id: dot.id, finding: small?.finding });
  };

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    dropCard();
    engine.point({ focused: null });
    const at = here(e);
    const hit = engine.hit(at);
    const id = endOfHit(hit);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (e.shiftKey && id && id !== NEW_LEAD) {
      pressed.current = { on: "link", from: id };
      engine.hold({ drawing: { from: id, to: at } });
      setCursor("crosshair");
    } else if (hit?.kind === "dot" && hit.dot.id !== NEW_LEAD) {
      const spot = engine.spot(hit.dot.id)!;
      pressed.current = {
        on: "dot",
        at,
        id: hit.dot.id,
        grab: { x: spot.x - at.x, y: spot.y - at.y },
        moved: false,
      };
    } else pressed.current = { on: "ground", at };
  };
  const move = (e: React.PointerEvent) => {
    const at = here(e);
    const press = pressed.current;
    if (!press) return pointAt(engine.hit(at));
    if (press.on === "link") {
      const to = endOfHit(engine.hit(at, true));
      const target = to && canLink(engine.graph, press.from, to) ? to : null;
      return engine.hold({ drawing: { from: press.from, to: at }, target });
    }
    const [dx, dy] = [at.x - press.at.x, at.y - press.at.y];
    if (press.on === "ground") {
      if (!press.at || Math.hypot(dx, dy) < (cursor === "grabbing" ? 0 : DRAG)) return;
      setCursor("grabbing");
      press.at = at;
      return engine.pan(dx, dy);
    }
    if (!press.moved && Math.hypot(dx, dy) < DRAG) return;
    if (!press.moved) {
      press.moved = true;
      engine.hold({ dragged: press.id });
      setCursor("grabbing");
    }
    const { x, y } = press.grab;
    engine.put(press.id, toMap(engine.cam, { x: at.x + x, y: at.y + y }));
  };
  const up = (e: React.PointerEvent) => {
    const press = pressed.current;
    const dragging = cursor === "grabbing";
    pressed.current = null;
    if (!press) return;
    const at = here(e);
    if (press.on === "link") {
      const to = engine.target;
      setCursor("grab");
      if (to) {
        engine.hold({ drawing: { from: press.from, to: at } });
        return setOpen({ what: "between", at, from: press.from, to });
      }
      return closeOver();
    }
    if (press.on === "dot" && press.moved) {
      const dot = engine.graph.dots.get(press.id);
      engine.hold({ dragged: null });
      setCursor("pointer");
      // Pinned where you drop it (D73).
      if (dot) keep({ [dot.id]: { x: Math.round(dot.x), y: Math.round(dot.y), pinned: true } });
      return;
    }
    const hit = engine.hit(at);
    setCursor(hit ? "pointer" : "grab");
    if (dragging) return;
    if (hit?.kind === "line") {
      engine.point({ line: hit.line.id });
      return setOpen({ what: "line", at, id: hit.line.id });
    }
    const id = endOfHit(hit);
    if (id) openIt(id);
  };
  /** The button let go outside, or Esc: the dot goes back, and the line goes. */
  const cancel = useCallback(() => {
    const press = pressed.current;
    pressed.current = null;
    setCursor("grab");
    if (press?.on === "dot" && press.moved) {
      const place = placeOf(press.id);
      if (place) engine.put(press.id, place);
      engine.hold({ dragged: null });
    }
    if (press?.on === "link") closeOver();
    return !!press && press.on !== "ground";
  }, [engine, placeOf, closeOver]);
  useEffect(() => {
    // Esc ends a drag or a line wherever the focus is.
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && pressed.current && cancel()) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [cancel]);
  // Not React's own: that one is passive, and the page would scroll under the map.
  useEffect(() => {
    const map = picture.current;
    if (!map || !live) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (engine.drawing) return;
      dropCard();
      closeOver();
      const box = map.getBoundingClientRect();
      // A pinch on a touchpad arrives as a wheel with Ctrl, in smaller steps.
      engine.zoom(Math.exp(-e.deltaY / (e.ctrlKey ? 100 : 500)), {
        x: e.clientX - box.left,
        y: e.clientY - box.top,
      });
    };
    map.addEventListener("wheel", wheel, { passive: false });
    return () => map.removeEventListener("wheel", wheel);
  }, [engine, live, dropCard, closeOver]);

  // ---- The keyboard (D171) --------------------------------------------------------------------

  const say = (id: string | null) => setSaid(id ? words(engine.graph, id) : "");
  const focusOn = (id: string | null) => {
    engine.point({ focused: id });
    say(id);
    if (id) engine.follow(id);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.target !== picture.current) return;
    // The camera moves under a resting pointer, or a paper opens: its card says nothing true by then.
    dropCard();
    const way = ways[e.key];
    const plain = !e.ctrlKey && !e.altKey && !e.metaKey;
    const done = () => e.preventDefault();
    if (way && plain && e.shiftKey) {
      done();
      engine.pan(
        way === "left" ? PAN : way === "right" ? -PAN : 0,
        way === "up" ? PAN : way === "down" ? -PAN : 0,
      );
    } else if (way && plain) {
      done();
      const to = engine.next(way);
      if (to) focusOn(to);
    } else if (e.key === "Enter" && engine.focused) {
      done();
      openIt(engine.focused);
    } else if (["+", "=", "-", "−"].includes(e.key) && plain) {
      done();
      const at = engine.focused ? engine.spot(engine.focused) : null;
      engine.zoom(e.key === "+" || e.key === "=" ? ZOOM : 1 / ZOOM, at ?? undefined);
    } else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      done();
      const spot = engine.focused ? engine.spot(engine.focused) : null;
      const { left, right, top, bottom } = engine.seen;
      setOpen({
        what: "menu",
        at: spot ?? { x: (left + right) / 2, y: (top + bottom) / 2 },
        dot: spot && engine.focused !== NEW_LEAD ? dotFor(engine.graph, engine.focused!)!.id : null,
        focus: true,
      });
    } else if (e.key === "Escape" && onEscape()) done();
  };
  // The paper closed under the keyboard: its findings are no longer among what the arrows reach.
  useEffect(() => {
    if (!openId && engine.focused && engine.graph.smalls.has(engine.focused))
      engine.point({ focused: dotFor(engine.graph, engine.focused)?.id ?? null });
  }, [engine, openId]);

  // ---- What opens on it -----------------------------------------------------------------------

  const pin = (id: string) => {
    const at = placeOf(id);
    if (at) keep({ [id]: { ...at, pinned: !at.pinned } });
  };
  const menu = (over: Extract<Over, { what: "menu" }>): MenuItem[] => {
    const { dot, at } = over;
    return dot
      ? [
          { label: "Open", icon: "open-external", keys: "Enter", onSelect: () => openIt(dot) },
          {
            label: "Link to…",
            icon: "add-link",
            onSelect: () => setOpen({ what: "linkTo", at, from: dot }),
          },
          {
            label: placeOf(dot)?.pinned ? "Unpin" : "Pin",
            icon: "pin",
            onSelect: () => pin(dot),
          },
        ]
      : [
          {
            label: "New lead here",
            icon: "lead",
            onSelect: () => {
              const to = toMap(engine.cam, at);
              onNewLead({ x: Math.round(to.x), y: Math.round(to.y) });
            },
          },
          {
            label: "Frame all",
            icon: "frame-all",
            keys: "F",
            separatorBefore: true,
            onSelect: frameAll,
          },
          { label: "Tidy up", icon: "tidy-up", keys: "T", onSelect: () => void tidy() },
        ];
  };
  /** From something that opened on it: the keyboard goes on from the dot it was on, if any. */
  const returning = useRef(false);
  const backToMap = () => {
    returning.current = true;
    picture.current?.focus({ preventScroll: true });
    returning.current = false;
  };
  const line = open?.what === "line" ? data.links.find((l) => l.id === open.id) : undefined;
  const ends = open?.what === "between" && [endOf(data, open.from), endOf(data, open.to)];
  const linkFrom = open?.what === "linkTo" ? endOf(data, open.from) : null;
  const hasDots = graph.dots.size > 0;
  // Only what the first layout is still placing: neither a map nor an empty vault.
  const nothing = !data.papers.length && !data.leads.length && !draft;
  const cardDot = card ? graph.dots.get(card) : undefined;
  const controls = hasDots && !broken && (live || moving === "to-home");

  return (
    <div
      ref={host}
      className={`map${home ? " home-map" : ""}${moving ? ` ${moving}` : ""}${hasDots && !broken ? "" : " bare"}`}
      role={live ? "main" : undefined}
      data-region={live ? "main" : undefined}
      hidden={!home && !live && !moving}
      inert={!live}
      aria-hidden={!live || undefined}
    >
      <div ref={grid} className="map-ground" />
      <canvas ref={blurred} className="map-blur" />
      <div
        ref={picture}
        className={`map-picture ${cursor}`}
        role="application"
        aria-label="Map of your vault: arrows move between papers, Enter opens"
        aria-describedby={said ? "map-said" : undefined}
        tabIndex={hasDots && !broken ? 0 : -1}
        hidden={broken}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => cancel()}
        onPointerLeave={() => !pressed.current && !open && pointAt(null)}
        onContextMenu={(e) => {
          e.preventDefault();
          if (e.button !== 2) return;
          dropCard();
          const at = here(e);
          const id = endOfHit(engine.hit(at));
          setOpen({
            what: "menu",
            at,
            dot: id && id !== NEW_LEAD ? dotFor(engine.graph, id)!.id : null,
            focus: false,
          });
        }}
        onKeyDown={keys}
        onFocus={() => {
          if (!byKeyboard() || returning.current) return;
          focusOn(engine.focused && engine.spot(engine.focused) ? engine.focused : engine.start());
        }}
        onBlur={() => {
          if (!open) engine.point({ focused: null });
        }}
      />
      <p id="map-said" className="sr-only" role="status">
        {said}
      </p>
      <div ref={over} className="map-over">
        {controls && (
          <MapChrome
            {...chrome}
            home={!live}
            moving={moving}
            leads={leads}
            onLeads={showLeads}
            onFrame={frameAll}
            onTidy={() => void tidy()}
          />
        )}
        {live && (broken || nothing) && (
          <div className="map-message">
            {broken ? (
              <Empty
                icon="error"
                error
                title="The map needs WebGL, which this computer can't provide"
                actions={
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => shell.go("vault")}
                  >
                    <Icon name="vault" />
                    Open the Vault
                  </button>
                }
              >
                Your papers are all safe and in the Vault. Updating your graphics driver usually
                brings the map back.
              </Empty>
            ) : (
              empty
            )}
          </div>
        )}
      </div>
      {live && cardDot && !open && <HoverCard key={cardDot.id} dot={cardDot} engine={engine} />}
      {open && (
        <span ref={point} className="map-point" style={{ left: open.at.x, top: open.at.y }} />
      )}
      {live && open?.what === "menu" && (
        <ContextMenu
          anchor={point}
          label={open.dot ? "Dot" : "Map"}
          items={menu(open)}
          onClose={(away) => {
            setOpen((now) => (now === open ? null : now));
            if (!away) backToMap();
          }}
        />
      )}
      {live && open?.what === "line" && line && (
        <LinkPopover
          anchor={point}
          line={line}
          data={data}
          onClose={(away) => {
            closeOver();
            if (!away) backToMap();
          }}
          onOpen={(id) => {
            closeOver();
            openIt(id);
            backToMap();
          }}
        />
      )}
      {live && ends && ends[0] && ends[1] && open?.what === "between" && (
        <LinkBetween
          anchor={point}
          from={ends[0]}
          to={ends[1]}
          taken={typesBetween(data, open.from, open.to)}
          onClose={() => {
            closeOver();
            backToMap();
          }}
        />
      )}
      {live && linkFrom && (
        <LinkTo
          anchor={point}
          from={linkFrom}
          align="start"
          onLinked={() => {}}
          onClose={() => {
            closeOver();
            backToMap();
          }}
        />
      )}
    </div>
  );
}

/** Home's picture: the map as it is now, blurred once (D102). */
function blur(from: HTMLCanvasElement, to: HTMLCanvasElement | null) {
  const ctx = to?.getContext("2d");
  if (!to || !ctx) return;
  // At the interface's own size: a blur this wide has no detail to keep.
  const [width, height] = [from.clientWidth, from.clientHeight];
  if (to.width !== width || to.height !== height) [to.width, to.height] = [width, height];
  const radius = getComputedStyle(to).getPropertyValue("--size-home-blur").trim() || "0px";
  ctx.clearRect(0, 0, width, height);
  ctx.filter = `blur(${radius})`;
  ctx.drawImage(from, 0, 0, width, height);
  ctx.filter = "none";
}

/** A dot's or a node's words for screen readers (D171). */
function words(graph: Graph, id: string): string {
  const small = graph.smalls.get(id);
  const dot = dotFor(graph, id);
  if (!dot) return "";
  if (id === NEW_LEAD) return "New lead";
  const title = dot.row?.title || "Untitled";
  if (small) {
    const what = small.kind === "finding" ? "Finding" : "Note";
    return `${what} of ${title}: ${small.text || "empty"}`;
  }
  if (dot.lead) return `Lead, ${dot.resolved ? "resolved" : "open"}: ${dot.lead.text}`;
  const { row } = dot;
  return [
    `Paper, ${dot.inbox ? "Inbox" : "processed"}: ${title}`,
    dot.retracted ? "retracted" : null,
    row!.year,
    linksWord(dot.links),
  ]
    .filter(Boolean)
    .join(", ");
}

/** Not to itself, nor between a paper and its own findings (D199). */
const canLink = (graph: Graph, a: string, b: string) =>
  dotFor(graph, a) !== dotFor(graph, b) && b !== NEW_LEAD;
