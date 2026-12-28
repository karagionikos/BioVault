// @vitest-environment jsdom
// The interface's behaviour (docs/09 § UI): the grid's keys (D156), the manual form (D147),
// the paper view in 1.3 (D150, D157) and the Esc order (D140). The core is
// mocked: these test what the interface does with its answers.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createRef, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => {
  // Every listener a component registers, by event, so a test can send an event.
  const listeners: Record<string, ((event: { payload: unknown }) => void)[]> = {};
  const on = (name: string) => ({
    listen: (handler: (event: { payload: unknown }) => void) => {
      (listeners[name] ??= []).push(handler);
      return Promise.resolve(() => {
        listeners[name] = listeners[name].filter((h) => h !== handler);
      });
    },
  });
  return {
    listeners,
    send: (name: string, payload: unknown) => listeners[name]?.forEach((h) => h({ payload })),
    commands: {
      appState: vi.fn(),
      online: vi.fn(),
      paper: vi.fn(),
      settings: vi.fn(),
      addManual: vi.fn(),
      editManual: vi.fn(),
      deletePaper: vi.fn(() => Promise.resolve(null)),
      refreshDetails: vi.fn(() => Promise.resolve(null)),
      setLabel: vi.fn(() => Promise.resolve(null)),
      openLink: vi.fn(() => Promise.resolve(null)),
      restorePaper: vi.fn(() => Promise.resolve(null)),
      recognize: vi.fn(),
      addByIdentifier: vi.fn(),
      search: vi.fn(),
      check: vi.fn(),
      joinResult: vi.fn(() => Promise.resolve(null)),
      saveResult: vi.fn(),
      searchMore: vi.fn(() => Promise.resolve(null)),
      recentSearches: vi.fn(() => Promise.resolve([])),
      inbox: vi.fn(),
      // The map has tests of its own (map.test.tsx): here it never answers.
      map: vi.fn(() => new Promise<never>(() => {})),
      vault: vi.fn(() => Promise.resolve([])),
      processing: vi.fn(() => Promise.resolve({ findings: [], categories: [] })),
      categories: vi.fn(() => Promise.resolve([])),
      suggestCategories: vi.fn(() => Promise.resolve({ shown: [], ignored: [] })),
      leads: vi.fn((): Promise<unknown> => Promise.resolve([])),
      related: vi.fn((): Promise<unknown> => Promise.resolve([])),
      ignoreRelated: vi.fn(() => Promise.resolve(null)),
      searchVault: vi.fn((): Promise<unknown> =>
        Promise.resolve({ hits: [], matches: [], more: false }),
      ),
      links: vi.fn((): Promise<unknown> => Promise.resolve([])),
      attachments: vi.fn((): Promise<unknown> => Promise.resolve([])),
      attachLink: vi.fn(() => Promise.resolve(null)),
    },
    events: {
      vaultChanged: on("vaultChanged"),
      detailsEvent: on("detailsEvent"),
      searchEvent: on("searchEvent"),
      lookupEvent: on("lookupEvent"),
      exportEvent: on("exportEvent"),
      importEvent: on("importEvent"),
    },
  };
});
vi.mock("./bindings.gen", () => core);
vi.mock("./map/stage", () => import("./map/stage.fake"));

import App from "./App";
import { savedToast } from "./adder";
import { AddPopover, SearchBox } from "./adding";
import type { Paper, PaperRow, SourceRecord } from "./bindings.gen";
import { Dialog, MenuButton, Tip } from "./components/overlays";
import { PaperGrid, type Row } from "./components/PaperList";
import { PaperView } from "./components/PaperView";
import { PanelLabels } from "./components/badges";
import { FindPapers } from "./pages/FindPapers";
import { Home } from "./pages/Home";
import { Inbox } from "./pages/Inbox";
import { ManualForm } from "./pages/ManualForm";
import { ShellContext, type Shell } from "./state";

const shell: Shell = {
  toast: vi.fn(),
  go: vi.fn(),
  openSettings: vi.fn(),
  online: true,
  reportOffline: vi.fn(),
  emailSaved: true,
};
const withShell = (ui: ReactNode) =>
  render(<ShellContext.Provider value={shell}>{ui}</ShellContext.Provider>);
const labels = {
  study_type: "rct",
  species: "human",
  peer_review: "peer_reviewed",
  retraction: "none",
} as const;

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("paper lists are grids (D156)", () => {
  const rows: Row[] = ["First", "Second", "Third"].map((title) => ({
    key: title,
    title,
    authors: [],
    labels,
    actions: <button type="button">More</button>,
  }));

  it("↑ ↓ move between papers, → and ← reach the row's actions and back, Enter opens", () => {
    const open = vi.fn();
    withShell(
      <PaperGrid
        label="Inbox"
        rows={rows}
        selected={null}
        panelOpen={false}
        onSelect={vi.fn()}
        onOpen={open}
      />,
    );
    const all = screen.getAllByRole("row");
    expect(all.map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    all[0].focus();
    fireEvent.keyDown(all[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(all[1]);
    fireEvent.keyDown(all[1], { key: "ArrowRight" });
    expect(document.activeElement?.textContent).toBe("More");
    expect(all[1].contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(all[1]);
    fireEvent.keyDown(all[1], { key: "End" });
    expect(document.activeElement).toBe(all[2]);
    fireEvent.keyDown(all[2], { key: "Enter" });
    expect(open).toHaveBeenCalledWith(2, "enter");
  });

  it("a cut row has its title and authors line whole in a tooltip; one that fits has none (D269)", async () => {
    const cut = { title: "A long title", authors: ["Elisa Ferracioli-Oda"], year: 2013 };
    withShell(
      <PaperGrid
        label="Inbox"
        rows={[{ ...rows[0], ...cut }, rows[1]]}
        selected={null}
        panelOpen={false}
        onSelect={vi.fn()}
        onOpen={vi.fn()}
      />,
    );
    expect(document.querySelector("[title]")).toBeNull();
    const title = screen.getByText("A long title");
    Object.defineProperty(title, "scrollHeight", { value: 66 });
    fireEvent.pointerOver(title);
    const tip = await screen.findByRole("tooltip", { hidden: true });
    expect([...tip.querySelectorAll(".tip-line")].map((l) => l.textContent)).toEqual([
      "A long title",
      "Ferracioli-Oda E · 2013",
    ]);
    // Esc closes it before anything else.
    const page = vi.fn();
    window.addEventListener("keydown", (e) => page(e.defaultPrevented), { once: true });
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(page).toHaveBeenCalledWith(true);
    expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
    fireEvent.pointerOver(screen.getByText("Second"));
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
  });

  it("with the paper view open, ↑ ↓ swap it and focus stays in the list", () => {
    const select = vi.fn();
    withShell(
      <PaperGrid
        label="Results"
        rows={rows}
        selected={0}
        panelOpen
        onSelect={select}
        onOpen={vi.fn()}
      />,
    );
    const all = screen.getAllByRole("row");
    all[0].focus();
    fireEvent.keyDown(all[0], { key: "ArrowDown" });
    expect(select).toHaveBeenCalledWith(1);
    expect(document.activeElement).toBe(all[1]);
  });
});

describe("the manual form (D147)", () => {
  it("checks on Save, moves focus to the first field that needs a look, and clears errors as you type", async () => {
    core.commands.addManual.mockResolvedValue({
      id: null,
      errors: [
        { field: "Title", message: "Add the paper's title." },
        { field: "Year", message: "Use four digits, like 2013." },
      ],
    });
    withShell(<ManualForm start={{}} onSaved={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "13" } });
    fireEvent.click(screen.getByRole("button", { name: "Save to Inbox" }));
    await screen.findByText("2 fields need a look.");
    expect(document.activeElement?.id).toBe("manual-Title");
    expect(screen.getByText("Add the paper's title.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: "A paper" } });
    expect(screen.queryByText("Add the paper's title.")).toBeNull();
    expect(screen.getByText("Use four digits, like 2013.")).toBeTruthy();
  });

  it("a double click saves once, and a save that failed can be tried again", async () => {
    core.commands.addManual.mockRejectedValueOnce("database is locked");
    const saved = vi.fn();
    withShell(<ManualForm start={{ title: "A paper" }} onSaved={saved} onCancel={vi.fn()} />);
    const save = screen.getByRole("button", { name: "Save to Inbox" });
    await act(async () => void fireEvent.click(save));
    core.commands.addManual.mockResolvedValue({ id: "p1", existing: true, errors: [] });
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(saved).toHaveBeenCalledWith("p1", true));
    expect(core.commands.addManual).toHaveBeenCalledTimes(2);
  });

  it("asks before leaving with anything typed", async () => {
    const cancel = vi.fn();
    withShell(<ManualForm start={{}} onSaved={vi.fn()} onCancel={cancel} />);
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: "Half typed" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    const dialog = await screen.findByRole("dialog", { name: "Discard this paper?" });
    expect(document.activeElement?.textContent).toBe("Keep editing"); // the safe choice (D266)
    fireEvent.click(dialog.querySelector(".destructive")!);
    await waitFor(() => expect(cancel).toHaveBeenCalled());
  });
});

describe("the paper view in 1.3 (D150, D157)", () => {
  const paper = (patch: Partial<Paper["record"]> = {}): Paper => ({
    id: "p1",
    record: {
      sources: ["PubMed"],
      doi: "10.1/x",
      pmid: "1",
      pmcid: null,
      openalex_id: null,
      title: "A paper",
      abstract: "",
      abstract_parts: [
        { label: "BACKGROUND", text: "Why." },
        { label: "RESULTS", text: "What." },
      ],
      authors: ["Ann One", "Bo Two", "Cy Three", "Di Four", "Ed Five", "Flo Six"].map((name) => ({
        name,
        orcid: null,
      })),
      journal: null,
      year: 2013,
      pub_date: null,
      pub_types: [],
      mesh_terms: [],
      openalex_topics: [],
      referenced_works: [],
      trial_ids: ["NCT01234567", "ISRCTN12861060", "DRKS00012345", "2004-000123-45"],
      best_oa_url: null,
      oa_checked_at: Date.UTC(2026, 11, 3),
      url: null,
      preprint: false,
      notices: [],
      likely: [],
      labels,
      ...patch,
    },
    labels,
    own: { study_type: null, species: null, peer_review: null, retraction: null },
    status: "Inbox",
    details_verified: true,
    saved_at: Date.UTC(2026, 11, 3),
    deleted: false,
    back: false,
    read: { kind: "Publisher", url: "https://doi.org/10.1/x" },
  });

  it("shows its parts in order, each identifier copying its value", async () => {
    core.commands.paper.mockResolvedValue(paper());
    const write = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clipboard: { writeText: write } });
    withShell(<PaperView target={{ kind: "paper", id: "p1" }} focusKey={1} onClose={vi.fn()} />);
    const title = await screen.findByRole("heading", { level: 2, name: "A paper" });
    expect(screen.getByText("One A, Two B, Three C … Six F")).toBeTruthy();
    expect(screen.getByRole("button", { name: "6 authors" })).toBeTruthy();
    expect(screen.getByText("2013")).toBeTruthy(); // no journal: no stray "·"
    expect(screen.getByRole("heading", { level: 4, name: "Background" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "Abstract" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Read at publisher" })).toBeTruthy();
    expect(screen.getByText("No free copy found · Unpaywall, checked 3 Dec 2026")).toBeTruthy();
    expect(screen.getByText("and 1 more")).toBeTruthy(); // three trial chips first
    fireEvent.click(screen.getByRole("button", { name: "Copy doi:10.1/x" }));
    expect(write).toHaveBeenCalledWith("10.1/x");
    expect(shell.toast).toHaveBeenCalledWith(expect.objectContaining({ text: "Copied the DOI" }));
    expect(title).toBeTruthy();
  });

  it("one that can't be read says so, with Retry; it isn't an empty panel (D258)", async () => {
    core.commands.paper.mockRejectedValueOnce("damaged");
    withShell(<PaperView target={{ kind: "paper", id: "p1" }} focusKey={0} onClose={() => {}} />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Couldn't open this paperNothing in it is lost.Retry");
    expect(screen.getByRole("button", { name: "Close the paper view" })).toBeTruthy();
    core.commands.paper.mockResolvedValue(paper());
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("heading", { level: 2 })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("names a retracted paper in its banner and links the publisher", async () => {
    const retracted = { ...labels, retraction: "retracted" } as const;
    core.commands.paper.mockResolvedValue({ ...paper({ labels: retracted }), labels: retracted });
    withShell(<PaperView target={{ kind: "paper", id: "p1" }} focusKey={0} onClose={vi.fn()} />);
    const banner = await screen.findByRole("region", { name: "Retraction" });
    expect(banner.textContent).toContain("A source BioVault checks lists this paper as retracted.");
    fireEvent.click(screen.getByRole("button", { name: "Open the publisher's page" }));
    expect(core.commands.openLink).toHaveBeenCalledWith("https://doi.org/10.1/x");
  });
});

describe("labels in the paper view (D144, D178)", () => {
  it("what kind of study first; a retraction, a concern or a correction before it (D261)", () => {
    const order = (retraction: "none" | "retracted" | "correction") => {
      const { container, unmount } = render(
        <PanelLabels shown={{ ...labels, retraction }} sources={labels} />,
      );
      const words = [...container.querySelectorAll(".badge")].map((b) => b.textContent);
      unmount();
      return words;
    };
    const rest = ["Randomized trial", "Human", "Peer-reviewed"];
    expect(order("none")).toEqual([...rest, "No retraction or correction", "Sample size n/a"]);
    expect(order("retracted")).toEqual(["Retracted", ...rest, "Sample size n/a"]);
    expect(order("correction")[0]).toBe("Correction issued");
  });

  it("choosing the sources' own value goes back to it, so nothing is marked edited", () => {
    const onSet = vi.fn();
    const shown = { ...labels, study_type: "review" } as const;
    render(
      <PanelLabels
        shown={shown}
        sources={labels}
        own={{ study_type: { value: "review", at: Date.UTC(2026, 11, 6) } } as never}
        onSet={onSet}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    // The menu opens with where the label comes from at its top, not as a tooltip.
    expect(screen.getByText(/The sources say Randomized trial/)).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Randomized trial" }));
    expect(onSet).toHaveBeenCalledWith("StudyType", null);
  });
});

describe("Esc closes the topmost thing first (D140)", () => {
  it("a menu takes Esc before the page, and gives focus back to its button", () => {
    const page = vi.fn();
    render(
      <div onKeyDown={(e) => e.key === "Escape" && !e.defaultPrevented && page()}>
        <MenuButton label="More" icon="more" items={[{ label: "Delete", onSelect: vi.fn() }]} />
      </div>,
    );
    const button = screen.getByRole("button", { name: "More" });
    fireEvent.click(button);
    const item = screen.getByRole("menuitem", { name: "Delete" });
    expect(document.activeElement).toBe(item);
    fireEvent.keyDown(item, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(page).not.toHaveBeenCalled();
    // Focus back on the button shows its tooltip, which takes the next Esc; then the page's.
    fireEvent.keyDown(button, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    if (!page.mock.calls.length) fireEvent.keyDown(button, { key: "Escape" });
    expect(page).toHaveBeenCalledTimes(1);
  });

  it("a press beside a dialog's controls leaves the focus in it, so Esc still closes it (D219)", () => {
    const { container } = render(
      <Dialog title="Discard?" onCancel={() => {}} footer={<button type="button">Cancel</button>}>
        Words
      </Dialog>,
    );
    expect(fireEvent.mouseDown(container.querySelector(".scrim")!)).toBe(false);
    // On its words, the dialog or its heading takes it; Shift Tab from there stays inside.
    const dialog = screen.getByRole("dialog");
    for (const at of [dialog, screen.getByRole("heading", { name: "Discard?" })]) {
      at.focus();
      expect(document.activeElement).toBe(at);
      fireEvent.keyDown(at, { key: "Tab", shiftKey: true });
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
    }
  });

  it("a menu's arrows move through its items, and choosing one gives focus back first (Menu)", () => {
    const chosen: string[] = [];
    const item = (label: string) => ({
      label,
      onSelect: () => chosen.push(`${label}, from ${document.activeElement?.textContent}`),
    });
    withShell(<MenuButton label="More" text="More" items={["One", "Two", "Three"].map(item)} />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    const at = () => document.activeElement?.textContent;
    expect(at()).toBe("One");
    press("ArrowDown");
    expect(at()).toBe("Two");
    press("End");
    expect(at()).toBe("Three");
    press("ArrowDown");
    expect(at()).toBe("One");
    // A letter goes to the next item that starts with it, round and round.
    press("t");
    expect(at()).toBe("Two");
    press("T");
    expect(at()).toBe("Three");
    press("t");
    expect(at()).toBe("Two");
    press("o");
    expect(at()).toBe("One");
    fireEvent.click(document.activeElement!);
    expect(chosen).toEqual(["One, from More"]);
    expect(at()).toBe("More");
  });

  it("once a tooltip has shown the next takes its place at once, with no fade (D162)", async () => {
    document.documentElement.style.setProperty("--duration-hover-delay", "50ms");
    document.documentElement.style.setProperty("--duration-fast", "160ms");
    render(
      <>
        <Tip text="Settings">
          <button type="button">A</button>
        </Tip>
        <Tip text="Keyboard shortcuts">
          <button type="button">B</button>
        </Tip>
      </>,
    );
    const [a, b] = ["A", "B"].map((name) => screen.getByRole("button", { name }).parentElement!);
    const tips = () => [...document.querySelectorAll(".tooltip")];
    // Past the moment in which a tooltip of the test before would still count.
    await new Promise((done) => window.setTimeout(done, 650));
    fireEvent.mouseEnter(a);
    expect(tips()).toHaveLength(0);
    await waitFor(() => expect(tips().map((t) => t.textContent)).toEqual(["Settings"]));
    expect(tips()[0].className).toBe("tooltip");
    fireEvent.mouseLeave(a);
    fireEvent.mouseEnter(b);
    expect(tips().map((t) => t.textContent)).toEqual(["Keyboard shortcuts"]);
    expect(tips()[0].className).toBe("tooltip next");
    document.documentElement.removeAttribute("style");
  });

  it("a tooltip stays while the pointer is on it, and goes on Esc first (D161)", async () => {
    const page = vi.fn();
    render(
      <div onKeyDown={(e) => e.key === "Escape" && !e.defaultPrevented && page()}>
        <Tip text="Open on ClinicalTrials.gov" describes>
          <button type="button">NCT01234567</button>
        </Tip>
      </div>,
    );
    const chip = screen.getByRole("button");
    fireEvent.mouseEnter(chip.parentElement!);
    const tip = await screen.findByRole("tooltip");
    fireEvent.mouseEnter(tip); // on the tooltip: still inside its anchor
    expect(screen.getByRole("tooltip")).toBeTruthy();
    expect(chip.getAttribute("aria-describedby")).toBe(tip.id);
    await act(async () => {
      fireEvent.keyDown(chip, { key: "Escape" });
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(page).not.toHaveBeenCalled();
  });
});

describe("adding by DOI or PMID (D147, D159, D164)", () => {
  // Braces: what beforeEach returns, Vitest calls as its cleanup.
  beforeEach(() => {
    core.commands.recognize.mockImplementation((text: string) =>
      Promise.resolve(
        text.startsWith("PMID")
          ? { id: { kind: "Pmid", value: "4123456" }, maybe_pmid: null }
          : { id: null, maybe_pmid: null },
      ),
    );
  });
  const popover = (byHand = vi.fn()) =>
    withShell(<AddPopover anchor={createRef()} onClose={vi.fn()} onByHand={byHand} />);

  it("says when the text holds no identifier, and waits for one before adding", async () => {
    popover();
    const field = screen.getByLabelText("DOI, PMID or PMCID");
    fireEvent.change(field, { target: { value: "melatonin" } });
    const add = screen.getByRole("button", { name: "Add to Inbox" });
    expect((add as HTMLButtonElement).disabled).toBe(true);
    // A form with its button off is never sent: Enter says it itself.
    fireEvent.keyDown(field, { key: "Enter" });
    expect(screen.getByText(/That isn't a DOI, PMID, PMCID or URL/)).toBeTruthy();
    fireEvent.change(field, { target: { value: "PMID 4123456" } });
    await screen.findByText("Looks like a PMID");
    expect((add as HTMLButtonElement).disabled).toBe(false);
  });

  it("not found names what was pasted, with Add by hand first", async () => {
    core.commands.addByIdentifier.mockResolvedValue({ kind: "NotFound" });
    const byHand = vi.fn();
    popover(byHand);
    fireEvent.change(screen.getByLabelText("DOI, PMID or PMCID"), {
      target: { value: "PMID 4123456" },
    });
    await screen.findByText("Looks like a PMID");
    fireEvent.click(screen.getByRole("button", { name: "Add to Inbox" }));
    await screen.findByText("No source has PMID 4123456. Check it, or add the paper by hand.");
    fireEvent.click(screen.getByRole("button", { name: "Add by hand" }));
    expect(byHand).toHaveBeenCalledWith({ kind: "Pmid", value: "4123456" });
  });

  it("a paper typed by hand takes no OpenAlex ID, and says so", async () => {
    core.commands.recognize.mockResolvedValue({
      id: { kind: "OpenAlex", value: "W1" },
      maybe_pmid: null,
    });
    const forPaper = vi.fn();
    withShell(
      <AddPopover anchor={createRef()} forPaper={forPaper} onClose={vi.fn()} onByHand={vi.fn()} />,
    );
    const field = screen.getByLabelText("DOI, PMID or PMCID");
    fireEvent.change(field, { target: { value: "W1" } });
    await screen.findByText(/^An OpenAlex ID can't be added to this paper/);
    fireEvent.submit(field.closest("form")!);
    expect(forPaper).not.toHaveBeenCalled();
  });

  it("an answer for older text leaves the box alone; what it saved is still said", async () => {
    core.commands.recognize.mockResolvedValue({
      id: { kind: "Doi", value: "10.1/x" },
      maybe_pmid: null,
    });
    let answer: (added: unknown) => void = () => {};
    core.commands.addByIdentifier.mockReturnValue(new Promise((done) => (answer = done)));
    const change = vi.fn();
    const box = (value: string) => (
      <ShellContext.Provider value={shell}>
        <SearchBox
          value={value}
          onChange={change}
          onSearch={vi.fn()}
          placeholder="Search"
          onByHand={vi.fn()}
        />
      </ShellContext.Provider>
    );
    const { rerender } = render(box("10.1/x"));
    await screen.findByText(/^Looks like a DOI/);
    fireEvent.submit(screen.getByRole("search"));
    await screen.findByText(/^Adding…/);
    fireEvent.submit(screen.getByRole("search"));
    expect(core.commands.addByIdentifier).toHaveBeenCalledTimes(1);
    rerender(box("melatonin"));
    await act(async () => answer({ kind: "Saved", id: "p1" }));
    expect(change).not.toHaveBeenCalled();
    expect(shell.go).not.toHaveBeenCalled();
    expect(shell.toast).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Saved to the Inbox" }),
    );
  });

  it("a lookup that errors isn't not found: the identifier may be fine", async () => {
    core.commands.addByIdentifier.mockResolvedValue({
      kind: "Failed",
      failed: [{ source: "EuropePmc", kind: "TimedOut", message: "" }],
    });
    popover();
    fireEvent.change(screen.getByLabelText("DOI, PMID or PMCID"), {
      target: { value: "PMID 4123456" },
    });
    await screen.findByText("Looks like a PMID");
    fireEvent.click(screen.getByRole("button", { name: "Add to Inbox" }));
    await screen.findByText("Couldn't reach the sources. Your PMID may be fine.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });
});

describe("adding while offline (D147)", () => {
  it("only the last one waits: a new text, or a new add, gives up the one before", async () => {
    const online = (value: boolean) =>
      Object.defineProperty(navigator, "onLine", { value, configurable: true });
    core.commands.recognize.mockImplementation((text: string) =>
      Promise.resolve({ id: { kind: "Doi", value: text }, maybe_pmid: null }),
    );
    core.commands.addByIdentifier.mockResolvedValue({ kind: "NotFound" });
    online(false);
    withShell(<AddPopover anchor={createRef()} onClose={vi.fn()} onByHand={vi.fn()} />);
    const field = screen.getByLabelText("DOI, PMID or PMCID");
    const add = async (text: string) => {
      fireEvent.change(field, { target: { value: text } });
      await screen.findByText("Looks like a DOI");
      fireEvent.click(screen.getByRole("button", { name: "Add to Inbox" }));
      await screen.findByText(/Adding waits for the internet/);
    };
    await add("10.1/wrong");
    await add("10.1/right");
    online(true);
    await act(async () => void window.dispatchEvent(new Event("online")));
    const asked = core.commands.addByIdentifier.mock.calls.map((c) => c[0].value);
    expect(asked).toEqual(["10.1/right"]);

    online(false);
    await add("10.1/given-up");
    fireEvent.change(field, { target: { value: "" } });
    online(true);
    await act(async () => void window.dispatchEvent(new Event("online")));
    expect(core.commands.addByIdentifier).toHaveBeenCalledTimes(1);
  });
});

describe("Undo after a save, and Delete (D149, D150)", () => {
  it("Undo moves the saved paper to Trash, and that toast's Undo restores it", async () => {
    savedToast(shell, "p1");
    const saved = vi.mocked(shell.toast).mock.calls[0][0];
    expect(saved.text).toBe("Saved to the Inbox");
    saved.action!.run();
    await waitFor(() => expect(core.commands.deletePaper).toHaveBeenCalledWith("p1"));
    await waitFor(() => expect(shell.toast).toHaveBeenCalledTimes(2));
    const trashed = vi.mocked(shell.toast).mock.calls[1][0];
    expect(trashed.text).toBe("Moved to Trash");
    trashed.action!.run();
    await waitFor(() => expect(core.commands.restorePaper).toHaveBeenCalledWith("p1"));
    await waitFor(() => expect(shell.go).toHaveBeenCalledWith("inbox", { paper: "p1" }));
  });
});

/** A search result with this title; `retracted` gives it the Retracted label. */
const result = (title: string, retracted = false): SourceRecord => ({
  sources: ["PubMed"],
  doi: null,
  pmid: null,
  pmcid: null,
  openalex_id: null,
  title,
  abstract: "",
  abstract_parts: [],
  authors: [],
  journal: null,
  year: 2020,
  pub_date: null,
  pub_types: [],
  mesh_terms: [],
  openalex_topics: [],
  referenced_works: [],
  trial_ids: [],
  best_oa_url: null,
  oa_checked_at: null,
  url: null,
  preprint: false,
  notices: [],
  likely: [],
  labels: { ...labels, retraction: retracted ? "retracted" : "none" },
});
const update = (results: SourceRecord[]) => ({
  search: 0,
  update: {
    results,
    failed: [],
    pending: [],
    pages: [{ source: "PubMed", total: 2, more: false }],
  },
  marks: results.map(() => null),
});

describe("Find papers (D146)", () => {
  beforeEach(() => {
    core.commands.recognize.mockResolvedValue({ id: null, maybe_pmid: null });
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  });
  const search = (query: string) => {
    const box = screen.getByRole("searchbox");
    fireEvent.change(box, { target: { value: query } });
    fireEvent.submit(box.closest("form")!);
  };

  it("shows a search's results even when they come before the search call returns", async () => {
    let number = 0;
    core.commands.search.mockImplementation((_query: string, n: number) => {
      number = n;
      // A search answered from the cache reports at once, before the command returns.
      core.send("searchEvent", {
        ...update([result("First paper"), result("Second paper", true)]),
        search: n,
      });
      return Promise.resolve(null);
    });
    withShell(<FindPapers active request={null} focusKey={0} />);
    search("melatonin");
    await screen.findByText("First paper");
    core.send("searchEvent", {
      ...update([result("An older search's paper")]),
      search: number - 1,
    });
    expect(screen.queryByText("An older search's paper")).toBeNull();

    // The open result filtered out: the list keeps a Tab stop (D156).
    fireEvent.click(screen.getByText("Second paper"));
    fireEvent.click(screen.getByRole("switch", { name: "Hide retracted" }));
    await waitFor(() => expect(screen.queryByRole("row", { name: /Second paper/ })).toBeNull());
    expect(screen.getAllByRole("row").filter((row) => row.tabIndex === 0)).toHaveLength(1);
  });

  it("the box's × clears the search and brings back recent searches (D178)", async () => {
    core.commands.recentSearches.mockResolvedValue([
      { query: "caffeine", count: 12, at: 0 },
    ] as never);
    core.commands.search.mockImplementation((_query: string, n: number) => {
      core.send("searchEvent", { ...update([result("First paper")]), search: n });
      return Promise.resolve(null);
    });
    withShell(<FindPapers active request={null} focusKey={0} />);
    search("melatonin");
    await screen.findByText("First paper");
    fireEvent.click(screen.getByRole("button", { name: "Clear the search" }));
    await screen.findByRole("button", { name: "Search again: caffeine" });
    expect(screen.queryByText("First paper")).toBeNull();
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("");
  });

  it("a result's mark follows its paper: processed, in Trash, and back (D146)", async () => {
    core.commands.search.mockImplementation((_query: string, n: number) => {
      const mark = { id: "p1", same: "Yes", status: "Inbox", deleted: false };
      core.send("searchEvent", { ...update([result("First paper")]), search: n, marks: [mark] });
      return Promise.resolve(null);
    });
    withShell(<FindPapers active request={null} focusKey={0} />);
    search("melatonin");
    await screen.findByText("In vault · inbox");
    const vaultHolds = async (papers: unknown[]) => {
      core.commands.vault.mockResolvedValue(papers as never);
      await act(async () => core.send("vaultChanged", null));
    };
    await vaultHolds([{ id: "p1", status: "Processed" }]);
    await screen.findByText("In vault · processed");
    await vaultHolds([]);
    await screen.findByRole("button", { name: "Save" });
    await vaultHolds([{ id: "p1", status: "Processed" }]);
    await screen.findByText("In vault · processed");
  });

  describe("saving a result you turn out to have (D142, D147)", () => {
    const save = async (same: "Yes" | "Likely") => {
      core.commands.search.mockImplementation((_query: string, n: number) => {
        core.send("searchEvent", { ...update([result("A result")]), search: n });
        return Promise.resolve(null);
      });
      core.commands.check.mockResolvedValue({
        id: "mine",
        same,
        status: "Processed",
        deleted: false,
      });
      core.commands.vault.mockResolvedValue([{ id: "mine", status: "Processed" }] as never);
      core.commands.paper.mockResolvedValue({
        id: "mine",
        record: { ...result("Mine"), doi: null },
        labels,
        own: { study_type: null, species: null, peer_review: null, retraction: null },
        status: "Processed",
        details_verified: true,
        saved_at: 0,
        deleted: false,
        back: false,
        read: null,
      });
      withShell(<FindPapers active request={null} focusKey={0} />);
      search("melatonin");
      fireEvent.click(within(await screen.findByRole("row")).getByRole("button", { name: "Save" }));
    };
    const said = () => vi.mocked(shell.toast).mock.lastCall![0];

    it("opens it, and saves nothing", async () => {
      await save("Yes");
      await waitFor(() => expect(said()).toEqual({ text: "Already in your vault" }));
      expect(core.commands.saveResult).not.toHaveBeenCalled();
      await waitFor(() => expect(core.commands.paper).toHaveBeenCalledWith("mine"));
      expect(await screen.findByText("In vault · processed")).toBeTruthy();
    });

    it("joining them never offers an Undo that would trash your paper", async () => {
      await save("Likely");
      fireEvent.click(await screen.findByRole("button", { name: "Same paper: join" }));
      await waitFor(() => expect(core.commands.joinResult).toHaveBeenCalled());
      await waitFor(() =>
        expect(said()).toEqual({ text: "Joined with the paper in your vault", icon: "check" }),
      );
    });
  });

  it("reads the vault for its marks only on screen, and only with something marked", async () => {
    const reads = () => core.commands.vault.mock.calls.length;
    const changes = () => act(async () => core.send("vaultChanged", null));
    const page = (active: boolean) => (
      <ShellContext.Provider value={shell}>
        <FindPapers active={active} request={null} focusKey={0} />
      </ShellContext.Provider>
    );
    core.commands.vault.mockResolvedValue([{ id: "p1", status: "Processed" }] as never);
    core.commands.search.mockImplementation((_query: string, n: number) => {
      const mark = { id: "p1", same: "Yes", status: "Inbox", deleted: false };
      core.send("searchEvent", { ...update([result("First")]), search: n, marks: [mark] });
      return Promise.resolve(null);
    });
    const { rerender } = render(page(true));
    await changes();
    expect(reads()).toBe(0);
    search("melatonin");
    await screen.findByText("In vault · processed");
    await act(async () => rerender(page(false)));
    const before = reads();
    await changes();
    expect(reads()).toBe(before);
    rerender(page(true));
    await waitFor(() => expect(reads()).toBe(before + 1));
  });

  it("says when all have answered, and what the end of the list is", async () => {
    core.commands.search.mockImplementation((_query: string, n: number) => {
      core.send("searchEvent", { ...update([result("First"), result("Second")]), search: n });
      return Promise.resolve(null);
    });
    withShell(<FindPapers active request={null} focusKey={0} />);
    search("melatonin");
    await screen.findByText("That's everything the sources found · 2 papers");
    expect(screen.getByText("All sources answered, 2 papers from 3 sources")).toBeTruthy();
  });

  it("a result being saved says so in its button (PaperRow)", async () => {
    core.commands.search.mockImplementation((_query: string, n: number) => {
      core.send("searchEvent", { ...update([result("First")]), search: n });
      return Promise.resolve(null);
    });
    core.commands.check.mockResolvedValue(null);
    let kept: (id: string) => void = () => {};
    core.commands.saveResult.mockImplementation(() => new Promise((done) => (kept = done)));
    withShell(<FindPapers active request={null} focusKey={0} />);
    search("melatonin");
    const row = (await screen.findByText("First")).closest<HTMLElement>("[role=row]")!;
    fireEvent.click(within(row).getByRole("button", { name: "Save" }));
    const saving = await within(row).findByRole<HTMLButtonElement>("button", { name: "Saving…" });
    expect(saving.disabled).toBe(true);
    await act(async () => kept("p9"));
    expect(shell.toast).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Saved to the Inbox" }),
    );
    expect(within(row).queryByRole("button", { name: "Saving…" })).toBeNull();
  });

  it("in a narrow column the filters fold behind one button, which counts them (D264)", async () => {
    withShell(<FindPapers active request={null} focusKey={0} />);
    const fold = document.querySelector<HTMLElement>(".filters-fold")!;
    expect(fold.textContent).toBe("Filters");
    fireEvent.click(fold);
    const form = within(await screen.findByRole("dialog", { name: "Filters" }));
    fireEvent.click(form.getByRole("switch", { name: "Peer-reviewed only" }));
    fireEvent.click(form.getByRole("switch", { name: "Hide retracted" }));
    expect(fold.textContent).toBe("Filters · 2");
    fireEvent.click(form.getByRole("button", { name: "Clear all" }));
    expect(fold.textContent).toBe("Filters");
  });

  it("stops at the 200 best matches, with no Load more after them (D178)", async () => {
    const many = Array.from({ length: 230 }, (_, i) => ({
      ...result(`Paper ${i}`),
      doi: `10.1/${i}`,
    }));
    core.commands.search.mockImplementation((_query: string, n: number) => {
      const u = update(many);
      core.send("searchEvent", {
        ...u,
        update: { ...u.update, pages: [{ source: "PubMed", total: 900, more: true }] },
        search: n,
      });
      return Promise.resolve(null);
    });
    withShell(<FindPapers active request={null} focusKey={0} />);
    search("melatonin");
    await screen.findByText("That's the 200 best matches. Narrow your search to see others.");
    expect(screen.getAllByRole("row")).toHaveLength(200);
    expect(screen.queryByRole("button", { name: /Load .* more/ })).toBeNull();
  });

  it("no results: no Load more, and the card's words (D178)", async () => {
    core.commands.search.mockImplementation((_query: string, n: number) => {
      const u = update([]);
      core.send("searchEvent", {
        ...u,
        update: { ...u.update, pages: [{ source: "PubMed", total: 0, more: true }] },
        search: n,
      });
      return Promise.resolve(null);
    });
    withShell(<FindPapers active request={null} focusKey={0} />);
    search("zzz");
    await screen.findByText("No papers found for “zzz”");
    expect(screen.queryByRole("button", { name: /Load .* more/ })).toBeNull();
  });

  it("offline, a search waits, and Retry runs it once the internet is back (D145)", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    core.commands.search.mockResolvedValue(null);
    withShell(<FindPapers active request={null} focusKey={0} />);
    search("melatonin");
    await screen.findByText("You're offline");
    expect(core.commands.search).not.toHaveBeenCalled();
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() =>
      expect(core.commands.search).toHaveBeenCalledWith("melatonin", expect.any(Number)),
    );
  });
});

describe("offline is checked, not assumed (D145, D178)", () => {
  it("shows the card when the check says so, and an older check never overrules a newer one", async () => {
    core.commands.appState.mockResolvedValue({
      vault_error: null,
      counts: { papers: 0, inbox: 0, last_saved: null },
      version: "0.8.0",
      name: null,
      setup: "Done",
    });
    core.commands.settings.mockResolvedValue({ email: "me@example.org", refused: [] });
    core.commands.inbox.mockResolvedValue([]);
    const answers: ((up: boolean) => void)[] = [];
    core.commands.online.mockImplementation(() => new Promise((r) => answers.push(r)));
    render(<App />);
    fireEvent.focus(window);
    expect(answers).toHaveLength(2); // at launch, and when the window came back
    await act(async () => answers[1](true));
    await act(async () => answers[0](false));
    expect(screen.queryByText(/You're offline/)).toBeNull();
    fireEvent.focus(window);
    await act(async () => answers[2](false));
    expect(screen.getByText(/You're offline/)).toBeTruthy();
  });
});

describe("the shell's regions (D140)", () => {
  it("Tab and F6 go sidebar → list pane → main area; F6 lands on the tree's row", async () => {
    core.commands.appState.mockResolvedValue({
      vault_error: null,
      counts: { papers: 0, inbox: 0, last_saved: null },
      version: "0.8.0",
      name: null,
      setup: "Done",
    });
    core.commands.settings.mockResolvedValue({ email: "me@example.org", refused: [] });
    core.commands.inbox.mockResolvedValue([]);
    core.commands.online.mockResolvedValue(true);
    core.commands.vault.mockResolvedValue([]);
    core.commands.categories.mockResolvedValue([
      { id: "s", name: "Sleep", parent: null, count: 0 },
    ] as never);
    core.commands.map.mockResolvedValue({
      papers: [],
      leads: [
        {
          id: "l1",
          text: "Low doses work.",
          state: "Open",
          resolved_at: null,
          links: 0,
          place: { x: 0, y: 0, pinned: false },
        },
      ],
      findings: [],
      links: [],
      leads_shown: true,
    } as never);
    render(<App />);
    const row = await screen.findByRole("button", { name: "Categories" });
    fireEvent.click(row);
    const sleep = await screen.findByRole("treeitem");
    // Home stays for the length of its move.
    const inOrder = () =>
      [...document.querySelectorAll("[data-region]")]
        .filter((r) => !r.closest("[hidden]"))
        .map((r) => r.getAttribute("data-region"));
    await waitFor(() => expect(inOrder()).toEqual(["sidebar", "pane", "main"]));
    act(() => row.focus());
    fireEvent.keyDown(row, { key: "F6" });
    expect(document.activeElement).toBe(sleep);
    fireEvent.keyDown(sleep, { key: "F6" });
    expect(document.activeElement).toBe(screen.getByRole("application"));
    // A message with nothing to press is passed over, not a place F6 stops at (D218).
    const message = document.createElement("div");
    message.dataset.region = "toast";
    message.textContent = "Processed";
    document.body.append(message);
    fireEvent.keyDown(document.activeElement!, { key: "F6" });
    expect(document.querySelector(".sidebar")!.contains(document.activeElement)).toBe(true);
    message.remove();
  });
});

describe("the Inbox page (D148, D150)", () => {
  const row = (id: string, title: string): PaperRow => ({
    id,
    title,
    authors: [],
    journal: null,
    year: 2020,
    labels,
    status: "Inbox",
    details_verified: true,
    saved_at: Date.UTC(2026, 11, 10),
    inbox_since: Date.UTC(2026, 11, 10),
    categories: [],
    findings: 0,
    takeaway: false,
    back: false,
    links: 0,
    found_via: null,
  });

  it("says nothing of what's in it until it's read; if it can't be, Retry (D258)", async () => {
    let answer: (papers: PaperRow[]) => void = () => {};
    core.commands.inbox.mockImplementationOnce(() => new Promise((done) => (answer = done)));
    withShell(<Inbox active request={null} anyPapers />);
    await waitFor(() => expect(document.querySelectorAll(".skeleton-row")).toHaveLength(6));
    expect(screen.queryByText("Inbox zero")).toBeNull();
    expect(document.querySelector(".page-header .count")).toBeNull();
    await act(async () => answer([]));
    expect(screen.getByText("Inbox zero")).toBeTruthy();
    expect(document.querySelector(".skeleton-row")).toBeNull();

    cleanup();
    core.commands.inbox.mockRejectedValueOnce("damaged");
    withShell(<Inbox active request={null} anyPapers />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Couldn't open your InboxNothing in it is lost.Retry");
    expect(screen.queryByText("Inbox zero")).toBeNull();
    core.commands.inbox.mockResolvedValue([row("p1", "First")]);
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("First")).toBeTruthy();
  });

  it("Del on a paper's row moves it to Trash, and the focus goes to the next (D265)", async () => {
    let list = [row("p0", "Before"), row("p1", "First"), row("p2", "Second")];
    core.commands.inbox.mockImplementation(() => Promise.resolve(list));
    // The list has reloaded by the time the core says it's done.
    core.commands.deletePaper.mockImplementation(async () => {
      list = [row("p0", "Before"), row("p2", "Second")];
      core.send("vaultChanged", null);
      await waitFor(() => expect(screen.queryByText("First")).toBeNull());
      return null;
    });
    withShell(<Inbox active request={null} anyPapers />);
    const first = (await screen.findByText("First")).closest<HTMLElement>("[role=row]")!;
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "Delete" });
    await waitFor(() => expect(document.activeElement?.getAttribute("data-key")).toBe("p2"));
    expect(core.commands.deletePaper).toHaveBeenCalledWith("p1");
    expect(shell.toast).toHaveBeenCalledWith(expect.objectContaining({ text: "Moved to Trash" }));
  });

  it("after Delete, focus goes to the next row once the list has reloaded", async () => {
    let list = [row("p1", "First"), row("p2", "Second")];
    core.commands.inbox.mockImplementation(() => Promise.resolve(list));
    core.commands.paper.mockImplementation((id: string) =>
      Promise.resolve({
        id,
        record: { ...result(id === "p1" ? "First" : "Second"), doi: "10.1/x" },
        labels,
        own: { study_type: null, species: null, peer_review: null, retraction: null },
        status: "Inbox",
        details_verified: true,
        saved_at: Date.UTC(2026, 11, 10),
        deleted: false,
        back: false,
        read: null,
      }),
    );
    core.commands.deletePaper.mockImplementation(() => {
      list = [row("p2", "Second")];
      core.send("vaultChanged", null);
      return Promise.resolve(null);
    });
    withShell(<Inbox active request={null} anyPapers />);
    fireEvent.click(await screen.findByText("First"));
    await screen.findByRole("heading", { level: 2, name: "First" });
    // The paper view's More (each row has its own since D178).
    const header = document.querySelector<HTMLElement>(".paper-header")!;
    fireEvent.click(within(header).getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    await waitFor(() => expect(document.activeElement?.getAttribute("data-key")).toBe("p2"));
    expect(shell.toast).toHaveBeenCalledWith(expect.objectContaining({ text: "Moved to Trash" }));
  });
});

describe("Home's box (D256)", () => {
  const home = () =>
    withShell(
      <Home
        counts={{ papers: 66, inbox: 17, last_saved: Date.UTC(2026, 10, 29) }}
        active
        focusKey={0}
      />,
    );
  const foot = () => document.querySelector(".home-foot")!;
  it("its foot says how your vault stands, then what the box answers, in one place", async () => {
    core.commands.recognize.mockResolvedValue({
      id: { kind: "Doi", value: "10.1/x" },
      maybe_pmid: null,
    });
    core.commands.addByIdentifier.mockResolvedValue({
      kind: "Failed",
      asked: ["PubMed"],
      failed: [{ source: "PubMed", kind: "TimedOut", message: "" }],
    });
    home();
    expect(foot().closest(".home-box")).toBeTruthy();
    expect(foot().textContent).toBe("66 papers · 17 in the Inbox · last saved 29 Nov 2026");
    const box = screen.getByRole("searchbox");
    fireEvent.change(box, { target: { value: "10.1/x" } });
    await waitFor(() =>
      expect(foot().textContent).toBe("Looks like a DOI · Enter adds it to the Inbox"),
    );
    fireEvent.submit(box.closest("form")!);
    await waitFor(() =>
      expect(foot().querySelector("p")?.textContent).toBe(
        "Couldn't reach the sources. Your DOI may be fine.",
      ),
    );
    // Its actions are text buttons, Send being the one accent fill (D129).
    const actions = within(foot() as HTMLElement).getAllByRole("button");
    expect(actions.map((b) => [b.textContent, b.className])).toEqual([
      ["Add by hand", "text-button"],
      ["Retry", "text-button"],
    ]);
    fireEvent.change(box, { target: { value: "" } });
    expect(foot().textContent).toMatch(/^66 papers/);
  });
});
