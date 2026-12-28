// @vitest-environment jsdom
// Step 1.4's interface (sitting 13, docs/09 § UI): processing and its moment (D184), the finding
// editor's keys (D177, D183), the picker once processed (D185), the category tree (D173, D174,
// D181) and the list pane (D186). The core is mocked against the command contract.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => {
  const listeners: Record<string, ((event: { payload: unknown }) => void)[]> = {};
  const on = (name: string) => ({
    listen: (handler: (event: { payload: unknown }) => void) => {
      (listeners[name] ??= []).push(handler);
      return Promise.resolve(() => {
        listeners[name] = listeners[name].filter((h) => h !== handler);
      });
    },
  });
  const ok = () => vi.fn(() => Promise.resolve(null));
  return {
    listeners,
    send: (name: string, payload: unknown) => listeners[name]?.forEach((h) => h({ payload })),
    commands: {
      paper: vi.fn(),
      processing: vi.fn(),
      categories: vi.fn((): Promise<unknown> => Promise.resolve([])),
      suggestCategories: vi.fn((): Promise<unknown> => Promise.resolve({ shown: [], ignored: [] })),
      // The map has tests of its own (map.test.tsx): here it never answers.
      map: vi.fn(() => new Promise<never>(() => {})),
      vault: vi.fn((): Promise<unknown> => Promise.resolve([])),
      inbox: vi.fn((): Promise<unknown> => Promise.resolve([])),
      createFinding: vi.fn(),
      addBlock: vi.fn(),
      setBlockText: vi.fn(),
      moveBlock: ok(),
      deleteBlock: ok(),
      restoreBlock: ok(),
      moveFinding: ok(),
      deleteFinding: ok(),
      restoreFinding: ok(),
      createCategory: vi.fn(() => Promise.resolve("new")),
      renameCategory: ok(),
      moveCategory: ok(),
      deleteCategory: vi.fn(),
      restoreCategory: vi.fn(),
      addToCategory: ok(),
      removeFromCategory: ok(),
      acceptSuggestion: vi.fn(() => Promise.resolve("c")),
      ignoreSuggestion: ok(),
      openLink: ok(),
      setLabel: ok(),
      refreshDetails: ok(),
      deletePaper: ok(),
      restorePaper: ok(),
      editManual: vi.fn(),
      recognize: vi.fn((): Promise<unknown> => Promise.resolve({ id: null, maybe_pmid: null })),
      leads: vi.fn((): Promise<unknown> => Promise.resolve([])),
      related: vi.fn((): Promise<unknown> => Promise.resolve([])),
      ignoreRelated: vi.fn(() => Promise.resolve(null)),
      searchVault: vi.fn((): Promise<unknown> =>
        Promise.resolve({ hits: [], matches: [], more: false }),
      ),
      links: vi.fn((): Promise<unknown> => Promise.resolve([])),
      attachments: vi.fn((): Promise<unknown> => Promise.resolve([])),
    },
    events: {
      vaultChanged: on("vaultChanged"),
      detailsEvent: on("detailsEvent"),
      searchEvent: on("searchEvent"),
      lookupEvent: on("lookupEvent"),
    },
  };
});
vi.mock("./bindings.gen", () => core);

import type { CategoryNode, Finding, Paper, PaperRow } from "./bindings.gen";
import { PaperView } from "./components/PaperView";
import { Inbox } from "./pages/Inbox";
import { MapPage } from "./pages/MapPage";
import { whenNotKept } from "./lib/kept";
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
  study_type: "meta_analysis",
  species: "human",
  peer_review: "peer_reviewed",
  retraction: "none",
} as const;
const paper = (over: Partial<Paper> = {}): Paper =>
  ({
    id: "p1",
    record: {
      sources: ["PubMed"],
      doi: "10.1371/journal.pone.0063773",
      pmid: "23691095",
      pmcid: null,
      openalex_id: null,
      title: "Meta-analysis: melatonin for the treatment of primary sleep disorders.",
      abstract: "",
      abstract_parts: [],
      authors: [{ name: "Ferracioli-Oda E" }],
      journal: "PLoS One",
      year: 2013,
      labels,
      trial_ids: [],
      url: null,
    },
    labels,
    own: { study_type: null, species: null, peer_review: null, retraction: null },
    status: "Inbox",
    details_verified: true,
    saved_at: Date.UTC(2026, 11, 3),
    deleted: false,
    back: false,
    read: { kind: "FreeCopy", url: "https://example.org" },
    ...over,
  }) as unknown as Paper;
const block = (
  id: string,
  kind: "KeyResult" | "Takeaway" | "Note",
  text: string,
  parent: string | null = null,
) => ({
  id,
  kind,
  text,
  parent,
  version: `v-${id}`,
});
const finding = (blocks: ReturnType<typeof block>[]): Finding => ({ id: "f1", blocks });
const nodes: CategoryNode[] = [
  { id: "s", name: "Sleep", parent: null, count: 3 },
  { id: "c", name: "Circadian rhythm", parent: "s", count: 2 },
  { id: "m", name: "Melatonin", parent: "c", count: 1 },
  { id: "e", name: "Exercise", parent: null, count: 1 },
];

beforeEach(() => {
  whenNotKept(shell.toast);
  Object.values(core.commands).forEach((f) => f.mockClear());
  (shell.toast as ReturnType<typeof vi.fn>).mockClear();
  core.commands.categories.mockImplementation(() => Promise.resolve(nodes));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});
const wait = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));

const open = async (p: Paper, findings: Finding[] = [], categories: string[] = []) => {
  core.commands.paper.mockImplementation(() => Promise.resolve(p));
  core.commands.processing.mockImplementation(() => Promise.resolve({ findings, categories }));
  withShell(<PaperView target={{ kind: "paper", id: p.id }} focusKey={0} onClose={() => {}} />);
  await screen.findByRole("heading", { name: /Meta-analysis/ });
};

describe("opening a paper (D140, D156)", () => {
  it("a click moves focus to its title once the paper has loaded; ↑ ↓ leave it in the list", async () => {
    core.commands.vault.mockImplementation(() =>
      Promise.resolve([row("p1", "Meta", []), row("p2", "Next", [])]),
    );
    core.commands.paper.mockImplementation((id: string) => Promise.resolve(paper({ id })));
    core.commands.processing.mockImplementation(() =>
      Promise.resolve({ findings: [], categories: [] }),
    );
    withShell(<MapPage page="vault" request={null} />);
    fireEvent.click(await screen.findByText("Meta"));
    const title = await screen.findByRole("heading", { level: 2, name: /Meta-analysis/ });
    expect(document.activeElement).toBe(title);
    const [first, second] = screen.getAllByRole("row");
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "ArrowDown" });
    await screen.findByRole("heading", { level: 2, name: /Meta-analysis/ });
    expect(document.activeElement).toBe(second);
  });
});

describe("processing (S6, D184)", () => {
  it("an Inbox paper nobody has started shows Process first; Process opens a draft finding, saved only once you type", async () => {
    await open(paper());
    const verbs = document.querySelector(".paper-verbs")!;
    expect(
      within(verbs as HTMLElement)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Process", "Read free copy"]);
    expect(screen.queryByRole("region", { name: "Findings" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Process" }));
    const takeaway = await screen.findByRole("textbox", { name: "Takeaway, needed to process" });
    await waitFor(() => expect(document.activeElement).toBe(takeaway));
    expect(core.commands.createFinding).not.toHaveBeenCalled();
    // The checklist sits after Read (Nikos), and Process is gone.
    const status = screen.getByText("Takeaway and category still needed.");
    expect(verbs.lastElementChild).toBe(status.closest("[role=status]"));
    expect(screen.queryByRole("button", { name: "Process" })).toBeNull();
  });

  it("P does what Process does, from the list too; never while typing, in the tree or a dialog (D217)", async () => {
    core.commands.paper.mockResolvedValue(paper());
    core.commands.processing.mockResolvedValue({ findings: [], categories: [] });
    const { container } = withShell(
      <>
        <input aria-label="Search" />
        <div role="tree">
          <div role="treeitem" tabIndex={0} aria-selected={false} />
        </div>
        <button type="button">In the list</button>
        <PaperView target={{ kind: "paper", id: "p1" }} focusKey={0} onClose={() => {}} />
      </>,
    );
    await screen.findByRole("button", { name: "Process" });
    const started = () => screen.queryByRole("textbox", { name: /^Takeaway/ });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Search" }), { key: "p" });
    fireEvent.keyDown(screen.getByRole("treeitem"), { key: "p" });
    const list = screen.getByRole("button", { name: "In the list" });
    fireEvent.keyDown(list, { key: "p", ctrlKey: true });
    container.insertAdjacentHTML(
      "beforeend",
      `<div class="scrim"><div aria-modal="true"></div></div>`,
    );
    fireEvent.keyDown(list, { key: "p" });
    expect(started()).toBeNull();
    container.querySelector(".scrim")!.remove();
    // A Greek keyboard sends π from the same key.
    fireEvent.keyDown(list, { key: "π", code: "KeyP" });
    expect(document.activeElement).toBe(started());
  });

  it("Process pressed and left behind leaves nothing: the paper starts over next time", async () => {
    core.commands.vault.mockImplementation(() =>
      Promise.resolve([row("p1", "Meta", [], "Inbox"), row("p2", "Next", [], "Inbox")]),
    );
    core.commands.paper.mockImplementation((id: string) => Promise.resolve(paper({ id })));
    core.commands.processing.mockImplementation(() =>
      Promise.resolve({ findings: [], categories: [] }),
    );
    withShell(<MapPage page="vault" request={null} />);
    fireEvent.click(await screen.findByText("Meta"));
    fireEvent.click(await screen.findByRole("button", { name: "Process" }));
    fireEvent.click(screen.getByText("Next"));
    await screen.findByRole("button", { name: "Process" });
    fireEvent.click(screen.getByText("Meta"));
    expect(await screen.findByRole("button", { name: "Process" })).toBeTruthy();
    expect(core.commands.createFinding).not.toHaveBeenCalled();
  });

  it("the first words of the takeaway create the finding", async () => {
    core.commands.createFinding.mockImplementation(() =>
      Promise.resolve(finding([block("k", "KeyResult", ""), block("t", "Takeaway", "Small")])),
    );
    await open(paper());
    fireEvent.click(screen.getByRole("button", { name: "Process" }));
    const takeaway = screen.getByRole("textbox", { name: "Takeaway, needed to process" });
    fireEvent.change(takeaway, { target: { value: "Small" } });
    await wait(500);
    expect(core.commands.createFinding).toHaveBeenCalledWith("p1", null, "", "Small");
  });

  it("the takeaway keeps its field, and focus, when its finding is created", async () => {
    const made = finding([block("k", "KeyResult", ""), block("t", "Takeaway", "Small")]);
    core.commands.createFinding.mockImplementation(() => Promise.resolve(made));
    await open(paper());
    fireEvent.click(screen.getByRole("button", { name: "Process" }));
    const takeaway = screen.getByRole("textbox", { name: "Takeaway, needed to process" });
    takeaway.focus();
    fireEvent.change(takeaway, { target: { value: "Small" } });
    await wait(500);
    // The core's reply comes before the reload, then the reload brings the finding.
    core.commands.processing.mockImplementation(() =>
      Promise.resolve({ findings: [made], categories: [] }),
    );
    await act(async () => core.send("vaultChanged", null));
    await wait(50);
    expect(screen.getByRole("textbox", { name: "Takeaway, needed to process" })).toBe(takeaway);
    expect(document.activeElement).toBe(takeaway);
  });

  it("a finding the core refuses to create keeps your words, says so, and Retry tries again", async () => {
    core.commands.createFinding.mockImplementationOnce(() => Promise.reject("refused"));
    await open(paper());
    fireEvent.click(screen.getByRole("button", { name: "Process" }));
    const takeaway = screen.getByRole("textbox", { name: "Takeaway, needed to process" });
    fireEvent.change(takeaway, { target: { value: "Small" } });
    await wait(500);
    expect(screen.getByText("Couldn't save this takeaway. Your text is still here.")).toBeTruthy();
    core.commands.createFinding.mockImplementation(() =>
      Promise.resolve(finding([block("k", "KeyResult", ""), block("t", "Takeaway", "Small")])),
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await wait(50);
    expect(core.commands.createFinding).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Couldn't save/)).toBeNull();
  });

  it("a draft takes a note; the note's first words create the finding, then the note", async () => {
    const made = finding([block("k", "KeyResult", ""), block("t", "Takeaway", "")]);
    core.commands.createFinding.mockImplementation(() => Promise.resolve(made));
    core.commands.addBlock.mockImplementation(() => Promise.resolve(block("n", "Note", "Doses")));
    await open(paper());
    fireEvent.click(screen.getByRole("button", { name: "Process" }));
    fireEvent.click(screen.getByRole("button", { name: "Note" }));
    const note = await screen.findByRole("textbox", { name: "Note" });
    await waitFor(() => expect(document.activeElement).toBe(note));
    expect(core.commands.createFinding).not.toHaveBeenCalled();
    fireEvent.change(note, { target: { value: "Doses" } });
    await wait(500);
    expect(core.commands.createFinding).toHaveBeenCalledWith("p1", null, "", "");
    expect(core.commands.addBlock).toHaveBeenCalledWith("f1", "Note", "t", null, "Doses");
  });

  it("the moment waits while you type the takeaway, then plays once you leave it", async () => {
    core.commands.setBlockText.mockImplementation((id: string, text: string) =>
      Promise.resolve(block(id, "Takeaway", text)),
    );
    await open(
      paper(),
      [finding([block("k", "KeyResult", ""), block("t", "Takeaway", "")])],
      ["m"],
    );
    const takeaway = screen.getByRole("textbox", { name: "Takeaway, needed to process" });
    fireEvent.focus(takeaway);
    fireEvent.change(takeaway, { target: { value: "A small but real effect" } });
    await wait(500);
    // The core now calls it processed; you're still typing.
    core.commands.paper.mockImplementation(() => Promise.resolve(paper({ status: "Processed" })));
    core.commands.processing.mockImplementation(() =>
      Promise.resolve({
        findings: [
          finding([block("k", "KeyResult", ""), block("t", "Takeaway", "A small but real effect")]),
        ],
        categories: ["m"],
      }),
    );
    await act(async () => core.send("vaultChanged", null));
    expect(shell.toast).not.toHaveBeenCalledWith(expect.objectContaining({ text: "Processed" }));
    expect(screen.getByText(/^Inbox · saved/)).toBeTruthy();
    // Both ticked, and nothing says Processed before the moment plays.
    expect(screen.getByText("Takeaway written. Category chosen.")).toBeTruthy();
    fireEvent.blur(takeaway);
    expect(screen.getByText("Processed.")).toBeTruthy();
    await wait(10);
    expect(shell.toast).toHaveBeenCalledWith(expect.objectContaining({ text: "Processed" }));
    expect(screen.getByText("In your vault · processed")).toBeTruthy();
  });

  it("going back: a processed paper that lost its last category says what it needs", async () => {
    await open(
      paper({ back: true }),
      [finding([block("k", "KeyResult", ""), block("t", "Takeaway", "A takeaway")])],
      [],
    );
    expect(await screen.findByText("Back in the Inbox · needs a category")).toBeTruthy();
    expect(screen.getByText("Takeaway written. Category still needed.")).toBeTruthy();
  });

  it("an emptied takeaway is saved only when you leave it", async () => {
    core.commands.setBlockText.mockImplementation((id: string, text: string) =>
      Promise.resolve(block(id, "Takeaway", text)),
    );
    await open(paper(), [
      finding([block("k", "KeyResult", ""), block("t", "Takeaway", "Old words")]),
    ]);
    const takeaway = screen.getByRole("textbox", { name: "Takeaway, needed to process" });
    fireEvent.focus(takeaway);
    fireEvent.change(takeaway, { target: { value: "" } });
    await wait(1000);
    expect(core.commands.setBlockText).not.toHaveBeenCalled();
    fireEvent.blur(takeaway);
    await wait(10);
    expect(core.commands.setBlockText).toHaveBeenCalledWith("t", "", "v-t");
  });
});

describe("leaving and coming to the editor (D140, D184, D185)", () => {
  const done = [block("k", "KeyResult", ""), block("t", "Takeaway", "Small")];
  const field = () => screen.getByRole("textbox", { name: "Takeaway, needed to process" });
  it("Process unfolds Findings if you had folded it", async () => {
    localStorage.setItem("folded:findings", "1");
    await open(paper());
    fireEvent.click(screen.getByRole("button", { name: "Process" }));
    await waitFor(() => expect(document.activeElement).toBe(field()));
  });
  it("closing the paper is leaving the takeaway: an emptied one is saved", async () => {
    core.commands.setBlockText.mockImplementation((id: string, text: string) =>
      Promise.resolve(block(id, "Takeaway", text)),
    );
    await open(paper(), [finding(done)]);
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: "" } });
    cleanup();
    expect(core.commands.setBlockText).toHaveBeenCalledWith("t", "", "v-t");
  });
  it("closing the paper while its moment waits plays it", async () => {
    await open(paper(), [finding([done[0], block("t", "Takeaway", "")])], ["m"]);
    core.commands.setBlockText.mockImplementation((id: string, text: string) =>
      Promise.resolve(block(id, "Takeaway", text)),
    );
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: "Small" } });
    core.commands.paper.mockImplementation(() => Promise.resolve(paper({ status: "Processed" })));
    await act(async () => core.send("vaultChanged", null));
    expect(shell.toast).not.toHaveBeenCalled();
    cleanup();
    expect(shell.toast).toHaveBeenCalledWith(expect.objectContaining({ text: "Processed" }));
  });
  it("Esc in a card's editor closes it and keeps your place", async () => {
    await open(paper({ status: "Processed" }), [finding(done)], ["m"]);
    const card = screen.getByLabelText("Finding: Small");
    fireEvent.keyDown(card, { key: "Enter" });
    const text = await screen.findByRole("textbox", { name: /Takeaway/ });
    act(() => text.focus());
    fireEvent.keyDown(text, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: /Takeaway/ })).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText("Finding: Small")),
    );
  });
  it("Esc in a paper opened beside the list closes the paper, then the list", async () => {
    vi.mocked(shell.go).mockClear();
    core.commands.vault.mockImplementation(() => Promise.resolve([row("p1", "Meta", ["s"])]));
    core.commands.paper.mockImplementation(() => Promise.resolve(paper()));
    core.commands.processing.mockImplementation(() =>
      Promise.resolve({ findings: [], categories: [] }),
    );
    withShell(<MapPage page="vault" request={null} />);
    fireEvent.click(await screen.findByText("Meta"));
    const title = await screen.findByRole("heading", { level: 2, name: /Meta-analysis/ });
    fireEvent.keyDown(title, { key: "Escape" });
    expect(screen.queryByRole("heading", { level: 2, name: /Meta-analysis/ })).toBeNull();
    expect(shell.go).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("row"), { key: "Escape" });
    // Onto the map it covered (S8).
    expect(shell.go).toHaveBeenCalledWith("map");
  });
});

describe("a processed row on the Inbox page (D148)", () => {
  it("stays while it's selected, and is gone once you leave the page", async () => {
    let inbox = [row("p1", "Meta", ["m"], "Inbox"), row("p2", "Next", [], "Inbox")];
    core.commands.inbox.mockImplementation(() => Promise.resolve(inbox));
    core.commands.paper.mockImplementation(() => Promise.resolve(paper()));
    core.commands.processing.mockImplementation(() =>
      Promise.resolve({ findings: [finding([block("t", "Takeaway", "Small")])], categories: [] }),
    );
    const page = (active: boolean) => (
      <ShellContext.Provider value={shell}>
        <Inbox active={active} request={null} anyPapers />
      </ShellContext.Provider>
    );
    const { rerender } = render(page(true));
    fireEvent.click(await screen.findByText("Meta"));
    await screen.findByRole("heading", { level: 2, name: /Meta-analysis/ });
    inbox = inbox.slice(1);
    core.commands.paper.mockImplementation(() => Promise.resolve(paper({ status: "Processed" })));
    await act(async () => core.send("vaultChanged", null));
    expect(await screen.findByText("Processed just now")).toBeTruthy();
    rerender(page(false));
    rerender(page(true));
    expect(screen.queryByText("Meta")).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: /Meta-analysis/ })).toBeNull();
  });

  it("folds away when you go on to another paper, whose row then stays the same way", async () => {
    let inbox = [row("p1", "Meta", ["m"], "Inbox"), row("p2", "Next", [], "Inbox")];
    core.commands.inbox.mockImplementation(() => Promise.resolve(inbox));
    core.commands.paper.mockImplementation(() => Promise.resolve(paper()));
    core.commands.processing.mockResolvedValue({ findings: [], categories: [] });
    render(
      <ShellContext.Provider value={shell}>
        <Inbox active request={null} anyPapers />
      </ShellContext.Provider>,
    );
    fireEvent.click(await screen.findByText("Meta"));
    await screen.findByRole("heading", { level: 2, name: /Meta-analysis/ });
    inbox = inbox.slice(1);
    await act(async () => core.send("vaultChanged", null));
    fireEvent.click(screen.getByText("Next"));
    expect(screen.getByText("Meta").closest("[role=row]")!.classList).toContain("leaving");
    await waitFor(() => expect(screen.queryByText("Meta")).toBeNull());
    inbox = [];
    await act(async () => core.send("vaultChanged", null));
    expect(screen.getByText("Next")).toBeTruthy();
  });
});

describe("the same paper open on two pages", () => {
  it("the moment waits for the takeaway being typed, and plays once (D184)", async () => {
    const words = (text: string) => [
      finding([block("k", "KeyResult", ""), block("t", "Takeaway", text)]),
    ];
    core.commands.setBlockText.mockImplementation((id: string, text: string) =>
      Promise.resolve(block(id, "Takeaway", text)),
    );
    core.commands.paper.mockImplementation(() => Promise.resolve(paper()));
    core.commands.processing.mockImplementation(() =>
      Promise.resolve({ findings: words(""), categories: ["m"] }),
    );
    const view = () => (
      <PaperView target={{ kind: "paper", id: "p1" }} focusKey={0} onClose={() => {}} />
    );
    // A page you left stays mounted, hidden, with its paper.
    withShell(
      <>
        <div hidden>{view()}</div>
        <div data-testid="here">{view()}</div>
      </>,
    );
    const here = within(screen.getByTestId("here"));
    const takeaway = await here.findByRole("textbox", { name: "Takeaway, needed to process" });
    act(() => takeaway.focus());
    fireEvent.change(takeaway, { target: { value: "Small" } });
    await wait(450);
    core.commands.paper.mockImplementation(() => Promise.resolve(paper({ status: "Processed" })));
    core.commands.processing.mockImplementation(() =>
      Promise.resolve({ findings: words("Small"), categories: ["m"] }),
    );
    await act(async () => core.send("vaultChanged", null));
    expect(shell.toast).not.toHaveBeenCalled();
    act(() => takeaway.blur());
    await wait(10);
    expect(shell.toast).toHaveBeenCalledTimes(1);
  });
});

describe("the finding editor's keys (D177, D183)", () => {
  const blocks = [
    block("k", "KeyResult", "Seven minutes"),
    block("t", "Takeaway", "Small"),
    block("n1", "Note", "Doses"),
    block("n2", "Note", "Compare"),
  ];
  it("Alt → makes a note a subnote of the note above, Alt ← makes it a note again; Tab is left alone", async () => {
    await open(paper(), [finding(blocks)]);
    const second = screen.getAllByRole("textbox", { name: "Note" })[1];
    fireEvent.keyDown(second, { key: "ArrowRight", altKey: true });
    expect(core.commands.moveBlock).toHaveBeenCalledWith("n2", null, "n1");
    const tab = fireEvent.keyDown(second, { key: "Tab" });
    expect(tab).toBe(true);
    expect(core.commands.moveBlock).toHaveBeenCalledTimes(1);
  });
  it("Alt ← on a subnote", async () => {
    await open(paper(), [finding([...blocks.slice(0, 3), block("s1", "Note", "Sub", "n1")])]);
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Subnote" }), {
      key: "ArrowLeft",
      altKey: true,
    });
    expect(core.commands.moveBlock).toHaveBeenCalledWith("s1", "n1", null);
  });
  it("a dragged block takes the place it's dropped on, upwards and downwards", async () => {
    await open(paper(), [finding(blocks)]);
    const at = (n: number) => document.querySelectorAll(".block")[n];
    const drag = (from: number, to: number) => {
      const dataTransfer = { types: [] };
      fireEvent.dragStart(at(from).querySelector(".block-handle")!, { dataTransfer });
      fireEvent.drop(at(to), { dataTransfer });
    };
    drag(3, 2);
    expect(core.commands.moveBlock).toHaveBeenLastCalledWith("n2", "t", null);
    drag(3, 0);
    expect(core.commands.moveBlock).toHaveBeenLastCalledWith("n2", null, null);
    drag(0, 2);
    expect(core.commands.moveBlock).toHaveBeenLastCalledWith("k", "n1", null);
  });
  it("the takeaway can move but not be deleted; Backspace in an empty note deletes it, with Undo", async () => {
    await open(paper(), [finding([...blocks.slice(0, 2), block("n1", "Note", "")])]);
    fireEvent.click(screen.getByRole("button", { name: "More: Takeaway" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).queryByText(/Delete/)).toBeNull();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Note" }), { key: "Backspace" });
    await waitFor(() => expect(core.commands.deleteBlock).toHaveBeenCalledWith("n1"));
    await waitFor(() =>
      expect(shell.toast).toHaveBeenCalledWith(expect.objectContaining({ text: "Deleted a note" })),
    );
  });
  it("a save that fails keeps your text and says so, with Retry", async () => {
    core.commands.setBlockText.mockImplementation(() => Promise.reject("no"));
    await open(paper(), [finding(blocks)]);
    const note = screen.getAllByRole("textbox", { name: "Note" })[0];
    fireEvent.focus(note);
    fireEvent.change(note, { target: { value: "Doses matter" } });
    await wait(500);
    expect(screen.getByText("Couldn't save this note. Your text is still here.")).toBeTruthy();
    expect((note as HTMLTextAreaElement).value).toBe("Doses matter");
  });
});

describe("a save's base is the version of the text the field shows (D89, 05 § Operation)", () => {
  /** A core that takes each save and answers when `answer` says so, its versions rising. */
  const saves = () => {
    let n = 0;
    const waiting: (() => void)[] = [];
    core.commands.setBlockText.mockImplementation(
      (id: string, text: string) =>
        new Promise((done) =>
          waiting.push(() => done({ ...block(id, "Takeaway", text), version: `v${++n}` })),
        ),
    );
    return { answer: () => act(async () => waiting.shift()?.()) };
  };
  const field = () => screen.getByRole("textbox", { name: "Takeaway, needed to process" });
  const type = (value: string) => fireEvent.change(field(), { target: { value } });
  const sent = () => core.commands.setBlockText.mock.calls.map((c) => [c[1], c[2]]);
  const start = async () => {
    const core = saves();
    await open(paper(), [finding([block("k", "KeyResult", ""), block("t", "Takeaway", "")])]);
    act(() => field().focus());
    return core;
  };

  it("two saves in one edit: the second starts from the first", async () => {
    const { answer } = await start();
    type("Small");
    await wait(450);
    await answer();
    type("Small but real");
    await wait(450);
    expect(sent()).toEqual([
      ["Small", "v-t"],
      ["Small but real", "v1"],
    ]);
  });

  it("a save waits for the one before it, so it never starts from an older version", async () => {
    const { answer } = await start();
    type("Small");
    await wait(450);
    type("Small but real");
    act(() => field().blur());
    expect(sent()).toHaveLength(1);
    await answer();
    expect(sent()[1]).toEqual(["Small but real", "v1"]);
  });

  it("back in the block before the paper has reloaded, it still starts from your last save", async () => {
    const { answer } = await start();
    type("Small");
    act(() => field().blur());
    await answer();
    act(() => field().focus());
    type("Small but real");
    act(() => field().blur());
    expect(sent()[1]).toEqual(["Small but real", "v1"]);
  });

  it("a version that arrives while you're in the block isn't your base: both are kept (05)", async () => {
    await start();
    core.commands.processing.mockImplementation(() =>
      Promise.resolve({
        findings: [
          finding([
            block("k", "KeyResult", ""),
            { ...block("t", "Takeaway", "The other device's words"), version: "v-z" },
          ]),
        ],
        categories: [],
      }),
    );
    await act(async () => core.send("vaultChanged", null));
    type("Mine");
    act(() => field().blur());
    expect(sent()).toEqual([["Mine", "v-t"]]);
  });
});

describe("a draft's words are never lost (D184)", () => {
  const made = finding([block("k", "KeyResult", "Seven"), block("t", "Takeaway", "")]);
  const setText = () =>
    core.commands.setBlockText.mockImplementation((id: string, text: string) =>
      Promise.resolve({ ...block(id, "Takeaway", text), version: "v9" }),
    );

  it("a second block written while the first creates the finding is saved as an edit", async () => {
    setText();
    let created = () => {};
    core.commands.createFinding.mockImplementation(
      () => new Promise((done) => (created = () => done(made))),
    );
    await open(paper());
    fireEvent.click(screen.getByRole("button", { name: "Process" }));
    const key = screen.getByRole("textbox", { name: "Key result" });
    const takeaway = screen.getByRole("textbox", { name: "Takeaway, needed to process" });
    act(() => key.focus());
    fireEvent.change(key, { target: { value: "Seven" } });
    act(() => takeaway.focus());
    fireEvent.change(takeaway, { target: { value: "Small" } });
    await wait(450); // its save is due, and the finding isn't there yet
    await act(async () => created());
    await waitFor(() =>
      expect(core.commands.setBlockText).toHaveBeenCalledWith("t", "Small", "v-t"),
    );
    expect(core.commands.createFinding).toHaveBeenCalledTimes(1);
  });

  it("after a delete, new words make a new finding, never go into the deleted one", async () => {
    setText();
    const first = finding([block("k", "KeyResult", ""), block("t", "Takeaway", "Small")]);
    const second = {
      id: "f2",
      blocks: [block("k2", "KeyResult", ""), block("t2", "Takeaway", "")],
    };
    const vaultHas = async (findings: Finding[]) => {
      core.commands.processing.mockImplementation(() =>
        Promise.resolve({ findings, categories: [] }),
      );
      await act(async () => core.send("vaultChanged", null));
    };
    const takeaways = () =>
      screen.getAllByRole<HTMLTextAreaElement>("textbox", { name: "Takeaway, needed to process" });
    const write = async (field: HTMLTextAreaElement, text: string) => {
      act(() => field.focus());
      fireEvent.change(field, { target: { value: text } });
      act(() => field.blur());
      await wait(10);
    };
    const remove = async (more: string, left: Finding[]) => {
      fireEvent.click(screen.getByRole("button", { name: more }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete finding" }));
      await vaultHas(left);
    };
    core.commands.createFinding.mockImplementation(() => Promise.resolve(first));
    await open(paper());
    fireEvent.click(screen.getByRole("button", { name: "Process" }));
    await write(takeaways()[0], "Small");
    await vaultHas([first]);

    // A second finding, deleted: nothing is left in its place.
    core.commands.createFinding.mockImplementation(() => Promise.resolve(second));
    fireEvent.click(screen.getByRole("button", { name: "Add finding" }));
    await write(takeaways()[1], "Second");
    await vaultHas([first, second]);
    await remove("More: Finding 2", [first]);
    expect(takeaways()).toHaveLength(1);

    // The only finding, deleted: the empty draft is a new one.
    await remove("More: Finding", []);
    expect(takeaways().map((t) => t.value)).toEqual([""]);
    core.commands.createFinding.mockClear();
    core.commands.setBlockText.mockClear();
    await write(takeaways()[0], "New words");
    expect(core.commands.createFinding).toHaveBeenCalledWith("p1", null, "", "New words");
    expect(core.commands.setBlockText.mock.calls.map((c) => c[0])).not.toContain("t");
  });

  it("a draft note keeps its field and focus once it's created", async () => {
    setText();
    core.commands.createFinding.mockImplementation(() => Promise.resolve(made));
    core.commands.addBlock.mockImplementation(() => Promise.resolve(block("n", "Note", "Doses")));
    await open(paper());
    fireEvent.click(screen.getByRole("button", { name: "Process" }));
    fireEvent.click(screen.getByRole("button", { name: "Note" }));
    const note = await screen.findByRole("textbox", { name: "Note" });
    await waitFor(() => expect(document.activeElement).toBe(note));
    fireEvent.change(note, { target: { value: "Doses" } });
    await wait(450);
    // Created, and the reload that brings it hasn't come yet.
    expect(document.activeElement).toBe(note);
    core.commands.processing.mockImplementation(() =>
      Promise.resolve({
        findings: [finding([...made.blocks, block("n", "Note", "Doses")] as never)],
        categories: [],
      }),
    );
    await act(async () => core.send("vaultChanged", null));
    expect(screen.getAllByRole("textbox", { name: "Note" })).toEqual([note]);
    expect(document.activeElement).toBe(note);
  });

  it("Backspace drops an empty draft note, back to the block above", async () => {
    await open(paper());
    fireEvent.click(screen.getByRole("button", { name: "Process" }));
    fireEvent.click(screen.getByRole("button", { name: "Note" }));
    const note = await screen.findByRole("textbox", { name: "Note" });
    await waitFor(() => expect(document.activeElement).toBe(note));
    fireEvent.keyDown(note, { key: "Backspace" });
    expect(screen.queryByRole("textbox", { name: "Note" })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("textbox", { name: "Takeaway, needed to process" }),
      ),
    );
  });
});

describe("a processed paper (S5, D185)", () => {
  it("shows its findings as cards and its categories as chips, with + Category", async () => {
    await open(
      paper({ status: "Processed" }),
      [
        finding([
          block("k", "KeyResult", "Seven minutes"),
          block("t", "Takeaway", "Small but real"),
        ]),
      ],
      ["m"],
    );
    expect(await screen.findByText("Small but real")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: /Takeaway/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Process" })).toBeNull();
    expect(screen.queryByText(/still needed|Processed\./)).toBeNull();
    await screen.findByText("Melatonin");
    fireEvent.click(screen.getByRole("button", { name: "Category" }));
    expect(await screen.findByRole("textbox", { name: "Find or create a category" })).toBeTruthy();
  });
  it("a finding is named by its takeaway, and a block's menu keeps its editor open (FindingCard)", async () => {
    await open(
      paper({ status: "Processed" }),
      [
        finding([
          block("k", "KeyResult", "Seven minutes"),
          block("t", "Takeaway", "Small but real"),
          block("n", "Note", "Doses"),
        ]),
      ],
      ["m"],
    );
    const card = screen.getByRole("group", { name: "Finding: Small but real" });
    fireEvent.click(within(card).getByText("Doses"));
    const note = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Note" });
    await waitFor(() => expect(document.activeElement).toBe(note));
    expect(note.selectionStart).toBe("Doses".length);
    const more = screen.getByRole("button", { name: "More: Note" });
    act(() => more.focus());
    fireEvent.click(more);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete note" }));
    expect(core.commands.deleteBlock).toHaveBeenCalledWith("n");
  });
  it("a paper's only finding can be deleted too, with Undo (FindingEditor)", async () => {
    await open(paper(), [finding([block("k", "KeyResult", ""), block("t", "Takeaway", "Small")])]);
    const section = screen.getByRole("region", { name: "Findings" });
    fireEvent.click(within(section).getByRole("button", { name: "More: Finding" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete finding" }));
    await waitFor(() => expect(core.commands.deleteFinding).toHaveBeenCalledWith("f1"));
    const said = (shell.toast as ReturnType<typeof vi.fn>).mock.lastCall![0];
    expect(said.text).toBe("Deleted a finding");
    said.action.run();
    expect(core.commands.restoreFinding).toHaveBeenCalledWith("f1");
  });
  it("Esc closes a card from its More too, and folds the picker from any of its rows (D140, D185)", async () => {
    await open(
      paper({ status: "Processed" }),
      [finding([block("t", "Takeaway", "Small"), block("n", "Note", "Doses")])],
      ["m"],
    );
    fireEvent.click(screen.getByText("Doses"));
    const more = await screen.findByRole("button", { name: "More: Note" });
    act(() => more.focus());
    expect(fireEvent.keyDown(more, { key: "Escape" })).toBe(false); // taken: the paper stays
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("group", { name: "Finding: Small" })),
    );
    fireEvent.click(screen.getByRole("button", { name: "Category" }));
    const browse = await screen.findByRole("button", { name: "Browse all categories" });
    act(() => browse.focus());
    expect(fireEvent.keyDown(browse, { key: "Escape" })).toBe(false);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Category" })),
    );
  });
  it("removing a chip says so, with Undo", async () => {
    await open(paper({ status: "Processed" }), [finding([block("t", "Takeaway", "Small")])], ["m"]);
    fireEvent.click(await screen.findByRole("button", { name: "Remove category: Melatonin" }));
    await waitFor(() =>
      expect(shell.toast).toHaveBeenCalledWith(
        expect.objectContaining({ text: "Removed Melatonin" }),
      ),
    );
  });
});

describe("the picker (C9, D175)", () => {
  it("a click on a suggestion's row adds it; a refused write says so, with Retry", async () => {
    core.commands.suggestCategories.mockImplementation(() =>
      Promise.resolve({
        shown: [
          {
            source: "Mesh",
            key: "Melatonin",
            label: "Melatonin",
            category: "m",
            parent: null,
            uses: 4,
          },
        ],
        ignored: [],
      }),
    );
    core.commands.acceptSuggestion.mockImplementationOnce(() => Promise.reject("refused"));
    await open(paper(), [finding([block("t", "Takeaway", "Small")])], []);
    fireEvent.click(await screen.findByRole("button", { name: "Add Melatonin" }));
    expect(await screen.findByText("Couldn't add Melatonin.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(core.commands.acceptSuggestion).toHaveBeenCalledTimes(2));
  });
  it("says when every suggestion is on the paper, not that it has none", async () => {
    const mine = { source: "Mesh", key: "M", label: "Melatonin", category: "m", uses: 1 };
    core.commands.suggestCategories.mockImplementation(() =>
      Promise.resolve({ shown: [{ ...mine, parent: null }], ignored: [] }),
    );
    await open(paper(), [finding([block("t", "Takeaway", "")])], ["m"]);
    expect(await screen.findByText(/^Every suggested category is on this paper\./)).toBeTruthy();
  });
  const topic = {
    source: "OpenalexTopic",
    key: "T1",
    label: "Sleep disorders",
    category: null,
    parent: null,
    uses: 0,
  };
  it("a renamed suggestion follows D174's rules, and a refusal keeps the form", async () => {
    core.commands.suggestCategories.mockImplementation(() =>
      Promise.resolve({ shown: [topic], ignored: [] }),
    );
    await open(paper(), [finding([block("t", "Takeaway", "Small")])], []);
    fireEvent.click(await screen.findByRole("button", { name: "Rename Sleep disorders" }));
    const name = () => screen.getByRole("textbox", { name: "New category" }) as HTMLInputElement;
    const add = () => fireEvent.click(screen.getByRole("button", { name: "Create and add" }));
    fireEvent.change(name(), { target: { value: " " } });
    add();
    expect(screen.getByText("A category needs a name.")).toBeTruthy();
    expect(core.commands.acceptSuggestion).not.toHaveBeenCalled();
    // One you have there is that one, as the core has it (D188).
    core.commands.acceptSuggestion.mockImplementationOnce(() => Promise.reject("refused"));
    fireEvent.change(name(), { target: { value: "Sleep" } });
    add();
    expect(await screen.findByText("Couldn't add Sleep.")).toBeTruthy();
    expect(name().value).toBe("Sleep");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.queryByRole("group", { name: "New category" })).toBeNull());
  });
  it("adding or ignoring a row keeps focus in the picker, and removing a chip goes to the next", async () => {
    core.commands.suggestCategories.mockImplementation(() =>
      Promise.resolve({ shown: [topic, { ...topic, key: "T2", label: "Dreams" }], ignored: [] }),
    );
    await open(paper(), [finding([block("t", "Takeaway", "Small")])], ["m", "e"]);
    const field = await screen.findByRole("textbox", { name: "Find or create a category" });
    const press = async (name: string) => {
      const button = screen.getByRole("button", { name });
      act(() => button.focus());
      await act(async () => void fireEvent.click(button));
    };
    await press("Add Sleep disorders");
    expect(document.activeElement).toBe(field);
    await press("Ignore Dreams");
    expect(document.activeElement).toBe(field);
    await press("Remove category: Melatonin");
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Remove category: Exercise" }),
    );
  });
  it("Create with another accent makes a new one, not yours (D174)", async () => {
    core.commands.categories.mockImplementation(() =>
      Promise.resolve([{ id: "cafe", name: "Café", parent: null, count: 1 }]),
    );
    await open(paper(), [finding([block("t", "Takeaway", "Small")])], []);
    const field = await screen.findByRole("textbox", { name: "Find or create a category" });
    fireEvent.change(field, { target: { value: "Cafe" } });
    fireEvent.click(screen.getByRole("button", { name: 'Create "Cafe"' }));
    expect(await screen.findByRole("group", { name: "New category" })).toBeTruthy();
    expect(core.commands.addToCategory).not.toHaveBeenCalled();
  });
});

const row = (
  id: string,
  title: string,
  categories: string[],
  status: "Inbox" | "Processed" = "Processed",
): PaperRow =>
  ({
    id,
    title,
    authors: [],
    journal: null,
    year: 2020,
    labels,
    status,
    details_verified: true,
    saved_at: Date.UTC(2026, 11, 3),
    inbox_since: Date.UTC(2026, 11, 3),
    categories,
    findings: 1,
    takeaway: true,
    back: false,
    links: 0,
    found_via: null,
  }) as unknown as PaperRow;

describe("the list pane (S8, D186)", () => {
  it("a category shows its sub-categories first, then its papers and theirs", async () => {
    core.commands.vault.mockImplementation(() =>
      Promise.resolve([
        row("a", "In Sleep", ["s"]),
        row("b", "In Melatonin", ["m"]),
        row("x", "Elsewhere", ["e"]),
      ]),
    );
    withShell(<MapPage page="categories" request={{ category: "s" }} />);
    expect(await screen.findByRole("heading", { name: "Sleep" })).toBeTruthy();
    expect(screen.getByText("Sub-categories")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Circadian rhythm/ })).toBeTruthy();
    const grid = await screen.findByRole("grid");
    expect(
      within(grid)
        .getAllByRole("row")
        .map((r) => r.querySelector(".row-title")?.textContent),
    ).toEqual(["In Sleep", "In Melatonin"]);
    expect(screen.getByRole("button", { name: /Categories/ })).toBeTruthy();
  });
  it("the Vault shows every paper after a chip opened a category (D186)", async () => {
    core.commands.vault.mockImplementation(() =>
      Promise.resolve([row("a", "In Sleep", ["s"]), row("x", "Elsewhere", ["e"])]),
    );
    const request = { category: "s" };
    const pane = (view: "vault" | "categories") => (
      <ShellContext.Provider value={shell}>
        <MapPage page={view} request={request} />
      </ShellContext.Provider>
    );
    const { rerender } = render(pane("categories"));
    await screen.findByRole("heading", { name: "Sleep" });
    rerender(pane("vault"));
    expect(screen.getByRole("heading", { name: "Vault" })).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(2);
    rerender(pane("categories"));
    expect(await screen.findByRole("tree")).toBeTruthy();
  });
  it("the year filter waits for a whole year, with the year filter's messages (YearRange, D159)", async () => {
    core.commands.vault.mockImplementation(() => Promise.resolve([row("a", "From 2020", [])]));
    withShell(<MapPage page="vault" request={null} />);
    await screen.findByText("From 2020");
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    const to = await screen.findByRole("textbox", { name: "To year" });
    fireEvent.change(to, { target: { value: "20" } });
    expect(screen.getByRole("alert").textContent).toMatch(/^Use a year from 1800 to/);
    expect(screen.getByText("From 2020")).toBeTruthy();
    fireEvent.change(to, { target: { value: "2019" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("From 2020")).toBeNull();
    expect(screen.getByText("Up to 2019")).toBeTruthy();
  });
  it("filtered to zero offers Clear all", async () => {
    core.commands.vault.mockImplementation(() =>
      Promise.resolve([row("a", "Processed one", ["s"])]),
    );
    withShell(<MapPage page="vault" request={null} />);
    await screen.findByText("Processed one");
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    fireEvent.click(await screen.findByRole("radio", { name: "Inbox" }));
    expect(await screen.findByText("No papers match these filters")).toBeTruthy();
  });
});

describe("a paper from the list pane (S8, D150, D186)", () => {
  const listed = () =>
    core.commands.vault.mockImplementation(() =>
      Promise.resolve([row("p1", "Meta", ["s"]), row("p2", "Next", ["s"])]),
    );
  const openFirst = async (over: Partial<Paper> = {}) => {
    listed();
    core.commands.paper.mockImplementation((id: string) => Promise.resolve(paper({ id, ...over })));
    core.commands.processing.mockImplementation(() =>
      Promise.resolve({ findings: [], categories: [] }),
    );
    withShell(<MapPage page="vault" request={null} />);
    fireEvent.click(await screen.findByText("Meta"));
    await screen.findByRole("heading", { level: 2, name: /Meta-analysis/ });
    return document.querySelector<HTMLElement>(".paper-panel")!;
  };
  const said = () => (shell.toast as ReturnType<typeof vi.fn>).mock.lastCall![0];

  it("Delete can be undone, and focus goes to the next row", async () => {
    const panel = await openFirst();
    fireEvent.click(within(panel).getByRole("button", { name: "More" }));
    core.commands.vault.mockImplementation(() => Promise.resolve([row("p2", "Next", ["s"])]));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    await waitFor(() => expect(said().text).toBe("Moved to Trash"));
    await act(async () => core.send("vaultChanged", null));
    await waitFor(() => expect(document.activeElement?.getAttribute("data-key")).toBe("p2"));
    expect(document.querySelector(".paper-panel")).toBeNull();
    await act(async () => said().action.run());
    expect(core.commands.restorePaper).toHaveBeenCalledWith("p1");
    expect(await screen.findByRole("heading", { level: 2, name: /Meta-analysis/ })).toBeTruthy();
  });

  it("Del on its row does the same, in the Vault and in a category (D265)", async () => {
    listed();
    withShell(<MapPage page="vault" request={null} />);
    const first = (await screen.findByText("Meta")).closest<HTMLElement>("[role=row]")!;
    act(() => first.focus());
    core.commands.vault.mockImplementation(() => Promise.resolve([row("p2", "Next", ["s"])]));
    fireEvent.keyDown(first, { key: "Delete" });
    await waitFor(() => expect(said().text).toBe("Moved to Trash"));
    expect(core.commands.deletePaper).toHaveBeenCalledWith("p1");
    await act(async () => core.send("vaultChanged", null));
    await waitFor(() => expect(document.activeElement?.getAttribute("data-key")).toBe("p2"));
    cleanup();
    withShell(<MapPage page="categories" request={{ category: "s" }} />);
    const next = (await screen.findByText("Next")).closest<HTMLElement>("[role=row]")!;
    fireEvent.keyDown(next, { key: "Delete" });
    expect(core.commands.deletePaper).toHaveBeenLastCalledWith("p2");
  });

  it("a list that can't be read isn't called empty; Retry (D258)", async () => {
    for (const [page, command, title] of [
      ["vault", core.commands.vault, "Couldn't open your vault's list"],
      ["categories", core.commands.categories, "Couldn't open your categories"],
    ] as const) {
      command.mockImplementation(() => Promise.reject("damaged"));
      withShell(<MapPage page={page} request={null} />);
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe(`${title}Nothing in it is lost.Retry`);
      expect(document.querySelector(".list-pane .count")).toBeNull();
      command.mockImplementation(
        () => Promise.resolve(page === "vault" ? [row("p1", "Meta", [])] : nodes) as never,
      );
      fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
      cleanup();
    }
  });

  it("rows don't each listen for changes; More reads its paper again each time", async () => {
    core.commands.vault.mockImplementation(() =>
      Promise.resolve(Array.from({ length: 50 }, (_, i) => row(`p${i}`, `Paper ${i}`, []))),
    );
    withShell(<MapPage page="vault" request={null} />);
    await screen.findByText("Paper 49");
    expect(core.listeners.vaultChanged.length).toBeLessThan(5);
    const more = screen.getAllByRole("button", { name: "More" })[0].closest(".row-more")!;
    fireEvent.pointerEnter(more);
    fireEvent.pointerEnter(more);
    expect(core.commands.paper).toHaveBeenCalledTimes(2);
  });

  it("a hand-entered paper's Edit details and Add a DOI or PMID work here too (D150)", async () => {
    const typed = paper().record;
    const authors = ["Maria Papadopoulou", "ΑΒ Παπαδόπουλος", "J.A. van der Berg"];
    const panel = await openFirst({
      details_verified: false,
      record: {
        ...typed,
        sources: [],
        doi: null,
        pmid: null,
        url: null,
        authors: authors.map((name) => ({ name, orcid: null })),
      },
    });
    fireEvent.click(within(panel).getByRole("button", { name: "Add a DOI or PMID" }));
    const popover = await screen.findByRole("dialog", { name: "Add by DOI or PMID" });
    // A PMID another paper has is refused, and nothing is looked up (F-03).
    core.commands.recognize.mockResolvedValue({ id: { kind: "Pmid", value: "1" } });
    const refusal = "Another paper in your vault has this identifier.";
    core.commands.editManual.mockResolvedValue({
      id: null,
      errors: [{ field: "Doi", message: refusal }],
    });
    fireEvent.change(within(popover).getByRole("textbox"), { target: { value: "PMID 1" } });
    await within(popover).findByText("Looks like a PMID");
    fireEvent.click(within(popover).getByRole("button", { name: "Add and look it up" }));
    await waitFor(() => expect(shell.toast).toHaveBeenCalledWith({ text: refusal, icon: "error" }));
    expect(core.commands.refreshDetails).not.toHaveBeenCalled();
    fireEvent.click(within(panel).getByRole("button", { name: "Edit details" }));
    const form = await screen.findByRole("complementary", { name: "Edit details" });
    // As typed: no first name cut to an initial, none of the initials lost.
    expect(within(form).getByLabelText<HTMLInputElement>("Authors").value).toBe(
      "Maria Papadopoulou, Παπαδόπουλος ΑΒ, van der Berg J.A.",
    );
    fireEvent.change(within(form).getByLabelText(/Title/), { target: { value: "Changed" } });
    // Another row asks first; Keep editing keeps the form.
    fireEvent.click(screen.getByText("Next"));
    const ask = await screen.findByRole("dialog", { name: "Discard this paper?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Keep editing" }));
    expect(screen.getByRole("complementary", { name: "Edit details" })).toBeTruthy();
    core.commands.editManual.mockResolvedValue({ id: "p1", errors: [] });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("heading", { level: 2, name: /Meta-analysis/ });
  });
});

describe("the category tree (C8, D173, D174, D181)", () => {
  it("is alphabetical, and its keys follow the tree pattern: → opens, ← goes to the parent, F2 renames", async () => {
    withShell(<MapPage page="categories" request={null} />);
    const tree = await screen.findByRole("tree");
    const items = await within(tree).findAllByRole("treeitem");
    expect(items.map((i) => i.getAttribute("aria-label"))).toEqual([
      "Exercise, 1 paper",
      "Sleep, 3 papers",
      "Circadian rhythm, 2 papers",
      "Melatonin, 1 paper",
    ]);
    fireEvent.keyDown(items[1], { key: "ArrowLeft" });
    expect(within(tree).getAllByRole("treeitem")).toHaveLength(2);
    fireEvent.keyDown(within(tree).getAllByRole("treeitem")[1], { key: "F2" });
    expect(await screen.findByRole("textbox", { name: "Rename Sleep" })).toBeTruthy();
  });
  it("its menu's keys are the menu's own, and focus stays in the tree (Menu, C8)", async () => {
    withShell(<MapPage page="categories" request={null} />);
    const tree = await screen.findByRole("tree");
    const items = () => within(tree).getAllByRole("treeitem");
    await within(tree).findByRole("treeitem", { name: /Sleep/ });
    const focusName = () => document.activeElement?.getAttribute("aria-label");
    act(() => items()[1].focus());
    fireEvent.contextMenu(items()[1]); // a right-click, Shift F10 or the Menu key
    const rename = screen.getByRole("menuitem", { name: "RenameF2" });
    expect(fireEvent.keyDown(rename, { key: "Enter" })).toBe(true); // left to the menu's button
    expect(screen.getByRole("heading", { name: "Categories" })).toBeTruthy();
    fireEvent.click(rename);
    const field = screen.getByRole("textbox", { name: "Rename Sleep" });
    fireEvent.change(field, { target: { value: "Sleep health" } });
    await act(async () => void fireEvent.keyDown(field, { key: "Enter" }));
    expect(core.commands.renameCategory).toHaveBeenCalledWith("s", "Sleep health");
    expect(focusName()).toBe("Sleep, 3 papers");
    // Deleting goes to the next row outside it, else the one above.
    core.commands.deleteCategory.mockResolvedValue({ categories: 3, papers_back: 0 });
    await act(async () => void fireEvent.keyDown(items()[1], { key: "Delete" }));
    expect(focusName()).toBe("Exercise, 1 paper");
    // A new one gets the focus once it's in the tree.
    fireEvent.click(screen.getByRole("button", { name: "New category" }));
    const name = screen.getByRole("textbox", { name: "New category" });
    fireEvent.change(name, { target: { value: "Work" } });
    await act(async () => void fireEvent.keyDown(name, { key: "Enter" }));
    core.commands.categories.mockImplementation(() =>
      Promise.resolve([...nodes, { id: "new", name: "Work", parent: null, count: 0 }]),
    );
    await act(async () => core.send("vaultChanged", null));
    expect(focusName()).toBe("Work, 0 papers");
  });
  it("coming back from a category keeps your place (D173)", async () => {
    withShell(<MapPage page="categories" request={null} />);
    const tree = await screen.findByRole("tree");
    fireEvent.click(await within(tree).findByRole("treeitem", { name: /Circadian/ }));
    // Its title takes the focus, so Backspace goes back one level from there (D186).
    const title = await screen.findByRole("heading", { name: "Circadian rhythm" });
    expect(document.activeElement).toBe(title);
    fireEvent.keyDown(title, { key: "Backspace" });
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Sleep" }));
    fireEvent.click(screen.getByRole("button", { name: "Categories" }));
    const back = await screen.findByRole("treeitem", { selected: true });
    expect(back.getAttribute("aria-label")).toBe("Sleep, 3 papers");
    expect(document.activeElement).toBe(back);
  });
  it("a drag over its own sub-category says why it can't go there (F-09)", async () => {
    withShell(<MapPage page="categories" request={null} />);
    const tree = await screen.findByRole("tree");
    const [, sleep, circadian] = await within(tree).findAllByRole("treeitem");
    const dataTransfer = { dropEffect: "" };
    fireEvent.dragStart(sleep, { dataTransfer });
    fireEvent.dragOver(circadian, { dataTransfer });
    expect(dataTransfer.dropEffect).toBe("none");
    expect(screen.getByRole("tooltip").textContent).toBe(
      "Can't move Sleep into its own sub-category",
    );
    fireEvent.dragEnd(sleep, { dataTransfer });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
  it("a move offers Undo, and a drop the core refuses says why (D174)", async () => {
    withShell(<MapPage page="categories" request={null} />);
    const tree = await screen.findByRole("tree");
    const [exercise, sleep] = await within(tree).findAllByRole("treeitem");
    const dataTransfer = {};
    const drop = async () => {
      fireEvent.dragStart(exercise, { dataTransfer });
      await act(async () => void fireEvent.drop(sleep, { dataTransfer }));
    };
    const said = () => (shell.toast as ReturnType<typeof vi.fn>).mock.lastCall![0];
    await drop();
    expect(core.commands.moveCategory).toHaveBeenLastCalledWith("e", "s");
    expect(said().text).toBe("Moved Exercise to Sleep");
    said().action.run();
    expect(core.commands.moveCategory).toHaveBeenLastCalledWith("e", null);
    const refusal = "There's already a category called Exercise here.";
    core.commands.moveCategory.mockImplementationOnce(() => Promise.reject(refusal));
    await drop();
    expect(said()).toEqual({ text: `Couldn't move Exercise. ${refusal}`, icon: "error" });
  });
  it('Delete never asks; Undo restores it, and a taken name comes back as "Sleep (2)" with Rename', async () => {
    core.commands.deleteCategory.mockImplementation(() =>
      Promise.resolve({ categories: 3, papers_back: 2 }),
    );
    core.commands.restoreCategory.mockImplementation(() =>
      Promise.resolve({ name: "Sleep", renamed: "Sleep (2)" }),
    );
    withShell(<MapPage page="categories" request={null} />);
    const tree = await screen.findByRole("tree");
    const sleep = (await within(tree).findAllByRole("treeitem"))[1];
    fireEvent.keyDown(sleep, { key: "Delete" });
    await waitFor(() =>
      expect(shell.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          text: "Moved Sleep and its 2 sub-categories to Trash. 2 papers are back in the Inbox.",
        }),
      ),
    );
    const undo = (shell.toast as ReturnType<typeof vi.fn>).mock.calls[0][0].action;
    await act(async () => undo.run());
    expect(shell.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: "Restored Sleep as “Sleep (2)”: there's already a Sleep here.",
        action: expect.objectContaining({ label: "Rename" }),
      }),
    );
    // Wherever you are by then, Rename opens the tree with that row renaming (D181).
    (shell.toast as ReturnType<typeof vi.fn>).mock.lastCall![0].action.run();
    expect(shell.go).toHaveBeenCalledWith("categories", { rename: "s" });
  });
});
