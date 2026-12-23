// The map with what lies over it (S7, D93, D123): the list pane on its left, the paper view on its right.
// One map for Home, the Map page and the panes: it's never taken away, only blurred or covered.

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AddPopover } from "../adding";
import { manualFrom } from "../adder";
import { commands, type CategoryNode, type VaultMap } from "../bindings.gen";
import { Empty } from "../components/feedback";
import { Icon } from "../components/Icon";
import { PaperPanel } from "../components/PaperPanel";
import { useVaultSearch } from "../components/searching";
import { isFiltered, noFilters, passing } from "../lib/filters";
import { shownStatus } from "../lib/processing";
import type { Point } from "../map/geometry";
import { NEW_LEAD } from "../map/graph";
import { MapView, type MapEnd } from "../map/MapView";
import {
  afterLeaving,
  useMoments,
  useReading,
  useShell,
  useVault,
  withMap,
  type Page,
  type Then,
} from "../state";
import { ListPane } from "./ListPane";
import { useSpace } from "./space";

export function MapPage({
  page,
  moving = null,
  request,
}: {
  page: Page;
  /** Between Home and the map (D145). */
  moving?: "to-map" | "to-home" | null;
  request: Then | null;
}) {
  const shell = useShell();
  const { held } = useMoments();
  const { busy } = useReading();
  const space = useSpace();
  const { opened, show, filters, setFilters, query, setQuery } = space;
  const live = withMap(page);
  const pane = page === "vault" || page === "categories" ? page : null;

  const [data, setData] = useState<VaultMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [nodes, setNodes] = useState<CategoryNode[]>([]);
  const [changed, setChanged] = useState(0);
  const load = useCallback(() => {
    // Together: the layout gathers papers by their category.
    Promise.all([commands.map(), commands.categories()]).then(
      ([map, categories]) => {
        setNodes(categories);
        setData(map);
        setFailed(false);
      },
      () => setFailed(true),
    );
    setChanged((n) => n + 1);
  }, []);
  useVault(load);

  // What a page asks for when it opens: a search, a category, a dot to see.
  const [taken, setTaken] = useState<Then | null>(null);
  const [seeing, setSeeing] = useState<{ id: string } | null>(null);
  if (request !== taken) {
    setTaken(request);
    if (request?.search !== undefined) {
      setQuery(request.search);
      if (!request.within) setFilters(noFilters);
    }
    if (request?.category) setQuery("");
    if (request?.show) setSeeing({ id: request.show });
  }
  const [was, setWas] = useState(page);
  if (page !== was) {
    setWas(page);
    // A page without the map closes what was open on it, as leaving the pane always did.
    if (!live && opened) show(null);
    // The tree isn't searched, and a category is a list of its own.
    if (page === "home") {
      // Home is a fresh start: its map is the whole vault's.
      setQuery("");
      setFilters(noFilters);
    } else if (page === "categories") {
      if (!request?.search) setQuery("");
      if (filters.category) setFilters({ ...filters, category: null });
    } else if (was === "categories" && request?.search === undefined) setQuery("");
  }

  // What stays bright (D195): what the open list shows, else the docked bar's matches and the filters'.
  const [listed, setListed] = useState<ReadonlySet<string> | null>(null);
  const words = pane ? "" : query;
  const { found } = useVaultSearch(words, filters.category, filters.sub, changed + (busy ? 0 : 1));
  const matched = useMemo(() => {
    const filtered = isFiltered(filters);
    if ((!found || found.failed) && !filtered) return null;
    const pass = passing(filters, nodes, (row) => shownStatus(row.status, held.has(row.id)));
    if (found && !found.failed)
      return new Set(
        found.hits.flatMap(({ paper, lead }) =>
          // A lead has no labels, so any filter leaves it out.
          paper ? (pass(paper) ? [paper.id] : []) : filtered ? [] : [lead!.id],
        ),
      );
    return new Set((data?.papers ?? []).flatMap(({ row }) => (pass(row) ? [row.id] : [])));
  }, [found, filters, nodes, held, data]);
  const lit = pane ? listed : matched;

  // What the paper view shows, once you follow a link in it.
  const [shown, setShown] = useState<{ of: string | null; id: string } | null>(null);
  const rootId = opened?.id ?? null;
  const onShown = useCallback((id: string) => setShown({ of: rootId, id }), [rootId]);
  const openId =
    opened && (shown && shown.of === rootId ? shown.id : (opened.finding ?? opened.id ?? NEW_LEAD));

  const [written, setWritten] = useState<{ id: string; at: Point } | null>(null);
  const dock = useRef<HTMLInputElement>(null);
  const plus = useRef<HTMLButtonElement>(null);
  const [adding, setAdding] = useState(false);

  // From Home by a click on its map, the focus stays in the search field, now the docked one (D145).
  const from = useRef(page);
  useLayoutEffect(() => {
    if (from.current === "home" && page === "map" && loose()) dock.current?.focus();
    from.current = page;
  }, [page]);

  /** The paper first, then the pane; back to the row, or to the map (D140, D171). */
  const close = () => {
    if (opened) {
      afterLeaving(() => {
        const row = document.querySelector<HTMLElement>(
          '.list-pane [role=row][aria-selected="true"]',
        );
        space.setEditing(null);
        show(null);
        (row ?? document.querySelector<HTMLElement>(".map-picture"))?.focus();
      });
      return true;
    }
    if (pane) shell.go("map");
    return !!pane;
  };
  const open = ({ kind, id, finding }: MapEnd) => {
    space.open({ kind, id, finding }, "map");
    setShown(null);
  };

  return (
    <>
      {live && (
        <div
          className="list-view"
          onKeyDown={(e) => {
            if (e.key !== "Escape" || e.defaultPrevented) return;
            if (close()) e.preventDefault();
          }}
        >
          {/* Before the map, so Tab reaches the pane first (D140). */}
          {pane && (
            <ListPane
              view={pane}
              request={request}
              space={space}
              onLit={setListed}
              onClose={() => shell.go("map")}
            />
          )}
          {opened && (
            <PaperPanel
              editing={space.editing}
              onEditing={space.setEditing}
              target={
                opened.kind === "lead"
                  ? { kind: "lead", id: opened.id, ask: opened.ask }
                  : { kind: "paper", id: opened.id! }
              }
              finding={opened.finding}
              focusKey={space.focusTitle}
              onShown={onShown}
              onClose={close}
              onDeleted={space.deleted}
              onLeadDeleted={space.leadDeleted}
              onLeadCreated={(id) => {
                // Pinned where you clicked (D210).
                if (opened.at) setWritten({ id, at: opened.at });
                show({ kind: "lead", id }, "map");
              }}
              onOpenCategory={(id) => shell.go("categories", { category: id })}
            />
          )}
        </div>
      )}
      {!data ? (
        <div
          className="map bare"
          role={live ? "main" : undefined}
          data-region={live ? "main" : undefined}
          hidden={!live && page !== "home"}
        >
          <div className="map-ground" />
          {failed && live && (
            <div className="map-over">
              <div className="map-message">
                <Empty
                  icon="error"
                  error
                  title="Couldn't load your map"
                  actions={
                    <button type="button" className="button secondary" onClick={load}>
                      Retry
                    </button>
                  }
                >
                  Your papers are safe, and in the Vault.
                </Empty>
              </div>
            </div>
          )}
        </div>
      ) : (
        <MapView
          data={data}
          categories={nodes}
          home={page === "home"}
          live={live}
          moving={moving}
          opened={openId ? { id: openId, quick: opened!.quick } : null}
          lit={lit}
          newLead={opened?.kind === "lead" && !opened.id ? (opened.at ?? null) : null}
          written={written}
          show={seeing}
          onOpen={open}
          onNewLead={(at) => {
            setShown(null);
            space.open({ kind: "lead", id: null, at }, "map");
          }}
          onEscape={close}
          chrome={{
            nodes,
            filters,
            setFilters,
            query,
            setQuery,
            matches: query.trim()
              ? pane
                ? (listed?.size ?? null)
                : found
                  ? (lit?.size ?? null)
                  : null
              : null,
            dock,
            onSearch: () => shell.go("vault", { search: query, within: true }),
          }}
          empty={
            <>
              <Empty
                icon="map"
                title="Your map grows as you process papers"
                actions={
                  <>
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => shell.go("find")}
                    >
                      <Icon name="find-papers" />
                      Find papers
                    </button>
                    <button
                      ref={plus}
                      type="button"
                      className="button secondary"
                      aria-haspopup="dialog"
                      onClick={() => setAdding(true)}
                    >
                      <Icon name="paste-doi" />
                      Add by DOI or PMID
                    </button>
                  </>
                }
              >
                Each paper you process becomes a dot here, and your links join them.
              </Empty>
              {adding && (
                <AddPopover
                  anchor={plus}
                  onClose={() => setAdding(false)}
                  onByHand={(id) => shell.go("inbox", { manual: manualFrom(id) })}
                />
              )}
            </>
          }
        />
      )}
    </>
  );
}

/** The focus is nowhere, or still in Home. */
const loose = () => {
  const at = document.activeElement;
  return !at || at === document.body || !!at.closest(".home");
};
