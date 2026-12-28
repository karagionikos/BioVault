// @vitest-environment jsdom
// Step 1.6's interface (docs/09 § UI): Related while processing (C12, D201, D222), the hint at save, vault
// search (S8, D211), Home's switch (D99) and the line that says how far your vault has been read (D223).
// The core is a small one in memory, kept to the command contract.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Ref = { kind: "Paper" | "Finding" | "Lead"; id: string };
type Piece = { text: string; hit: boolean };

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
  const send = (name: string, payload: unknown) => listeners[name]?.forEach((h) => h({ payload }));
  const labels = {
    study_type: "rct",
    species: "human",
    peer_review: "peer_reviewed",
    retraction: "none",
  };
  const papers: Record<string, string> = {
    p1: "Melatonin for sleep",
    p2: "Efficacy of melatonin",
    p3: "Insomnia guideline",
  };
  const state = {
    links: [] as { id: string; kind: string; from: Ref; to: Ref }[],
    resolved: null as string | null,
    status: "Inbox",
    related: [] as unknown[],
    hits: [] as unknown[],
    more: false,
    reading: { model: true, read: 3, total: 3 },
  };
  const row = (id: string) => ({
    id,
    title: papers[id],
    authors: ["Fiona Auld"],
    journal: "Sleep",
    year: 2017,
    labels,
    status: "Processed",
    details_verified: true,
    saved_at: 1,
    inbox_since: 1,
    categories: [],
    findings: 1,
    takeaway: true,
    back: false,
    links: 0,
    found_via: null,
  });
  const lead = () => ({
    id: "l1",
    text: "Low doses work as well",
    text_version: "v1",
    state: state.resolved ? "Resolved" : "Open",
    noted_at: 1,
    resolved_at: null,
    resolved_by: null,
    attachments: 0,
    deleted: false,
  });
  const end = (r: Ref) => ({
    ...r,
    text:
      r.kind === "Paper"
        ? papers[r.id]
        : r.kind === "Lead"
          ? "Low doses work as well"
          : "Slept better",
    paper: r.kind === "Lead" ? null : r.kind === "Finding" ? "p3" : r.id,
    number: r.kind === "Finding" ? 2 : null,
    authors: r.kind === "Lead" ? [] : ["Fiona Auld"],
    year: 2017,
    status: r.kind === "Lead" ? null : "Processed",
    retraction: "none",
    lead: r.kind === "Lead" ? (state.resolved ? "Resolved" : "Open") : null,
    resolved_by: r.kind === "Lead" ? state.resolved : null,
  });
  /** Suggested: papers with "p", findings with "f", the lead with "l". */
  const suggest = (id: string) => {
    const kind = id[0] === "p" ? "Paper" : id[0] === "f" ? "Finding" : "Lead";
    const e = end({ kind, id });
    return {
      end: e,
      paper: e.paper ? row(e.paper) : null,
      lead: kind === "Lead" ? lead() : null,
      why: [{ reason: "SimilarMeaning", name: null }],
    };
  };
  const hit = (id: string, over: object = {}) => ({
    paper: id[0] === "p" ? row(id) : null,
    lead: id[0] === "l" ? lead() : null,
    title: [{ text: id[0] === "p" ? papers[id] : "Low doses work as well", hit: false }],
    matched: id[0] === "p" ? "Title" : "Claim",
    finding: null,
    number: null,
    snippet: [] as Piece[],
    ...over,
  });
  const outLink = (l: (typeof state.links)[number]) => ({
    ...l,
    from: end(l.from),
    to: end(l.to),
    note: "",
    note_version: "v1",
    created_at: 1,
  });
  const done = <T,>(value: T) => {
    setTimeout(() => send("vaultChanged", null));
    return Promise.resolve(value);
  };
  const commands = {
    appState: vi.fn(() =>
      Promise.resolve({
        vault_error: null,
        counts: { papers: 3, inbox: 1, last_saved: null },
        version: "0.8.0",
        name: null,
        setup: "Done",
      }),
    ),
    settings: vi.fn(() => Promise.resolve({ email: "a", refused: [] })),
    online: vi.fn(() => Promise.resolve(true)),
    recentSearches: vi.fn(() => Promise.resolve([])),
    search: vi.fn(() => Promise.resolve(null)),
    check: vi.fn(() => Promise.resolve(null)),
    saveResult: vi.fn(() => Promise.resolve("p1")),
    recognize: vi.fn(() => Promise.resolve({ id: null, maybe_pmid: null })),
    openLink: vi.fn(() => Promise.resolve(null)),
    // The map has tests of its own (map.test.tsx): here it never answers.
    map: vi.fn(() => new Promise<never>(() => {})),
    vault: vi.fn(() => Promise.resolve(Object.keys(papers).map(row))),
    inbox: vi.fn(() => Promise.resolve([])),
    categories: vi.fn(() =>
      Promise.resolve([{ id: "c1", name: "Recovery", parent: null, count: 1 }]),
    ),
    suggestCategories: vi.fn(() => Promise.resolve({ shown: [], ignored: [] })),
    paper: vi.fn((id: string) =>
      Promise.resolve({
        id,
        record: {
          sources: ["PubMed"],
          title: papers[id],
          authors: [{ name: "Elisa Ferracioli-Oda", orcid: null }],
          abstract_parts: [],
          abstract: "",
          trial_ids: [],
          labels,
        },
        labels,
        own: {},
        status: id === "p1" ? state.status : "Processed",
        details_verified: true,
        saved_at: 1,
        read: null,
        back: false,
        deleted: false,
      }),
    ),
    processing: vi.fn((id: string) =>
      Promise.resolve({
        findings:
          id === "p3"
            ? ["f1", "f2"].map((f) => ({
                id: f,
                blocks: [
                  {
                    id: `${f}t`,
                    kind: "Takeaway",
                    text: "Slept better",
                    parent: null,
                    version: "v",
                  },
                ],
              }))
            : [],
        categories: [],
      }),
    ),
    links: vi.fn(() => Promise.resolve(state.links.map(outLink))),
    attachments: vi.fn(() => Promise.resolve([])),
    lead: vi.fn(() => Promise.resolve(lead())),
    leads: vi.fn(() => Promise.resolve([])),
    deletePaper: vi.fn(() => Promise.resolve(null)),
    deleteLink: vi.fn(() => {
      state.links = [];
      state.resolved = null;
      return done(null);
    }),
    related: vi.fn((): Promise<unknown> => Promise.resolve(state.related)),
    linkRelated: vi.fn(
      (...[paper, , shown, kind]: [string, string, { node: Ref }, string, boolean, string]) => {
        const made = {
          id: "k1",
          kind,
          from: { kind: "Paper" as const, id: paper },
          to: shown.node,
        };
        state.links = [made];
        if (shown.node.kind === "Lead") state.resolved = "k1";
        return done({ link: outLink(made), resolved: state.resolved });
      },
    ),
    dismissRelated: vi.fn((): Promise<unknown> => Promise.resolve(null)),
    restoreRelated: vi.fn(() => Promise.resolve(null)),
    ignoreRelated: vi.fn<(...asked: unknown[]) => Promise<null>>(() => Promise.resolve(null)),
    reading: vi.fn(() => Promise.resolve(state.reading)),
    searchVault: vi.fn<(...asked: unknown[]) => Promise<unknown>>(() =>
      Promise.resolve({
        hits: state.hits,
        matches: (state.hits as ReturnType<typeof hit>[]).map((h) => (h.lead ?? h.paper)!.id),
        more: state.more,
      }),
    ),
  };
  return {
    state,
    send,
    suggest,
    hit,
    commands,
    events: {
      vaultChanged: on("vaultChanged"),
      detailsEvent: on("detailsEvent"),
      searchEvent: on("searchEvent"),
      lookupEvent: on("lookupEvent"),
      exportEvent: on("lookupEvent"),
      importEvent: on("lookupEvent"),
      readingEvent: on("readingEvent"),
    },
  };
});
vi.mock("./bindings.gen", () => core);

import App from "./App";
import { PaperPanel } from "./components/PaperPanel";
import { ReadingProvider } from "./components/Reading";
import { FindPapers } from "./pages/FindPapers";
import { closing, leftRelated, ShellContext, type Shell } from "./state";

const { state, commands, send, suggest, hit } = core;
const shell: Shell = {
  toast: vi.fn(),
  go: vi.fn(),
  openSettings: vi.fn(),
  online: true,
  reportOffline: vi.fn(),
  emailSaved: true,
};
const toasts = shell.toast as ReturnType<typeof vi.fn>;
const lastToast = () =>
  toasts.mock.lastCall?.[0] as { text: string; action: { run: () => void } } | undefined;

/** Every row is on the screen; `see` lets its second pass. */
class Seen {
  tell: (entries: { target: Element; isIntersecting: boolean }[]) => void;
  constructor(tell: Seen["tell"]) {
    this.tell = tell;
  }
  observe(target: Element) {
    this.tell([{ target, isIntersecting: true }]);
  }
  disconnect() {}
}

beforeEach(() => {
  Object.assign(state, {
    links: [],
    resolved: null,
    status: "Inbox",
    related: [],
    hits: [],
    more: false,
    reading: { model: true, read: 3, total: 3 },
  });
  Object.values(commands).forEach((f) => f.mockClear());
  toasts.mockClear();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  leftRelated.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const openPaper = async (props: object = {}) => {
  const view = render(
    <ReadingProvider>
      <ShellContext.Provider value={shell}>
        <PaperPanel
          target={{ kind: "paper", id: "p1" }}
          editing={null}
          onEditing={() => {}}
          focusKey={1}
          onClose={() => {}}
          {...props}
        />
      </ShellContext.Provider>
    </ReadingProvider>,
  );
  await screen.findByRole("region", { name: "Related" });
  return view;
};
const related = () => within(screen.getByRole("region", { name: "Related" }));
const names = () =>
  related()
    .queryAllByRole("row")
    .filter((r) => !r.classList.contains("leaving"))
    .map((r) => r.querySelector(".row-title")!.textContent);

describe("Related (C12, D201)", () => {
  it("sits between Findings and Categories once you process, after the abstract before", async () => {
    await openPaper();
    const order = () =>
      [...document.querySelectorAll(".paper-section")].map((s) => s.getAttribute("aria-label"));
    expect(order()).toEqual(["Abstract", "Related", "Links", "Attachments"]);
    fireEvent.click(screen.getByRole("button", { name: "Process" }));
    expect(order()).toEqual([
      "Findings",
      "Related",
      "Categories",
      "Links",
      "Attachments",
      "Abstract",
    ]);
    // Asked once: the section kept what it had.
    expect(commands.related).toHaveBeenCalledTimes(1);
  });

  it("shows a paper, a finding and a lead, each with why, and says how many", async () => {
    state.related = ["p2", "f2", "l1"].map(suggest);
    await openPaper();
    await waitFor(() =>
      expect(names()).toEqual(["Efficacy of melatonin", "Slept better", "Low doses work as well"]),
    );
    expect(related().getByText("Finding 2 of Auld 2017", { exact: false })).toBeTruthy();
    expect(related().getByRole("row", { name: "Lead, open: Low doses work as well" })).toBeTruthy();
    expect(related().getAllByText("Similar meaning")).toHaveLength(3);
    expect(related().getByRole("status").textContent).toBe("3 related in your vault");
  });

  it("Link asks how, both ends known, and the row stays and says so; Undo brings it back", async () => {
    state.related = ["p2", "l1"].map(suggest);
    await openPaper();
    const row = await related().findByRole("row", { name: /^Lead/ });
    fireEvent.click(within(row).getByRole("button", { name: "Link" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Link to" }));
    fireEvent.click(dialog.getByRole("radio", { name: /Supports/ }));
    fireEvent.click(dialog.getByRole("button", { name: "Link" }));
    expect(await related().findByText("Linked · Supports · resolved this lead")).toBeTruthy();
    expect(commands.linkRelated).toHaveBeenCalledWith(
      "p1",
      "Processing",
      { node: { kind: "Lead", id: "l1" }, rank: 2 },
      "Supports",
      false,
      "",
    );
    expect(lastToast()!.text).toBe("Resolved");
    // The answered row has no buttons left, and keeps the focus.
    expect(within(row).queryByRole("button")).toBeNull();
    expect(document.activeElement).toBe(row);
    expect(names()).toHaveLength(2);
    await act(async () => lastToast()!.action.run());
    expect(await within(row).findByRole("button", { name: "Link" })).toBeTruthy();
  });

  it("Link keeps its row when your vault answers under the open picker", async () => {
    leftRelated.set("p1", ["p2", "l1"].map(suggest) as never);
    let answer: (found: unknown) => void = () => {};
    commands.related.mockReturnValueOnce(new Promise((r) => (answer = r)));
    await openPaper();
    const row = await related().findByRole("row", { name: /^Lead/ });
    fireEvent.click(within(row).getByRole("button", { name: "Link" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Link to" }));
    await act(async () => answer(["p2", "l1"].map(suggest)));
    fireEvent.click(dialog.getByRole("radio", { name: /Supports/ }));
    fireEvent.click(dialog.getByRole("button", { name: "Link" }));
    await waitFor(() => expect(lastToast()?.text).toBe("Resolved"));
  });

  it("Not related folds the row away, moves the focus on, and Undo puts it back in its place", async () => {
    state.related = ["p2", "l1"].map(suggest);
    await openPaper();
    const first = (await related().findAllByRole("row"))[0];
    fireEvent.click(within(first).getByRole("button", { name: "Not related" }));
    expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^Lead/);
    await waitFor(() => expect(lastToast()?.text).toBe("Marked not related"));
    expect(commands.dismissRelated).toHaveBeenCalledWith("p1", "Processing", {
      node: { kind: "Paper", id: "p2" },
      rank: 1,
    });
    expect(names()).toEqual(["Low doses work as well"]);
    await act(async () => lastToast()!.action.run());
    expect(names()).toEqual(["Efficacy of melatonin", "Low doses work as well"]);
    expect(commands.restoreRelated).toHaveBeenCalledWith("p1", { kind: "Paper", id: "p2" });
  });

  it("an answer that wasn't kept puts the row back and says so", async () => {
    state.related = [suggest("p2")];
    commands.dismissRelated.mockRejectedValueOnce("refused");
    await openPaper();
    fireEvent.click(await related().findByRole("button", { name: "Not related" }));
    await waitFor(() =>
      expect(lastToast()?.text).toBe("Couldn't mark it not related. Nothing changed."),
    );
    expect(names()).toEqual(["Efficacy of melatonin"]);
    // Retry does the same again (D267).
    const { action } = lastToast() as unknown as { action: { label: string; run: () => void } };
    expect(action.label).toBe("Retry");
    await act(async () => action.run());
    await waitFor(() => expect(lastToast()?.text).toBe("Marked not related"));
  });

  it("everything answered, it says what you did, and the section keeps the focus", async () => {
    state.related = [suggest("p2")];
    await openPaper();
    const button = await related().findByRole("button", { name: "Not related" });
    button.focus();
    fireEvent.click(button);
    expect(await related().findByText("Nothing more to suggest")).toBeTruthy();
    expect(related().getByText(/^You set 1 aside\./)).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(related().getByRole("button", { name: "Related" })),
    );
  });

  it("nothing related: it says when something will be; a failure offers Retry", async () => {
    commands.related.mockRejectedValueOnce("damaged");
    await openPaper();
    fireEvent.click(await related().findByRole("button", { name: "Retry" }));
    expect(await related().findByText("Nothing related yet")).toBeTruthy();
  });

  it("the keyboard alone: → to its buttons, Enter opens it, Back finds the rest there", async () => {
    state.related = ["p2", "l1"].map(suggest);
    await openPaper();
    const [first, second] = await related().findAllByRole("row");
    expect([first.tabIndex, second.tabIndex]).toEqual([0, -1]);
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(document.activeElement?.textContent).toBe("Link");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement?.textContent).toBe("Not related");
    // Shift F10 opens a row's More: these rows have none, and nothing is answered by mistake.
    fireEvent.keyDown(document.activeElement!, { key: "F10", shiftKey: true });
    expect(commands.dismissRelated).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: "Enter" });
    const back = await screen.findByRole("button", { name: /^Back to/ });
    await waitFor(() => expect(commands.related).toHaveBeenLastCalledWith("p2"));
    let answer: (found: unknown) => void = () => {};
    commands.related.mockReturnValueOnce(new Promise((r) => (answer = r)));
    fireEvent.click(back);
    // There at once, before your vault answers; then without the one deleted since.
    await waitFor(() => expect(names()).toHaveLength(2));
    await act(async () => answer([suggest("l1")]));
    expect(names()).toEqual(["Low doses work as well"]);
  });

  it("a processed paper's section waits folded, and remembers on its own", async () => {
    state.status = "Processed";
    state.related = [suggest("p2")];
    const { unmount } = await openPaper();
    const toggle = () => related().getByRole("button", { name: /^Related/ });
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    await waitFor(() => expect(toggle().textContent).toBe("Related1"));
    fireEvent.click(toggle());
    unmount();
    await openPaper();
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
  });
});

describe("what you leave unanswered (D66, D222)", () => {
  it("is logged once you've had it on the screen, on leaving the paper or closing the window", async () => {
    vi.stubGlobal("IntersectionObserver", Seen);
    state.related = ["p2", "l1"].map(suggest);
    const { unmount } = await openPaper();
    const first = (await related().findAllByRole("row"))[0];
    vi.useFakeTimers();
    // A row answered isn't unanswered.
    await act(async () =>
      fireEvent.click(within(first).getByRole("button", { name: "Not related" })),
    );
    await act(() => vi.advanceTimersByTimeAsync(10));
    await act(() => vi.advanceTimersByTimeAsync(1500));
    act(() => closing.forEach((tell) => tell()));
    const lead = { node: { kind: "Lead", id: "l1" }, rank: 2 };
    expect(commands.ignoreRelated.mock.calls).toEqual([["p1", "Processing", [lead]]]);
    // Told once: leaving after it says nothing twice.
    unmount();
    expect(commands.ignoreRelated).toHaveBeenCalledTimes(1);
  });

  it("never seen, never logged", async () => {
    vi.stubGlobal("IntersectionObserver", Seen);
    state.related = [suggest("p2")];
    const { unmount } = await openPaper();
    await related().findAllByRole("row");
    unmount();
    expect(commands.ignoreRelated).not.toHaveBeenCalled();
  });
});

describe("while your vault is being read (D223)", () => {
  it("Related says how far, and adds what the rest brings at the end", async () => {
    state.reading = { model: true, read: 1, total: 3 };
    state.related = [suggest("l1")];
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openPaper();
    await waitFor(() => expect(names()).toHaveLength(1));
    // A moment's reading says nothing.
    expect(related().queryByText(/^Still reading/)).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(1600));
    expect(
      related().getByText(/^Still reading your vault for meaning: 1 of 3 papers\./),
    ).toBeTruthy();
    state.related = ["p2", "l1"].map(suggest);
    await act(async () => send("readingEvent", { model: true, read: 3, total: 3 }));
    // The better match joins the end: nothing on the screen moves.
    await waitFor(() =>
      expect(names()).toEqual(["Low doses work as well", "Efficacy of melatonin"]),
    );
    expect(related().queryByText(/^Still reading/)).toBeNull();
  });

  it("without the model it says meaning is off", async () => {
    state.reading = { model: false, read: 0, total: 3 };
    await openPaper();
    expect(
      await related().findByText("Suggestions by meaning are off: their model isn't installed."),
    ).toBeTruthy();
  });
});

describe("the hint at save (D201)", () => {
  const find = async () => {
    render(
      <ShellContext.Provider value={shell}>
        <FindPapers active request={null} focusKey={1} />
      </ShellContext.Provider>,
    );
    const box = screen.getByRole("searchbox");
    fireEvent.change(box, { target: { value: "melatonin" } });
    fireEvent.submit(box.closest("form")!);
    await waitFor(() => expect(commands.search).toHaveBeenCalled());
    const [, number] = commands.search.mock.lastCall as unknown as [string, number];
    const paper = await commands.paper("p1");
    act(() =>
      send("searchEvent", {
        search: number,
        update: { results: [{ ...paper.record, likely: [] }], pending: [], failed: [], pages: [] },
        marks: [null],
      }),
    );
  };

  it("comes with the row's other offer once your vault has answered, and opens Related", async () => {
    state.related = ["p2", "l1"].map(suggest);
    let answer: (found: unknown) => void = () => {};
    commands.related.mockReturnValueOnce(new Promise((r) => (answer = r)));
    await find();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved");
    // One line, whole: nothing under the row moves twice.
    expect(screen.queryByText("Add where you found it")).toBeNull();
    await act(async () => answer(state.related));
    expect(screen.getByText("Add where you found it")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "2 related in your vault" }));
    await waitFor(() => expect(document.activeElement).toBe(related().queryAllByRole("row")[0]));
    fireEvent.click(related().getAllByRole("button", { name: "Not related" })[0]);
    expect((commands.dismissRelated.mock.lastCall as unknown[])[1]).toBe("OnSave");
  });

  it("isn't there when nothing is related", async () => {
    await find();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Add where you found it")).toBeTruthy();
    expect(screen.queryByText(/related in your vault/)).toBeNull();
  });
});

describe("vault search (S8, D211)", () => {
  const openApp = async (page = "Vault") => {
    render(
      <ReadingProvider>
        <App />
      </ReadingProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: page }));
  };
  const field = (name = "Search your vault") =>
    within(document.querySelector<HTMLElement>(".list-pane")!).findByRole<HTMLInputElement>(
      "searchbox",
      { name },
    );
  const type = async (words: string) => {
    const input = await field();
    fireEvent.change(input, { target: { value: words } });
    return input;
  };
  const results = () =>
    [...document.querySelectorAll(".list-pane [role=row]")].map(
      (r) => r.querySelector(".row-title")!.textContent,
    );

  it("one list, best match first, each saying where; your words marked", async () => {
    state.hits = [
      hit("p3", {
        matched: "Takeaway",
        finding: "f2",
        number: 2,
        snippet: [
          { text: "Slept ", hit: false },
          { text: "better", hit: true },
        ],
      }),
      hit("l1", {
        title: [
          { text: "Low doses", hit: true },
          { text: " work", hit: false },
        ],
      }),
      hit("p2", { matched: "Meaning" }),
    ];
    await openApp();
    await type("better");
    expect(await screen.findByText("3 results · best match first")).toBeTruthy();
    expect(commands.searchVault).toHaveBeenLastCalledWith("better", null, true);
    expect(results()).toEqual(["Insomnia guideline", "Low doses work", "Efficacy of melatonin"]);
    const lines = [...document.querySelectorAll(".match-line")].map((l) => l.textContent);
    expect(lines).toEqual(["Finding 2 · Takeaway · Slept better", "Claim", "Similar meaning"]);
    expect([...document.querySelectorAll("mark")].map((m) => m.textContent)).toEqual([
      "better",
      "Low doses",
    ]);
    expect(document.querySelector(".match-line .yours")?.textContent).toBe("Slept better");
  });

  it("the keyboard alone: / , words, ↓, and Enter lands on the finding they're in", async () => {
    state.hits = [hit("p3", { matched: "Takeaway", finding: "f2", number: 2 })];
    await openApp();
    await field();
    fireEvent.keyDown(document.body, { key: "/" });
    expect(document.activeElement).toBe(await field());
    const input = await type("slept");
    await screen.findByText("1 result · best match first");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    const row = document.querySelector<HTMLElement>(".list-pane [role=row]")!;
    expect(document.activeElement).toBe(row);
    // ↑ from the first row goes back to the field.
    fireEvent.keyDown(row, { key: "ArrowUp" });
    expect(document.activeElement).toBe(input);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(row, { key: "Enter" });
    await waitFor(() => expect((document.activeElement as HTMLElement).dataset.finding).toBe("f2"));
    expect(document.activeElement!.className).toContain("found");
  });

  it("Ctrl F stays in an open dialog", async () => {
    await openApp();
    await field();
    fireEvent.keyDown(document.body, { key: "?" });
    const dialog = await screen.findByRole("dialog");
    fireEvent.keyDown(document.activeElement!, { key: "f", ctrlKey: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("an author's match reads as in the row, the surname marked", async () => {
    state.hits = [
      hit("p3", {
        matched: "Authors",
        snippet: [
          { text: "Dieter Riemann", hit: true },
          { text: "Colin A. Espie", hit: false },
        ],
      }),
    ];
    await openApp();
    await type("riemann");
    await waitFor(() => expect(results()).toHaveLength(1));
    const line = document.querySelector(".match-line")!;
    expect(line.textContent).toBe("Authors · Riemann D, Espie CA");
    expect([...line.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["Riemann"]);
  });

  it("↑ ↓ through the results show the paper and keep the focus in the list", async () => {
    state.hits = [hit("p2"), hit("p3", { matched: "Takeaway", finding: "f2", number: 2 })];
    await openApp();
    const input = await type("sleep");
    await screen.findByText("2 results · best match first");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.click(document.activeElement!);
    await screen.findByRole("region", { name: "Links" });
    const rows = document.querySelectorAll<HTMLElement>(".list-pane [role=row]");
    rows[0].focus();
    fireEvent.keyDown(rows[0], { key: "ArrowDown" });
    await waitFor(() =>
      expect(document.querySelector('[data-finding="f2"]')?.className).toContain("found"),
    );
    expect(document.activeElement).toBe(rows[1]);
  });

  it("Esc clears the words, then leaves the field; the vault is there again", async () => {
    state.hits = [hit("p2")];
    await openApp();
    const input = await type("efficacy");
    await screen.findByText("1 result · best match first");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input.value).toBe("");
    expect(screen.getByText("3 papers · newest saved first")).toBeTruthy();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(document.activeElement?.getAttribute("role")).toBe("row");
  });

  it("nothing found: the same words go to Find papers", async () => {
    await openApp();
    await type("creatine loading");
    expect(
      await screen.findByText("Nothing in your vault matches “creatine loading”"),
    ).toBeTruthy();
    fireEvent.click(
      within(document.querySelector<HTMLElement>(".list-pane")!).getByRole("button", {
        name: "Find papers",
      }),
    );
    await waitFor(() =>
      expect(commands.search).toHaveBeenCalledWith("creatine loading", expect.any(Number)),
    );
  });

  it("in a category it looks there, and offers the whole vault with the same words", async () => {
    state.hits = [{ ...hit("p2"), paper: { ...hit("p2").paper, categories: ["c1"] } }];
    await openApp("Categories");
    fireEvent.click(await screen.findByRole("treeitem", { name: /Recovery/ }));
    fireEvent.change(await field("Search Recovery"), { target: { value: "sleep" } });
    expect(await screen.findByText("1 result in Recovery · best match first")).toBeTruthy();
    expect(commands.searchVault).toHaveBeenLastCalledWith("sleep", "c1", true);
    fireEvent.click(screen.getByRole("button", { name: "Search all of your vault for “sleep”" }));
    await waitFor(() => expect(commands.searchVault).toHaveBeenLastCalledWith("sleep", null, true));
    const input = await field();
    expect(input.value).toBe("sleep");
    expect(document.activeElement).toBe(input);
  });

  it("asked again, the rows keep their order; an older answer never replaces a newer one", async () => {
    state.hits = [hit("p2"), hit("p3")];
    await openApp();
    await type("sleep");
    await waitFor(() => expect(results()).toEqual(["Efficacy of melatonin", "Insomnia guideline"]));
    state.hits = [hit("p1"), hit("p3"), hit("p2")];
    await act(async () => send("vaultChanged", null));
    await waitFor(() => expect(results()).toHaveLength(3));
    expect(results()[0]).toBe("Efficacy of melatonin");
    let late: (found: unknown) => void = () => {};
    commands.searchVault.mockReturnValueOnce(new Promise((r) => (late = r)));
    await type("slee");
    await waitFor(() => expect(commands.searchVault.mock.lastCall![0]).toBe("slee"));
    state.hits = [hit("p1")];
    await type("sl");
    await waitFor(() => expect(results()).toEqual(["Melatonin for sleep"]));
    await act(async () => late({ hits: [hit("p2")], matches: ["p2"], more: false }));
    expect(results()).toEqual(["Melatonin for sleep"]);
  });

  it("a filter leaves the leads out; past 200 it says so; a failure offers Retry", async () => {
    state.hits = [hit("p2"), hit("l1")];
    state.more = true;
    await openApp();
    await type("sleep");
    expect(await screen.findByText(/^That's the 200 best matches\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    fireEvent.click(await screen.findByRole("radio", { name: "Processed" }));
    expect(results()).toEqual(["Efficacy of melatonin"]);
    commands.searchVault.mockRejectedValueOnce("damaged");
    await type("sleep better");
    expect(await screen.findByText("Couldn't search your vault")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(results()).toEqual(["Efficacy of melatonin"]));
  });

  it("says how far your vault has been read, and keeps the line's place when it's done", async () => {
    state.reading = { model: true, read: 1, total: 3 };
    state.hits = [hit("p2")];
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openApp();
    await act(() => vi.advanceTimersByTimeAsync(1600));
    await type("sleep");
    expect(
      await screen.findByText("Still reading your vault for meaning: 1 of 3 papers"),
    ).toBeTruthy();
    await act(async () => send("readingEvent", { model: true, read: 3, total: 3 }));
    expect(screen.getByText("Your whole vault has been read for meaning.")).toBeTruthy();
    await type("sleep better");
    await waitFor(() =>
      expect(screen.queryByText("Your whole vault has been read for meaning.")).toBeNull(),
    );
  });

  it("Home's switch: Find papers at first, then the one you used last; My vault opens the pane", async () => {
    state.hits = [hit("p2")];
    const { unmount } = render(<App />);
    await screen.findByRole("navigation", { name: "BioVault" });
    const chosen = () => screen.getByRole("radio", { checked: true }).textContent;
    expect(chosen()).toBe("Find papers");
    // Home takes the focus as it opens: not under the arrow key.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("searchbox")));
    // One Tab stop, ← → between the two.
    fireEvent.keyDown(screen.getByRole("radio", { checked: true }), { key: "ArrowLeft" });
    expect(chosen()).toBe("My vault");
    expect(document.activeElement?.textContent).toBe("My vault");
    unmount();
    render(<App />);
    await screen.findByRole("navigation", { name: "BioVault" });
    expect(chosen()).toBe("My vault");
    const box = screen.getByRole("searchbox", { name: "Search your vault" });
    fireEvent.change(box, { target: { value: "efficacy" } });
    fireEvent.submit(box.closest("form")!);
    const input = await field();
    expect(input.value).toBe("efficacy");
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(await screen.findByText("1 result · best match first")).toBeTruthy();
    // The sidebar's Vault later opens it whole: the old words don't come back.
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    fireEvent.click(screen.getByRole("button", { name: "Vault" }));
    expect((await field()).value).toBe("");
  });
});
