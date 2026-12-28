// What you press over the map (MapControls, D195): the options button with its menu, the filters and
// their pill, the docked search, and the Legend. It keeps to the map no pane covers.

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { CategoryNode } from "../bindings.gen";
import { FiltersForm } from "../components/Filters";
import { Icon } from "../components/Icon";
import { MenuButton, Popover } from "../components/overlays";
import { applied, noFilters, type Filters } from "../lib/filters";
import { duration } from "../lib/dom";
import { count } from "../lib/format";
import { Legend } from "./Legend";
import { reducedMotion } from "./motion";

/**
 * Home ↔ Map (F8, D145): the box glides from Home's place to the docked bar's and slims, or back. One
 * element, lifted out of the page's flow, so only it is laid out again.
 */
function useGlide(bar: RefObject<HTMLElement | null>, moving: "to-map" | "to-home" | null) {
  useLayoutEffect(() => {
    const el = bar.current;
    const box = document.querySelector(".home-box")?.getBoundingClientRect();
    if (!moving || !el?.animate || !box?.width || reducedMotion()) return;
    const at = el.getBoundingClientRect();
    const token = (name: string) => getComputedStyle(el).getPropertyValue(name).trim();
    const docked = {
      transform: "translate(-50%, 0)",
      width: `${at.width}px`,
      height: `${at.height}px`,
      paddingBottom: "0px",
      borderRadius: token("--radius-l"),
    };
    const dx = box.left + box.width / 2 - (at.left + at.width / 2);
    const home = {
      transform: `translate(calc(-50% + ${dx}px), ${box.bottom - at.bottom}px)`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      // The words stay on the box's first line.
      paddingBottom: `${box.height / 2}px`,
      borderRadius: token("--radius-xl"),
    };
    const run = el.animate(moving === "to-map" ? [home, docked] : [docked, home], {
      duration: duration("slow"),
      easing: token("--easing-enter"),
      fill: "backwards",
    });
    return () => run.cancel();
  }, [bar, moving]);
}

export function MapChrome({
  home,
  moving,
  nodes,
  filters,
  setFilters,
  query,
  setQuery,
  matches,
  paneOpen,
  dock,
  onSearch,
  leads,
  onLeads,
  onFrame,
  onTidy,
}: {
  /** On the way back to Home: shown, and out of reach. */
  home: boolean;
  moving: "to-map" | "to-home" | null;
  nodes: CategoryNode[];
  filters: Filters;
  setFilters: (f: Filters) => void;
  query: string;
  setQuery: (words: string) => void;
  /** How many the words match; `null` while they're not asked. */
  matches: number | null;
  /** A list pane is open: it searches the same, so the bar steps aside (D263). */
  paneOpen: boolean;
  /** The docked bar's field. */
  dock: RefObject<HTMLInputElement | null>;
  /** Enter: the list of matches, beside the map. */
  onSearch: () => void;
  leads: boolean;
  onLeads: (on: boolean) => void;
  onFrame: () => void;
  onTidy: () => void;
}) {
  const [filtering, setFiltering] = useState<"options" | "pill" | null>(null);
  const [legend, setLegend] = useState(false);
  const options = useRef<HTMLButtonElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  const bar = useRef<HTMLFormElement>(null);
  useGlide(bar, moving);
  const on = applied(filters, nodes).length;
  // The pill comes with the first filter: the popover stays where it opened.
  const anchor = filtering === "pill" && on ? pill : options;
  return (
    <div className="map-chrome" data-home={home || undefined}>
      <div className="map-tools">
        {on > 0 && (
          <span className="filter-pill">
            <button
              ref={pill}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={filtering === "pill"}
              onClick={() => setFiltering(filtering ? null : "pill")}
            >
              <Icon name="filter" />
              Filters · {on}
            </button>
            <button
              type="button"
              className="filter-pill-clear"
              aria-label="Clear the filters"
              onClick={() => {
                setFilters({ ...noFilters, sub: filters.sub });
                setFiltering(null);
                options.current?.focus();
              }}
            >
              <Icon name="close" />
            </button>
          </span>
        )}
        <MenuButton
          label="Map options"
          icon="map-options"
          large
          className="map-tool"
          buttonRef={options}
          items={[
            { label: "Frame all", icon: "frame-all", keys: "F", onSelect: onFrame },
            { label: "Tidy up", icon: "tidy-up", keys: "T", onSelect: onTidy },
            {
              label: "Filters…",
              icon: "filter",
              separatorBefore: true,
              onSelect: () => setFiltering("options"),
            },
            {
              label: "Leads",
              icon: "lead",
              checked: leads,
              separatorBefore: true,
              group: "Layers",
              onSelect: () => onLeads(!leads),
            },
          ]}
        />
      </div>
      {filtering && (
        <Popover
          label="Filters"
          anchor={anchor}
          align="end"
          onClose={(byKey) => {
            setFiltering(null);
            if (byKey) anchor.current?.focus();
          }}
        >
          <FiltersForm filters={filters} setFilters={setFilters} nodes={nodes} />
        </Popover>
      )}
      <form
        ref={bar}
        className="map-dock"
        hidden={paneOpen}
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim()) onSearch();
        }}
      >
        <Icon name="search" size="m" />
        <input
          ref={dock}
          type="search"
          className="search-input"
          aria-label="Search your vault"
          placeholder="Search your vault"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Escape" || !query) return;
            e.preventDefault();
            e.stopPropagation();
            setQuery("");
          }}
        />
        {query.trim() && (
          <span className="map-dock-count" role="status">
            {matches !== null && `${count(matches)} ${matches === 1 ? "match" : "matches"}`}
          </span>
        )}
        {query && (
          <button
            type="button"
            className="button quiet icon-only small"
            aria-label="Clear the search"
            onClick={() => {
              setQuery("");
              dock.current?.focus();
            }}
          >
            <Icon name="close" />
          </button>
        )}
      </form>
      <LegendButton open={legend} setOpen={setLegend} />
    </div>
  );
}

function LegendButton({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // Never past the top of what you see: a short window scrolls it.
  useLayoutEffect(() => {
    const [el, at] = [panel.current, root.current];
    const room = at?.closest(".map-over");
    if (!open || !el || !at || !room) return;
    const most = at.getBoundingClientRect().top - room.getBoundingClientRect().top;
    el.style.setProperty("--legend-room", `${most}px`);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    // The button, Esc or a press on the map closes it.
    const press = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      setOpen(false);
    };
    document.addEventListener("pointerdown", press);
    window.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", press);
      window.removeEventListener("keydown", esc, true);
    };
  }, [open, setOpen]);
  return (
    <div ref={root} className="map-legend">
      {open && (
        <div ref={panel} className="legend-panel" id="map-legend" role="group" aria-label="Legend">
          <Legend />
        </div>
      )}
      <button
        ref={button}
        type="button"
        className="map-tool legend-button"
        aria-expanded={open}
        aria-controls={open ? "map-legend" : undefined}
        aria-label="Legend"
        onClick={() => setOpen(!open)}
      >
        <Icon name="legend" size="m" />
        <span className="legend-word">Legend</span>
      </button>
    </div>
  );
}
