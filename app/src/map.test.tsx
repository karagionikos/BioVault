// @vitest-environment jsdom
// Step 1.7's interface: the map with its controls (C17–C20, S7, D169–D172, D194–D196, D210), Home over it
// (D145), and the panes beside it. The core is a small vault in memory, and the stage a pen that writes
// down what it draws.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { End, Placed, VaultMap } from "./bindings.gen";
import type { Shape } from "./map/paint";
import { categories, F, mapLink, P, row, vault } from "./map/vault.fake";

const core = vi.hoisted(() => {
  const listeners: Record<string, ((event: { payload: unknown }) => void)[]> = {};
  const never = () => new Promise<never>(() => {});
  // What a test doesn't ask about never answers.
  const mocks: Record<string, ReturnType<typeof vi.fn>> = {};
  const commands = new Proxy(mocks, {
    get: (all, name: string) => (all[name] ??= vi.fn(never)),
  });
  const events = new Proxy({} as Record<string, unknown>, {
    get: (_, name: string) => ({
      listen: (handler: (event: { payload: unknown }) => void) => {
        (listeners[name] ??= []).push(handler);
        return Promise.resolve(() => {
          listeners[name] = listeners[name].filter((h) => h !== handler);
        });
      },
    }),
  });
  const changed = () => listeners.vaultChanged?.forEach((f) => f({ payload: null }));
  return { commands, events, changed };
});
vi.mock("./bindings.gen", () => ({ commands: core.commands, events: core.events }));
vi.mock("./map/stage", () => import("./map/stage.fake"));

import App from "./App";
import { pencil, refuse } from "./map/stage.fake";
import { forgetMoment, holdMoment, playMoment } from "./state";

const { commands } = core;
let data: VaultMap;
const answer = (name: string, value: () => unknown) =>
  commands[name].mockImplementation(() => Promise.resolve(value()));

beforeEach(() => {
  vi.clearAllMocks();
  refuse.on = false;
  data = vault();
  answer("map", () => structuredClone(data));
  answer("categories", () => categories);
  answer("vault", () => data.papers.map((p) => p.row));
  answer("inbox", () => data.papers.map((p) => p.row).filter((r) => r.status === "Inbox"));
  answer("leads", () => []);
  answer("appState", () => ({
    vault_error: null,
    counts: { papers: data.papers.length, inbox: 1, last_saved: null },
    version: "0.8.0",
    name: null,
    setup: "Done",
  }));
  answer("settings", () => ({ email: "a", refused: [] }));
  answer("online", () => true);
  answer("recentSearches", () => []);
  answer("reading", () => ({ model: true, read: 3, total: 3 }));
  answer("showLeads", () => null);
  commands.savePlaces.mockImplementation((places: Placed[]) => {
    for (const { node, place } of places) {
      const at = [
        ...data.papers.map((p) => [p.row.id, p] as const),
        ...data.leads.map((l) => [l.id, l] as const),
      ].find(([id]) => id === node.id);
      if (at) at[1].place = place;
    }
    return Promise.resolve(null);
  });
  // jsdom lays nothing out: every box is the same thousand by six hundred.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 1000, 600),
  );
  // It has no stylesheet either, where a toast would be gone at once.
  document.documentElement.style.setProperty("--duration-toast", "5000ms");
  // Nor has it a canvas to blur Home's picture on, or to measure letters with.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.input;
  document.documentElement.removeAttribute("style");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const nav = (name: string) =>
  screen.getByText(name, { selector: ".sidebar-label" }).closest("button")!;
const picture = () => screen.getByRole("application", { name: /^Map of your vault/ });
const shapes = (kind: Shape) => pencil.picture.shapes.filter((s) => s.kind === kind);
/** Where things are drawn: the papers a and b, the Inbox's c, the lead. */
const at = {
  a: () => shapes("paper")[0].at,
  b: () => shapes("paper")[1].at,
  c: () => shapes("inbox")[0].at,
  l: () => shapes("lead")[0].at,
};
const mouse = (p: { x: number; y: number }, more = {}) => ({
  clientX: p.x,
  clientY: p.y,
  button: 0,
  pointerId: 1,
  ...more,
});
const click = (p: { x: number; y: number }) => {
  fireEvent.pointerDown(picture(), mouse(p));
  fireEvent.pointerUp(picture(), mouse(p));
};
const menuAt = (p: { x: number; y: number }) =>
  fireEvent.contextMenu(picture(), mouse(p, { button: 2 }));
const drag = (from: { x: number; y: number }, to: { x: number; y: number }, more = {}) => {
  fireEvent.pointerDown(picture(), mouse(from, more));
  fireEvent.pointerMove(picture(), mouse({ x: from.x + 10, y: from.y }, more));
  fireEvent.pointerMove(picture(), mouse(to, more));
};
/** The app, once its vault has answered. */
const launch = async () => {
  render(<App />);
  await screen.findByRole("navigation", { name: "BioVault" });
};
/** The app, with the map in front and drawn. */
const openMap = async () => {
  await launch();
  fireEvent.click(nav("Map"));
  await waitFor(() => expect(shapes("paper").length).toBe(2));
  await waitFor(() => expect(pencil.picture.labels.length).toBeGreaterThan(0));
};
const saved = () => commands.savePlaces.mock.calls.flatMap(([places]) => places as Placed[]);
const wait = (ms: number) => act(() => new Promise((done) => setTimeout(done, ms)));
/** The paper view answers too: each paper as the vault has it, and the link between a and b. */
const withPapers = () => {
  const end = (id: string): End => ({
    kind: "Paper",
    id,
    text: `Title of ${id}`,
    paper: id,
    number: null,
    authors: [],
    year: 2013,
    status: "Processed",
    retraction: "none",
    lead: null,
    resolved_by: null,
  });
  commands.paper.mockImplementation((id: string) => {
    const { row } = data.papers.find((p) => p.row.id === id)!;
    return Promise.resolve({
      id,
      record: {
        ...row,
        sources: ["PubMed"],
        abstract: "",
        abstract_parts: [],
        trial_ids: [],
        authors: [],
      },
      labels: row.labels,
      own: { study_type: null, species: null, peer_review: null, retraction: null },
      status: row.status,
      details_verified: true,
      saved_at: 0,
      deleted: false,
      back: false,
      read: null,
    });
  });
  answer("processing", () => ({ findings: [], categories: [] }));
  answer("suggestCategories", () => ({ shown: [], ignored: [] }));
  answer("attachments", () => []);
  answer("links", () => [
    { id: "ab", kind: "Supports", from: end("a"), to: end("b"), note: "", version: "1" },
  ]);
};
const opened = (title: string) =>
  waitFor(() => expect(document.querySelector(".paper-panel h2")?.textContent).toBe(title));
/** The core calls c processed, and says that the vault changed. */
const process = () => {
  data.papers[2].row.status = "Processed";
  return act(async () => core.changed());
};

describe("Home and the map (D102, D145)", () => {
  it("Home's picture is the map with no labels, out of reach", async () => {
    await launch();
    await waitFor(() => expect(shapes("paper").length).toBe(2));
    expect(pencil.picture.labels).toEqual([]);
    expect(document.querySelector(".map")!.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelector<HTMLElement>(".map")!.hidden).toBe(false);
  });
  it("a click on it opens the map, with the focus in the docked search", async () => {
    await launch();
    await waitFor(() => expect(shapes("paper").length).toBe(2));
    fireEvent.click(document.querySelector(".home")!);
    expect(nav("Map").getAttribute("aria-current")).toBe("page");
    expect(document.activeElement).toBe(
      document.querySelector('.map-dock input[aria-label="Search your vault"]'),
    );
  });
  it("back before the first move is over, the way back takes its own time", async () => {
    // Wide enough apart for a busy computer.
    document.documentElement.style.setProperty("--duration-slow", "900ms");
    await launch();
    await waitFor(() => expect(shapes("paper").length).toBe(2));
    fireEvent.click(nav("Map"));
    await wait(500);
    fireEvent.click(nav("Home"));
    await wait(500);
    expect(document.querySelector(".home.to-home")).toBeTruthy();
    await waitFor(() => expect(document.querySelector(".home.to-home")).toBeNull());
  });
  it("other pages have no map behind them", async () => {
    await openMap();
    fireEvent.click(nav("Inbox"));
    expect(document.querySelector<HTMLElement>(".map")!.hidden).toBe(true);
  });
});

describe("Esc closes the topmost thing, wherever the focus is (D140)", () => {
  const esc = () => fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  const add = async (how: string) => {
    fireEvent.click(await screen.findByRole("button", { name: "Add a paper" }));
    fireEvent.click(screen.getByRole("menuitem", { name: how }));
  };
  it("from the sidebar: the paper, then the list", async () => {
    withPapers();
    await openMap();
    fireEvent.click(nav("Vault"));
    fireEvent.click(await screen.findByText("Title of a", { selector: ".list-pane *" }));
    await opened("Title of a");
    nav("Vault").focus();
    esc();
    expect(document.querySelector(".paper-panel")).toBeNull();
    expect(document.querySelector(".list-pane")).toBeTruthy();
    nav("Vault").focus();
    esc();
    expect(document.querySelector(".list-pane")).toBeNull();
    expect(nav("Map").getAttribute("aria-current")).toBe("page");
  });
  it("a popover before the page, with the focus nowhere", async () => {
    withPapers();
    await openMap();
    click(at.b());
    await opened("Title of b");
    fireEvent.click(screen.getByRole("button", { name: "Map options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Filters…" }));
    const popover = await screen.findByRole("dialog", { name: "Filters" });
    (document.activeElement as HTMLElement).blur();
    esc();
    expect(popover.isConnected).toBe(false);
    expect(document.querySelector(".paper-panel")).toBeTruthy();
    (document.activeElement as HTMLElement).blur();
    esc();
    await waitFor(() => expect(document.querySelector(".paper-panel")).toBeNull());
  });
  it("a form asks first, and one left untouched on another page is out of it", async () => {
    withPapers();
    await launch();
    await add("Add by hand");
    const title = await screen.findByRole("textbox", { name: /^Title/ });
    fireEvent.change(title, { target: { value: "Typed" } });
    title.blur();
    esc();
    expect(await screen.findByRole("dialog", { name: "Discard this paper?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    fireEvent.change(title, { target: { value: "" } });
    fireEvent.click(nav("Vault"));
    fireEvent.click(await screen.findByText("Title of a", { selector: ".list-pane *" }));
    await opened("Title of a");
    esc();
    await waitFor(() => expect(document.querySelector(".list-view .paper-panel")).toBeNull());
  });
});

describe("a new vault's first papers", () => {
  it("saved on another page, are all framed when you first see the map", async () => {
    // What's hidden has no size, as in a browser.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      return this.closest("[hidden]") ? new DOMRect() : new DOMRect(0, 0, 1000, 600);
    });
    const full = vault();
    data = { ...vault(), papers: [], leads: [], findings: [], links: [] };
    await launch();
    await waitFor(() => expect(commands.map).toHaveBeenCalled());
    fireEvent.click(nav("Inbox"));
    for (const paper of full.papers) {
      data.papers.push(paper as never);
      await act(async () => core.changed());
    }
    fireEvent.click(nav("Map"));
    // a, b and c, around the middle and at a size to read.
    await waitFor(() => {
      expect(shapes("paper").length).toBe(2);
      const [a, b, c] = [at.a(), at.b(), at.c()];
      expect((a.x + b.x) / 2).toBeCloseTo(500, 0);
      expect((a.y + c.y) / 2).toBeCloseTo(300, 0);
      expect(b.x - a.x).toBeGreaterThanOrEqual(100);
    });
  });
});

describe("the dots' places (D73)", () => {
  it("a vault without any gets them all once, before it's drawn", async () => {
    data.papers.forEach((p) => (p.place = null));
    data.leads.forEach((l) => (l.place = null));
    await openMap();
    expect(commands.savePlaces).toHaveBeenCalledTimes(1);
    expect(saved().map(({ node }) => `${node.kind} ${node.id}`)).toEqual([
      "Paper a",
      "Paper b",
      "Lead l",
      "Paper c",
    ]);
  });
  it("a new paper gets its own, and nothing else is written", async () => {
    await openMap();
    expect(saved()).toEqual([]);
    const [fourth] = vault().papers;
    fourth.row.id = "d";
    fourth.place = null;
    data.papers.push(fourth as never);
    await act(async () => core.changed());
    await waitFor(() => expect(shapes("paper").length).toBe(3));
    expect(saved().map((p) => p.node.id)).toEqual(["d"]);
  });
  it("dragging one pins it where you let go; Esc puts it back", async () => {
    await openMap();
    const to = { x: at.b().x + 60, y: at.b().y + 40 };
    drag(at.b(), to);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(picture(), mouse(to));
    expect(saved()).toEqual([]);
    drag(at.b(), to);
    fireEvent.pointerUp(picture(), mouse(to));
    expect(saved()).toMatchObject([{ node: { kind: "Paper", id: "b" }, place: { pinned: true } }]);
  });
  it("Tidy up moves all but the pinned, and Ctrl Z puts them back", async () => {
    await openMap();
    act(() => picture().focus());
    fireEvent.keyDown(picture(), { key: "t" });
    await screen.findByText("Tidied up");
    const moved = saved();
    expect(moved.map((p) => p.node.id)).not.toContain("c");
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    await waitFor(() => expect(commands.savePlaces).toHaveBeenCalledTimes(2));
    const undone = Object.fromEntries(saved().map((p) => [p.node.id, p.place]));
    for (const { row, place } of vault().papers)
      if (undone[row.id]) expect(undone[row.id]).toEqual(place);
  });
  it("Tidy up leaves a dot you put down while it was laying out", async () => {
    await openMap();
    act(() => picture().focus());
    fireEvent.keyDown(picture(), { key: "t" });
    const to = { x: at.b().x + 60, y: at.b().y + 40 };
    drag(at.b(), to);
    fireEvent.pointerUp(picture(), mouse(to));
    const [put] = saved();
    expect(put).toMatchObject({ node: { id: "b" }, place: { pinned: true } });
    await screen.findByText("Tidied up");
    expect(data.papers.find((p) => p.row.id === "b")!.place).toEqual(put.place);
  });
  it("one you hold is pinned where you let go, also when the vault changed meanwhile", async () => {
    await openMap();
    const to = { x: at.b().x + 60, y: at.b().y + 40 };
    drag(at.b(), to);
    await act(async () => core.changed());
    fireEvent.pointerUp(picture(), mouse(to));
    const [{ place }] = saved();
    expect(place).toMatchObject({ pinned: true });
    expect(place).not.toMatchObject({ x: 100, y: 0 });
  });
  it("Undo after Tidy up leaves one you put down since", async () => {
    await openMap();
    act(() => picture().focus());
    fireEvent.keyDown(picture(), { key: "t" });
    await screen.findByText("Tidied up");
    await wait(700);
    const to = { x: at.b().x + 60, y: at.b().y + 40 };
    drag(at.b(), to);
    fireEvent.pointerUp(picture(), mouse(to));
    const put = saved().at(-1)!;
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    await waitFor(() => expect(commands.savePlaces).toHaveBeenCalledTimes(3));
    expect(data.papers[0].place).toEqual(vault().papers[0].place);
    expect(data.papers[1].place).toEqual(put.place);
  });
  it("says so when they can't be saved", async () => {
    await openMap();
    commands.savePlaces.mockRejectedValue("damaged");
    drag(at.b(), { x: at.b().x + 60, y: at.b().y });
    fireEvent.pointerUp(picture(), mouse({ x: at.b().x + 60, y: at.b().y }));
    expect(await screen.findByText(/^Couldn't save where your dots are/)).toBeTruthy();
  });
});

describe("opening and focus mode (D33, D93)", () => {
  it("a click opens the paper beside the map, and Esc closes it onto the map", async () => {
    await openMap();
    click(at.b());
    await waitFor(() => expect(document.querySelector(".paper-panel")).toBeTruthy());
    expect(commands.paper).toHaveBeenCalledWith("b");
    await waitFor(() => expect(shapes("halo").length).toBe(1));
    fireEvent.keyDown(document.querySelector(".paper-panel")!, { key: "Escape" });
    await waitFor(() => expect(document.querySelector(".paper-panel")).toBeNull());
    expect(document.activeElement).toBe(picture());
    // Nothing of the map's is left to close: it stays.
    fireEvent.keyDown(picture(), { key: "Escape" });
    expect(nav("Map").getAttribute("aria-current")).toBe("page");
  });
  it("a click on the ground closes nothing", async () => {
    await openMap();
    click(at.b());
    await waitFor(() => expect(document.querySelector(".paper-panel")).toBeTruthy());
    click({ x: 5, y: 5 });
    expect(document.querySelector(".paper-panel")).toBeTruthy();
  });
});

describe("following a link in the paper view (D33, D200)", () => {
  const follow = async () => {
    const panel = document.querySelector<HTMLElement>(".paper-panel")!;
    fireEvent.click(await within(panel).findByRole("row", { name: /Title of b/ }));
    await opened("Title of b");
  };
  it("then the dot you came from: its paper opens again", async () => {
    withPapers();
    await openMap();
    click(at.a());
    await opened("Title of a");
    await wait(400);
    await follow();
    await wait(400);
    click(at.a());
    await opened("Title of a");
    expect(screen.queryByRole("button", { name: /^Back to/ })).toBeNull();
  });
  it("then its row in the list: the same", async () => {
    withPapers();
    await launch();
    fireEvent.click(nav("Vault"));
    const row = await screen.findByRole("row", { name: /Title of a/ });
    fireEvent.click(row);
    await opened("Title of a");
    await follow();
    fireEvent.click(row);
    await opened("Title of a");
  });
});

describe("a paper you process (D93, D136, D230)", () => {
  afterEach(() => forgetMoment("c"));
  /** c, unlinked and not pinned, far from the rest. */
  const far = () => {
    withPapers();
    data.papers[2].place = { x: -300, y: 300, pinned: false };
  };
  const link = (from: VaultMap["links"][number]["from"]) => {
    data.links.push(mapLink("cb", from, P("b")));
    return act(async () => core.changed());
  };
  const apart = () => {
    const [b, c] = [data.papers[1].place!, data.papers[2].place!];
    return Math.hypot(b.x - c.x, b.y - c.y);
  };
  const inInbox = async () => {
    await launch();
    fireEvent.click(nav("Inbox"));
    fireEvent.click(await screen.findByRole("row", { name: /Title of c/ }));
    await opened("Title of c");
  };
  it("See it on the map shows it once, and coming back leaves the map as you left it", async () => {
    withPapers();
    await inInbox();
    await process();
    fireEvent.click(await screen.findByRole("button", { name: "See it on the map" }));
    await waitFor(() => expect(shapes("paper").length).toBe(3));
    const c = () => shapes("paper")[2].at;
    await waitFor(() => expect(c()).toMatchObject({ x: 500, y: 300 }));
    await wait(800);
    drag({ x: 5, y: 5 }, { x: 305, y: 205 });
    fireEvent.pointerUp(picture(), mouse({ x: 305, y: 205 }));
    await waitFor(() => expect(c().x).toBeGreaterThan(600));
    const left = { ...c() };
    fireEvent.click(nav("Find papers"));
    fireEvent.click(nav("Map"));
    await wait(500);
    expect(c()).toEqual(left);
    expect(shapes("inbox").length).toBe(0);
  });
  it("on the map: beside its links once you leave it, never while it's open", async () => {
    far();
    await openMap();
    click(at.c());
    await opened("Title of c");
    await process();
    await link(P("c"));
    await wait(900);
    expect(saved()).toEqual([]);
    fireEvent.keyDown(document.querySelector(".paper-panel")!, { key: "Escape" });
    await waitFor(() => expect(apart()).toBeLessThan(60), { timeout: 2000 });
  });
  it("nor while it's open at one of its findings", async () => {
    far();
    data.findings.push({ id: "g", paper: "c", number: 1, text: "Longer", notes: [] });
    await openMap();
    click(shapes("finding")[1].at);
    await opened("Title of c");
    await process();
    await link(F("g"));
    await wait(900);
    expect(saved()).toEqual([]);
  });
  it("in the Inbox, where nobody sees the map: at once, and again with a link you add", async () => {
    far();
    await inInbox();
    await process();
    await waitFor(() => expect(saved().map((p) => p.node.id)).toContain("c"));
    expect(apart()).toBeGreaterThan(60);
    await link(P("c"));
    await waitFor(() => expect(apart()).toBeLessThan(60));
  });
  it("beside one you pinned: where that one is", async () => {
    far();
    data.papers[2].place!.pinned = true;
    const d = row("d", { status: "Inbox", categories: [], findings: 0 });
    data.papers.push({ row: d, place: { x: 300, y: -300, pinned: false } } as never);
    await inInbox();
    data.papers[3].row.status = "Processed";
    data.links.push(mapLink("cd", P("c"), P("d")));
    await process();
    await waitFor(() => expect(saved().map((p) => p.node.id)).toEqual(["d"]));
    const { x, y } = data.papers[3].place!;
    expect(Math.hypot(x + 300, y - 300)).toBeLessThan(60);
  });
  it("fills once you've stopped typing, also when nothing else changes by then", async () => {
    await openMap();
    act(() => holdMoment("c", true));
    await process();
    await wait(100);
    expect(shapes("inbox").length).toBe(1);
    act(() => playMoment("c"));
    await waitFor(() => expect(shapes("paper").length).toBe(3));
  });
});

describe("by keyboard alone (D171)", () => {
  const focus = () => {
    document.documentElement.dataset.input = "keyboard";
    act(() => picture().focus());
  };
  it("one Tab stop: the arrows go from paper to paper and say each one, Enter opens", async () => {
    await openMap();
    focus();
    const said = () => document.querySelector("#map-said")!.textContent;
    expect(said()).toMatch(/^Paper, /);
    fireEvent.keyDown(picture(), { key: "ArrowLeft" });
    fireEvent.keyDown(picture(), { key: "ArrowLeft" });
    expect(said()).toBe("Paper, processed: Title of a, 2013, 1 link");
    fireEvent.keyDown(picture(), { key: "ArrowDown" });
    expect(said()).toBe("Paper, Inbox: Title of c, 2013, 0 links");
    await waitFor(() => expect(pencil.picture.rings).toContain("focus"));
    fireEvent.keyDown(picture(), { key: "Enter" });
    expect(commands.paper).toHaveBeenCalledWith("c");
  });
  it("Shift F10 has the dot's menu, and Esc goes back to the map", async () => {
    await openMap();
    focus();
    fireEvent.keyDown(picture(), { key: "F10", shiftKey: true });
    const items = screen.getAllByRole("menuitem").map((i) => i.textContent);
    expect(items).toEqual(["OpenEnter", "Link to…", "Pin"]);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(picture());
  });
  it("a paper with no title is Untitled here too", async () => {
    data.papers.forEach((p) => (p.row.title = ""));
    await openMap();
    focus();
    expect(document.querySelector("#map-said")!.textContent).toMatch(/: Untitled, 2013, /);
  });
  it("a key puts away what the pointer had brought up", async () => {
    await openMap();
    fireEvent.pointerMove(picture(), mouse(at.b()));
    await waitFor(() => expect(document.querySelector(".hover-card")).toBeTruthy());
    focus();
    fireEvent.keyDown(picture(), { key: "ArrowLeft" });
    expect(document.querySelector(".hover-card")).toBeNull();
  });
  it("a lead you're still writing has only the ground's menu", async () => {
    await openMap();
    menuAt({ x: 700, y: 500 });
    fireEvent.click(screen.getByRole("menuitem", { name: "New lead here" }));
    await waitFor(() => expect(shapes("lead").length).toBe(2));
    focus();
    expect(document.querySelector("#map-said")!.textContent).toBe("New lead");
    fireEvent.keyDown(picture(), { key: "F10", shiftKey: true });
    expect(screen.queryByRole("menuitem", { name: "Pin" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: /^Tidy up/ })).toBeTruthy();
  });
  it("F and T are the map's only when no list or field has the focus", async () => {
    await openMap();
    const dock = document.querySelector<HTMLInputElement>(".map-dock input")!;
    act(() => dock.focus());
    fireEvent.keyDown(dock, { key: "t" });
    expect(screen.queryByText("Tidied up")).toBeNull();
    fireEvent.keyDown(document.body, { key: "?" });
    const list = await screen.findByRole("tabpanel", { name: "Keyboard shortcuts" });
    expect(within(list).getByText("Tidy up")).toBeTruthy();
  });
});

describe("links on the map (D172, D199)", () => {
  const between = () => ({ x: (at.a().x + at.b().x) / 2, y: at.a().y });
  const oneLink = (note: string) =>
    answer("links", () => [
      {
        id: "ab",
        kind: "Supports",
        from: { kind: "Paper", id: "a", text: "Title of a", retraction: "none", authors: [] },
        to: { kind: "Paper", id: "b", text: "Title of b", retraction: "none", authors: [] },
        note,
      },
    ]);
  it("shows your note as you just changed it, also when the type stays", async () => {
    oneLink("Same dose");
    answer("changeLink", () => null);
    await openMap();
    click(between());
    fireEvent.click(await screen.findByRole("button", { name: "Change type" }));
    const picker = await screen.findByRole("dialog", { name: "Change type" });
    fireEvent.change(within(picker).getByRole("textbox"), { target: { value: "Twice the dose" } });
    oneLink("Twice the dose");
    fireEvent.click(within(picker).getByRole("button", { name: "Save" }));
    await screen.findByRole("dialog", { name: "Link: Supports" });
    expect(screen.getByText("Twice the dose")).toBeTruthy();
  });
  it("zooming with the wheel closes it, and its line rests", async () => {
    oneLink("");
    await openMap();
    click(between());
    await screen.findByRole("dialog", { name: "Link: Supports" });
    fireEvent.wheel(picture(), { deltaY: 100 });
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(pencil.picture.lines.some((l) => l.active)).toBe(false));
  });
  it("stays inside what you see of the map, 8 from the point", async () => {
    oneLink("");
    await openMap();
    const line = between();
    const root = document.documentElement.style;
    root.setProperty("--space-1", "4px");
    root.setProperty("--space-2", "8px");
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(280);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(200);
    // A paper view covers the map from 500 on.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      if (this.matches(".map-over")) return new DOMRect(0, 0, 500, 600);
      return this.matches(".map-point")
        ? new DOMRect(480, 300, 0, 0)
        : new DOMRect(0, 0, 1000, 600);
    });
    click(line);
    const popover = await screen.findByRole("dialog", { name: "Link: Supports" });
    expect([popover.style.left, popover.style.top]).toEqual(["212px", "308px"]);
  });
  it("a line opens what it says", async () => {
    answer("links", () => [
      {
        id: "ab",
        kind: "Supports",
        from: { kind: "Paper", id: "a", text: "Title of a", retraction: "none" },
        to: { kind: "Paper", id: "b", text: "Title of b", retraction: "retracted" },
        note: "Same dose",
      },
    ]);
    await openMap();
    click(between());
    const popover = await screen.findByRole("dialog", { name: "Link: Supports" });
    expect(within(popover).getByText("Same dose")).toBeTruthy();
    expect(within(popover).getByText("Retracted")).toBeTruthy();
    fireEvent.click(within(popover).getByText("Title of b"));
    expect(commands.paper).toHaveBeenCalledWith("b");
  });
  it("Shift and a drag from one dot to another asks for the type; to nowhere, nothing", async () => {
    await openMap();
    const shift = { shiftKey: true };
    drag(at.a(), { x: 5, y: 5 }, shift);
    fireEvent.pointerUp(picture(), mouse({ x: 5, y: 5 }, shift));
    expect(screen.queryByRole("dialog")).toBeNull();
    drag(at.a(), at.c(), shift);
    fireEvent.pointerUp(picture(), mouse(at.c(), shift));
    const popover = await screen.findByRole("dialog");
    fireEvent.click(within(popover).getByText("Contradicts"));
    fireEvent.click(within(popover).getByRole("button", { name: "Link" }));
    await waitFor(() => expect(commands.createLink).toHaveBeenCalled());
    expect(commands.createLink.mock.calls[0].slice(0, 3)).toEqual([
      { kind: "Paper", id: "a" },
      { kind: "Paper", id: "c" },
      "Contradicts",
    ]);
    // Nothing moved.
    expect(saved()).toEqual([]);
  });
});

describe("the menus (C20, D210)", () => {
  it("a dot's pins it and lets it go", async () => {
    await openMap();
    menuAt(at.c());
    fireEvent.click(screen.getByRole("menuitem", { name: "Unpin" }));
    expect(saved()).toMatchObject([{ node: { id: "c" }, place: { x: 0, y: 100, pinned: false } }]);
  });
  it("the ground's starts a lead there, pinned where you clicked", async () => {
    answer("createLead", () => "new");
    await openMap();
    menuAt({ x: 700, y: 500 });
    fireEvent.click(screen.getByRole("menuitem", { name: "New lead here" }));
    await waitFor(() => expect(shapes("lead").length).toBe(2));
    // A claim with no words is no lead yet.
    expect(commands.createLead).not.toHaveBeenCalled();
    expect(saved()).toEqual([]);
  });
  it("the Leads layer hides them, and is kept", async () => {
    await openMap();
    fireEvent.click(screen.getByRole("button", { name: "Map options" }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Leads" }));
    await waitFor(() => expect(shapes("lead")).toEqual([]));
    expect(commands.showLeads).toHaveBeenCalledWith(false);
  });
});

describe("search and filters (D195)", () => {
  const dim = () => Math.min(...pencil.picture.shapes.map((s) => s.alpha));
  it("the docked search leaves its matches bright and counts them; Enter lists them", async () => {
    answer("searchVault", () => ({
      hits: [{ paper: data.papers[1].row, lead: null, title: [], matched: "Title", snippet: [] }],
      matches: ["b"],
      more: false,
    }));
    await openMap();
    const dock = document.querySelector<HTMLInputElement>(".map-dock input")!;
    fireEvent.change(dock, { target: { value: "title" } });
    expect(await screen.findByText("1 match")).toBeTruthy();
    await waitFor(() => expect(dim()).toBeLessThan(0.5));
    fireEvent.submit(dock.form!);
    expect(nav("Vault").getAttribute("aria-current")).toBe("page");
    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(1));
    expect(document.querySelector<HTMLInputElement>(".list-pane input")!.value).toBe("title");
  });
  it("the docked bar steps aside while a list pane is open, and / goes to the pane's field (D263)", async () => {
    await openMap();
    const dock = () => document.querySelector<HTMLElement>(".map-dock")!;
    expect(dock().hidden).toBe(false);
    fireEvent.click(nav("Vault"));
    await screen.findAllByRole("row");
    expect(dock().hidden).toBe(true);
    fireEvent.keyDown(document.body, { key: "/" });
    expect(document.activeElement).toBe(document.querySelector(".pane-search input"));
    fireEvent.click(nav("Map"));
    expect(dock().hidden).toBe(false);
  });
  it("lights and counts every match, also those past the most a list shows", async () => {
    answer("searchVault", () => ({
      hits: [{ paper: data.papers[1].row, lead: null, title: [], matched: "Title", snippet: [] }],
      matches: ["b", "c", "l"],
      more: true,
    }));
    await openMap();
    const dock = document.querySelector<HTMLInputElement>(".map-dock input")!;
    fireEvent.change(dock, { target: { value: "title" } });
    expect(await screen.findByText("3 matches")).toBeTruthy();
    await waitFor(() => expect(shapes("paper")[0].alpha).toBeLessThan(0.5));
    expect(shapes("paper")[1].alpha).toBe(1);
    expect(shapes("inbox")[0].alpha).toBe(1);
    // A filter narrows them all too; a lead has no labels, so it leaves.
    fireEvent.click(screen.getByRole("button", { name: "Map options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Filters…" }));
    fireEvent.click(await screen.findByRole("radio", { name: "Inbox" }));
    expect(await screen.findByText("1 match")).toBeTruthy();
  });
  it("one set of filters for the map and the Vault pane, and Home starts afresh", async () => {
    await openMap();
    fireEvent.click(screen.getByRole("button", { name: "Map options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Filters…" }));
    fireEvent.click(await screen.findByRole("radio", { name: "Inbox" }));
    expect(screen.getByRole("button", { name: "Filters · 1" })).toBeTruthy();
    await waitFor(() => expect(dim()).toBeLessThan(0.5));
    fireEvent.click(nav("Vault"));
    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(1));
    fireEvent.click(nav("Home"));
    fireEvent.click(nav("Map"));
    expect(screen.queryByRole("button", { name: /^Filters · / })).toBeNull();
  });
});

describe("the edges (D196)", () => {
  it("an empty vault: how it grows, and no controls", async () => {
    data = { ...vault(), papers: [], leads: [], findings: [], links: [] };
    await launch();
    fireEvent.click(nav("Map"));
    expect(await screen.findByText("Your map grows as you process papers")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Map options" })).toBeNull();
    expect(document.querySelector(".map-dock")).toBeNull();
  });
  it("no WebGL: says so, and the Vault still works", async () => {
    refuse.on = true;
    await launch();
    fireEvent.click(nav("Map"));
    expect(await screen.findByText(/^The map needs WebGL/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open the Vault" }));
    expect(await screen.findAllByRole("row")).toHaveLength(3);
  });
  it("draws again once a sleeping graphics card is back", async () => {
    await openMap();
    // At rest first: nothing else has a picture to draw.
    await new Promise((rested) => setTimeout(rested, 300));
    const { pictures } = pencil;
    document.querySelector(".map-picture canvas")!.dispatchEvent(new Event("webglcontextrestored"));
    await waitFor(() => expect(pencil.pictures).toBeGreaterThan(pictures));
  });
  it("a vault that can't be read: Retry", async () => {
    commands.map.mockRejectedValueOnce("damaged");
    await launch();
    fireEvent.click(nav("Map"));
    expect(await screen.findByText("Couldn't load your map")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(shapes("paper").length).toBe(2));
    expect(screen.queryByText("Couldn't load your map")).toBeNull();
  });
});
