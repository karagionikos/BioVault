// @vitest-environment jsdom
// Step 1.8's screens: the first run (D235), Settings (D234, D236–D238), Stats (D240), Trash (D241),
// Export and import (D242, D243, D245), the toast for a change that couldn't be saved (D159) and the
// vault that couldn't be opened. The core is mocked: these test what the interface does with its
// answers.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => {
  const listeners: Record<string, ((event: { payload: unknown }) => void)[]> = {};
  // Each command answers `null` until a test says otherwise.
  const made: Record<string, ReturnType<typeof vi.fn>> = {};
  const commands = new Proxy(made, {
    get: (all, name: string) => (all[name] ??= vi.fn(() => Promise.resolve(null))),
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
  return {
    made,
    commands,
    events,
    send: (name: string, payload: unknown) => listeners[name]?.forEach((h) => h({ payload })),
  };
});
vi.mock("./bindings.gen", () => ({ commands: core.commands, events: core.events }));
vi.mock("./map/stage", () => import("./map/stage.fake"));

import App from "./App";
import type { SettingsForm, Stats, TrashItem, Trashed } from "./bindings.gen";
import { ResizeHandle } from "./components/ResizeHandle";
import { contentsWords, holdingWords, missingWords, runImport, stopJobs } from "./exporting";
import { kept } from "./lib/kept";
import { chooseWidth, widthOf } from "./lib/widths";
import { figures, percent } from "./settings/figures";
import { restoredWords, words } from "./settings/trashed";

const { commands, send } = core;
const answer = (name: string, value: unknown) =>
  commands[name].mockImplementation(() => Promise.resolve(value));

let form: SettingsForm;
const DAY = 24 * 60 * 60 * 1000;
const thing = (id: string, what: Trashed, days = 2): TrashItem => ({
  id,
  deleted_at: Date.now() - days * DAY,
  what,
});
const deleted = {
  paper: (id = "p") =>
    thing(id, {
      kind: "Paper",
      title: "Melatonin and sleep.",
      authors: ["Ann One"],
      year: 2013,
      status: "Processed",
      retraction: "none",
      findings: 1,
      links: 3,
    }),
  lead: () => thing("d", { kind: "Lead", text: "Low doses work.", links: 2 }, 4),
  category: () =>
    thing("c", {
      kind: "Category",
      name: "Sleep onset",
      parent: "Sleep",
      parent_trashed: false,
      papers: 4,
      categories: 2,
    }),
};

beforeEach(() => {
  for (const name of Object.keys(core.made)) core.made[name].mockReset().mockResolvedValue(null);
  localStorage.clear();
  document.documentElement.removeAttribute("style");
  document.documentElement.style.setProperty("--duration-toast", "5000ms");
  form = {
    name: "Nikos",
    email: "me@example.org",
    email_draft: null,
    openalex_api_key: null,
    ncbi_api_key: null,
    refused: [],
  };
  answer("appState", {
    vault_error: null,
    schema_version: 1,
    counts: { papers: 3, inbox: 1, last_saved: null },
    version: "0.8.0",
    name: "Nikos",
    setup: "Done",
  });
  commands.settings.mockImplementation(() => Promise.resolve({ ...form }));
  answer("online", true);
  for (const list of ["inbox", "vault", "categories", "leads", "recentSearches"]) answer(list, []);
  answer("reading", { model: true, read: 3, total: 3 });
  answer("holdings", { papers: 3, leads: 0, categories: 1, last_exported: null });
  commands.map.mockImplementation(() => new Promise(() => {}));
});
afterEach(cleanup);

/** The app with Settings open on a section. */
async function settings(section = "General") {
  render(<App />);
  await screen.findAllByText("Nikos's vault");
  await waitFor(() => expect(document.activeElement?.className).toContain("search-input")); // Home's
  const opener = screen.getByRole("button", { name: "Settings" });
  opener.focus();
  fireEvent.click(opener);
  const dialog = await screen.findByRole("dialog", { name: "Settings" });
  fireEvent.click(within(dialog).getByRole("tab", { name: section }));
  const panel = await within(dialog).findByRole("tabpanel", { name: section });
  return { dialog, panel, opener };
}

it("settings that can't be read say so, with Retry", async () => {
  const { panel } = await settings("Stats");
  commands.settings.mockImplementationOnce(() => Promise.reject("damaged"));
  fireEvent.click(screen.getByRole("tab", { name: "Sources and keys" }));
  await within(panel).findByText("Couldn't open your settings");
  fireEvent.click(within(panel).getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(within(panel).queryByRole("alert")).toBeNull());
  expect(within(panel).getAllByRole("textbox").length).toBeGreaterThan(0);
});

describe("the first run (S9, D235)", () => {
  const start = (setup: string) => {
    form = { ...form, name: null, email: null };
    answer("appState", {
      vault_error: null,
      schema_version: 1,
      counts: { papers: 0, inbox: 0, last_saved: null },
      version: "0.8.0",
      name: null,
      setup,
    });
    render(<App />);
  };

  it("goes Welcome, About you, Your keys, keeps each finished step, and ends on Home", async () => {
    start("Welcome");
    await screen.findByRole("heading", { name: "Welcome to BioVault" });
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(document.activeElement?.textContent).toBe("Continue");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    const name = await screen.findByLabelText("Your name");
    expect(commands.finishSetup).toHaveBeenLastCalledWith("Welcome");
    expect(document.activeElement).toBe(name);
    fireEvent.change(name, { target: { value: " Nikos " } });
    fireEvent.change(screen.getByLabelText(/Contact email/), {
      target: { value: "me@example.org" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Your keys" });
    expect(commands.setSetting.mock.calls).toEqual([
      ["Name", "Nikos"],
      ["Email", "me@example.org"],
    ]);
    expect(commands.finishSetup).toHaveBeenLastCalledWith("You");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByRole("button", { name: "Settings" });
    expect(commands.finishSetup).toHaveBeenLastCalledWith("Keys");
    expect(commands.setSetting).toHaveBeenCalledTimes(2); // no key typed, none written
  });

  it("never shows the shell before Welcome", async () => {
    let known!: (value: unknown) => void;
    const state = { vault_error: null, schema_version: 1, counts: null, version: "0", name: null };
    commands.appState.mockImplementation(() => new Promise((r) => (known = r)));
    render(<App />);
    expect(screen.queryByRole("navigation")).toBeNull();
    await act(async () => known({ ...state, setup: "Welcome" }));
    await screen.findByRole("heading", { name: "Welcome to BioVault" });
  });

  it("Back, and what you clear after it was kept is cleared", async () => {
    start("You");
    fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Nikos" } });
    fireEvent.change(screen.getByLabelText(/Contact email/), {
      target: { value: "me@example.org" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Your keys" });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Your keys" });
    expect(commands.setSetting.mock.calls).toEqual([
      ["Name", "Nikos"],
      ["Email", "me@example.org"],
      ["Name", null],
    ]);
  });

  it("asks for a whole email, and says why", async () => {
    start("You");
    await screen.findByRole("heading", { name: "About you" });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText(/Add your contact email/);
    expect(document.activeElement).toBe(screen.getByLabelText(/Contact email/));
    expect(commands.finishSetup).not.toHaveBeenCalled();
    fireEvent.change(document.activeElement!, { target: { value: "me@example.org" } });
    expect(screen.queryByText(/Add your contact email/)).toBeNull();
  });

  it("Later keeps what you typed, finishes nothing, and goes to Home (D161)", async () => {
    start("You");
    fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Nikos" } });
    fireEvent.change(screen.getByLabelText(/Contact email/), { target: { value: "half@" } });
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    await screen.findByRole("button", { name: "Settings" });
    expect(commands.setSetting.mock.calls).toEqual([["Name", "Nikos"]]);
    expect(commands.saveEmailDraft).toHaveBeenCalledWith("half@");
    expect(commands.finishSetup).not.toHaveBeenCalled();
  });

  it("a step that can't be saved stays and says so", async () => {
    start("Welcome");
    commands.finishSetup.mockRejectedValue("Your disk is full.");
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await screen.findByText("Couldn't save your change. Your disk is full.");
    expect(screen.getByRole("heading", { name: "Welcome to BioVault" })).toBeTruthy();
  });
});

describe("Settings (S11, D234, D236)", () => {
  it("opens on General with the focus on its row, goes through the sections with ↑ ↓, and gives the focus back", async () => {
    const { dialog, opener } = await settings();
    const tabs = within(dialog).getAllByRole("tab");
    expect(tabs).toHaveLength(7);
    tabs[0].focus();
    fireEvent.keyDown(tabs[0], { key: "ArrowUp" });
    expect(document.activeElement).toBe(tabs[6]);
    expect(tabs.map((t) => t.tabIndex)).toEqual([-1, -1, -1, -1, -1, -1, 0]);
    await within(dialog).findByText("Version 0.8.0");
    fireEvent.keyDown(tabs[6], { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("Tab goes round what it stops at: from Close to the open section's row", async () => {
    const { dialog } = await settings("About");
    const close = within(dialog).getByRole("button", { name: "Close" });
    close.focus();
    fireEvent.keyDown(close, { key: "Tab" });
    expect(document.activeElement).toBe(within(dialog).getByRole("tab", { name: "About" }));
  });

  it("? opens the shortcuts' section", async () => {
    render(<App />);
    await screen.findAllByText("Nikos's vault");
    fireEvent.keyDown(document.body, { key: "?" });
    const panel = await screen.findByRole("tabpanel", { name: "Keyboard shortcuts" });
    expect(within(panel).getAllByRole("definition")).toHaveLength(27);
  });

  it("a field is kept when you leave it, says Saved, and isn't written twice", async () => {
    const { panel } = await settings();
    const name = await within(panel).findByLabelText("Your name");
    fireEvent.change(name, { target: { value: "Alexandra" } });
    expect(commands.setSetting).not.toHaveBeenCalled();
    fireEvent.blur(name);
    await within(panel).findByText("Saved");
    expect(commands.setSetting).toHaveBeenCalledWith("Name", "Alexandra");
    fireEvent.keyDown(name, { key: "Enter" });
    expect(commands.setSetting).toHaveBeenCalledTimes(1);
  });

  it("what you type while it's being kept stays", async () => {
    const { panel } = await settings();
    const name = (await within(panel).findByLabelText("Your name")) as HTMLInputElement;
    let done!: (value: null) => void;
    commands.setSetting.mockImplementation(() => new Promise((r) => (done = r)));
    fireEvent.change(name, { target: { value: "Ann" } });
    fireEvent.keyDown(name, { key: "Enter" });
    fireEvent.change(name, { target: { value: "Anna" } });
    await act(async () => done(null));
    expect(name.value).toBe("Anna");
  });

  it("an email that isn't whole stops Close once, then the old one stays", async () => {
    const { dialog, panel } = await settings("Sources and keys");
    const email = await within(panel).findByLabelText(/Contact email/);
    fireEvent.change(email, { target: { value: "me@" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await within(panel).findByText(/Not saved: use a whole email address/);
    expect(document.activeElement).toBe(email);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(commands.setSetting).not.toHaveBeenCalled();
  });

  it("a field that couldn't be kept as Settings closed says so, with Retry (D159)", async () => {
    const { dialog, panel } = await settings();
    const name = await within(panel).findByLabelText("Your name");
    name.focus();
    fireEvent.change(name, { target: { value: "Ann" } });
    commands.setSetting.mockRejectedValue("Your disk is full.");
    await act(async () => void fireEvent.keyDown(dialog, { key: "Escape" }));
    await screen.findByText("Couldn't save your change. Your disk is full.");
    commands.setSetting.mockResolvedValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(commands.setSetting).toHaveBeenLastCalledWith("Name", "Ann");
  });

  it("a key its source refused says so until it changes (D159)", async () => {
    form = { ...form, openalex_api_key: "abcd1234", refused: ["OpenAlex"] };
    const { panel } = await settings("Sources and keys");
    const key = await within(panel).findByLabelText("OpenAlex API key");
    expect(within(panel).getByText(/OpenAlex didn't accept this key/)).toBeTruthy();
    fireEvent.focus(key);
    fireEvent.change(key, { target: { value: "abcd12345" } });
    expect(within(panel).queryByText(/didn't accept this key/)).toBeNull();
  });

  it("clears the search history at once, and Undo brings it back", async () => {
    const searches = [{ query: "melatonin", at: 1 }];
    commands.recentSearches.mockImplementation(() => Promise.resolve([...searches]));
    commands.clearSearches.mockImplementation(() => {
      searches.length = 0;
      return Promise.resolve(null);
    });
    const { dialog, panel } = await settings();
    const clear = await within(panel).findByRole("button", { name: "Clear search history" });
    await waitFor(() => expect(commands.recentSearches).toHaveBeenCalled());
    await act(async () => fireEvent.click(clear));
    await within(panel).findByText(/No searches yet/);
    expect(clear.getAttribute("aria-disabled")).toBe("true");
    // The toast is inside the dialog, so Tab reaches it.
    fireEvent.click(within(dialog).getByRole("button", { name: "Undo" }));
    expect(commands.restoreSearches).toHaveBeenCalledWith([{ query: "melatonin", at: 1 }]);
  });
});

describe("the two widths (D238)", () => {
  it("Narrow, Default and Wide; a drag turns none on, and Default goes back", () => {
    const { style } = document.documentElement;
    expect(widthOf("list")).toBe("default");
    chooseWidth("list", "wide");
    expect(widthOf("list")).toBe("wide");
    expect(style.getPropertyValue("--list-limit")).toBe("var(--size-list-pane-max)");
    localStorage.setItem("list-share", "0.31");
    expect(widthOf("list")).toBeNull();
    chooseWidth("list", "default");
    expect(style.getPropertyValue("--list-share")).toBe("");
    expect(style.getPropertyValue("--list-limit")).toBe("");
    expect(widthOf("panel")).toBe("default");
  });
});

it("a pane's edge says its limits, and Enter gives the default back (ResizeHandle)", () => {
  document.documentElement.style.setProperty("--size-list-pane-min", "320px");
  document.documentElement.style.setProperty("--size-list-pane-max", "480px");
  render(<ResizeHandle pane="list" />);
  const edge = screen.getByRole("separator", { name: "Resize the list" });
  expect(edge.getAttribute("aria-valuemin")).toBe("320");
  expect(edge.getAttribute("aria-valuemax")).toBe("480");
  chooseWidth("list", "wide");
  fireEvent.keyDown(edge, { key: "Enter" });
  expect(widthOf("list")).toBe("default");
});

it("a drag that Windows takes over lets go of the edge", () => {
  render(
    <div className="canvas">
      <ResizeHandle pane="list" />
    </div>,
  );
  const canvas = document.querySelector(".canvas")!;
  Object.defineProperty(canvas, "clientWidth", { value: 1000 });
  const edge = screen.getByRole("separator");
  edge.setPointerCapture = () => {};
  fireEvent.pointerDown(edge, { clientX: 100, pointerId: 1 });
  fireEvent.pointerCancel(window, { pointerId: 1 });
  fireEvent.pointerMove(window, { clientX: 300, pointerId: 1 });
  expect(widthOf("list")).toBe("default");
  expect(edge.className).not.toContain("dragging");
});

describe("Stats (S14, D240)", () => {
  const stats = (s: Partial<Stats>): Stats => ({
    papers: 0,
    processed: 0,
    links: 0,
    suggested: 0,
    linked: 0,
    ...s,
  });

  it("whole percent, never 0% or 100% unless it is", () => {
    expect([percent(0, 9), percent(1, 900), percent(899, 900), percent(9, 9)]).toEqual([
      "0%",
      "<1%",
      ">99%",
      "100%",
    ]);
    expect(percent(49, 66)).toBe("74%");
  });

  it("each figure waits for its own data", () => {
    expect(figures(stats({})).map((f) => f.value)).toEqual([null, null, null]);
    expect(figures(stats({ papers: 12 })).map((f) => f.value)).toEqual(["0%", null, null]);
    const all = figures(
      stats({ papers: 66, processed: 49, links: 103, suggested: 82, linked: 31 }),
    );
    expect(all.map((f) => f.value)).toEqual(["74%", "2.1", "38%"]);
    expect(all[0].line).toBe("49 of your 66 papers. The other 17 wait in the Inbox.");
  });

  it("when they can't be read, Retry reads them again", async () => {
    commands.stats.mockRejectedValue("x");
    const { panel } = await settings("Stats");
    const retry = await within(panel).findByRole("button", { name: "Retry" });
    answer("stats", stats({ papers: 1, processed: 1 }));
    fireEvent.click(retry);
    await within(panel).findByText("Your one paper.");
    await within(panel).findByText("Papers processed");
  });
});

describe("Trash (S12, D241, D245)", () => {
  const back = (item: TrashItem, more: object[] = [], renamed: string | null = null) => ({
    kind: "Back",
    brought: [{ kind: item.what.kind, id: item.id }, ...more],
    status: item.what.kind === "Paper" ? item.what.status : null,
    renamed,
  });

  it("Enter restores a row, the focus goes on, and Undo puts back everything it brought", async () => {
    const [paper, lead] = [deleted.paper(), deleted.lead()];
    answer("trash", [paper, lead]);
    const { dialog, panel } = await settings("Trash");
    const rows = await within(panel).findAllByRole("row");
    expect(rows[0].getAttribute("aria-label")).toMatch(/^Paper, Melatonin and sleep\., deleted/);
    const brought = [
      { kind: "Paper", id: "p" },
      { kind: "Category", id: "c9" },
    ];
    answer("restoreFromTrash", back(paper, [brought[1]]));
    rows[0].focus();
    await act(async () => void fireEvent.keyDown(rows[0], { key: "Enter" }));
    expect(commands.restoreFromTrash).toHaveBeenCalledWith({ kind: "Paper", id: "p" });
    await waitFor(() => expect(within(panel).getAllByRole("row")).toHaveLength(1));
    expect(document.activeElement).toBe(rows[1]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Undo" }));
    expect(commands.undoRestore).toHaveBeenCalledWith(brought);
  });

  it("the focus passes over a row that comes back too", async () => {
    const [lead, paper, category] = [deleted.lead(), deleted.paper(), deleted.category()];
    answer("trash", [lead, paper, category]);
    const { panel } = await settings("Trash");
    const rows = await within(panel).findAllByRole("row");
    answer("restoreFromTrash", back(lead, [{ kind: "Paper", id: "p" }]));
    rows[0].focus();
    await act(async () => void fireEvent.keyDown(rows[0], { key: "Enter" }));
    await waitFor(() => expect(within(panel).getAllByRole("row")).toHaveLength(1));
    expect(document.activeElement).toBe(rows[2]);
  });

  it("a restore the core refuses, and one that fails, say why in the row", async () => {
    answer("trash", [deleted.paper(), deleted.lead()]);
    const { panel } = await settings("Trash");
    const rows = await within(panel).findAllByRole("row");
    answer("restoreFromTrash", { kind: "Refused", why: "These two already have a Supports link." });
    await act(async () => fireEvent.click(within(rows[0]).getByRole("button")));
    expect(within(rows[0]).getByRole("alert").textContent).toMatch(/already have a Supports/);
    commands.restoreFromTrash.mockRejectedValue("x");
    await act(async () => fireEvent.click(within(rows[1]).getByRole("button")));
    expect(within(rows[1]).getByRole("alert").textContent).toMatch(/Nothing changed/);
  });

  it("a category whose name was taken offers Rename, in the Categories pane (D181)", async () => {
    const item = deleted.category();
    answer("trash", [item]);
    answer("restoreFromTrash", back(item, [], "Sleep onset (2)"));
    const { dialog, panel } = await settings("Trash");
    const row = await within(panel).findByRole("row");
    await act(async () => fireEvent.click(within(row).getByRole("button")));
    answer("categories", [{ id: "c", name: "Sleep onset (2)", parent: null, count: 0 }]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Rename" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await screen.findByDisplayValue("Sleep onset (2)");
  });

  it("says what comes back, in the row and in the toast", () => {
    const paper = deleted.paper();
    expect(words(deleted.lead().what)).toEqual({ text: "Low doses work.", yours: true });
    expect(restoredWords(paper, back(paper) as never)).toBe("Restored to your vault");
    const finding = thing("f", {
      kind: "Finding",
      text: "It helps.",
      yours: true,
      authors: ["Ann One"],
      year: 2013,
      paper_trashed: true,
    });
    expect(restoredWords(finding, back(finding, [{ kind: "Paper", id: "p" }]) as never)).toBe(
      "Restored the finding and its paper",
    );
  });
});

describe("Export and import (S13, D242, D243, D245)", () => {
  const contents = {
    papers: 66,
    findings: 49,
    links: 137,
    leads: 1,
    categories: 12,
    images: 23,
    missing: 0,
  };
  const nothing = { papers: 0, leads: 0, categories: 0, last_exported: null };

  it("shows how far it is, then what it's called; one at a time", async () => {
    let end!: (value: unknown) => void;
    commands.export.mockImplementation(() => new Promise((r) => (end = r)));
    const { panel } = await settings("Export and import");
    const vault = await within(panel).findByRole("button", { name: "Export your whole vault" });
    await waitFor(() => expect(vault.getAttribute("aria-disabled")).toBeNull());
    fireEvent.click(vault);
    const ris = within(panel).getByRole("button", { name: "Export as RIS" });
    expect(ris.getAttribute("aria-disabled")).toBe("true");
    // The first event only says that it started.
    act(() => send("exportEvent", { format: "Vault", done: 0, total: 0 }));
    expect((await within(panel).findByText(/^Exporting…/)).textContent).toBe("Exporting…");
    act(() => send("exportEvent", { format: "Vault", done: 31e6, total: 84e6 }));
    await within(panel).findByText(/31 of 84 MB/);
    fireEvent.click(within(panel).getByRole("button", { name: "Cancel" }));
    expect(commands.cancelExport).toHaveBeenCalled();
    await act(async () => end({ kind: "Saved", name: "BioVault 2026-12-23.zip", missing: 2 }));
    expect(
      within(panel).getByText(/2 images are missing from your vault, so they aren't in it/),
    ).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "Show in folder" }));
    expect(commands.showExport).toHaveBeenCalledWith("Vault");
  });

  it("closing the window stops one that writes, and waits until nothing half-written is left", async () => {
    let end!: (value: unknown) => void;
    commands.export.mockImplementation(() => new Promise((r) => (end = r)));
    await stopJobs(); // none runs: nothing to wait for
    const { panel } = await settings("Export and import");
    const ris = within(panel).getByRole("button", { name: "Export as RIS" });
    await waitFor(() => expect(ris.getAttribute("aria-disabled")).toBeNull());
    fireEvent.click(ris);
    await stopJobs(); // Windows' dialog is open: nothing is written yet
    expect(commands.cancelExport).not.toHaveBeenCalled();
    act(() => send("exportEvent", { format: "Ris", done: 0, total: 0 }));
    let stopped = false;
    const stopping = stopJobs().then(() => (stopped = true));
    await act(async () => {});
    expect(commands.cancelExport).toHaveBeenCalled();
    expect(stopped).toBe(false);
    await act(async () => end({ kind: "Cancelled" }));
    await stopping;
  });

  it("closing the window stops an import too, and waits until it's undone", async () => {
    let end!: (value: unknown) => void;
    commands.importVault.mockImplementation(() => new Promise((r) => (end = r)));
    const importing = runImport();
    let stopped = false;
    const stopping = stopJobs().then(() => (stopped = true));
    await act(async () => {});
    expect(commands.cancelImport).toHaveBeenCalled();
    expect(stopped).toBe(false);
    await act(async () => end({ kind: "Cancelled" }));
    await Promise.all([stopping, importing]);
  });

  it("with Settings closed, a toast says how it ended", async () => {
    let end!: (value: unknown) => void;
    commands.export.mockImplementation(() => new Promise((r) => (end = r)));
    const { dialog, panel } = await settings("Export and import");
    const markdown = within(panel).getByRole("button", { name: "Export as Markdown" });
    await waitFor(() => expect(markdown.getAttribute("aria-disabled")).toBeNull());
    fireEvent.click(markdown);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await act(async () => end({ kind: "Failed", why: "DriveFull" }));
    await screen.findByText("Couldn't save it: the drive is full. Your vault is fine.");
  });

  it("the toast's Show in folder says so when the file isn't there any more", async () => {
    let end!: (value: unknown) => void;
    commands.export.mockImplementation(() => new Promise((r) => (end = r)));
    const { dialog, panel } = await settings("Export and import");
    const ris = within(panel).getByRole("button", { name: "Export as RIS" });
    await waitFor(() => expect(ris.getAttribute("aria-disabled")).toBeNull());
    fireEvent.click(ris);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await act(async () => end({ kind: "Saved", name: "a.ris", missing: 0 }));
    commands.showExport.mockRejectedValue("not found");
    fireEvent.click(await screen.findByRole("button", { name: "Show in folder" }));
    await screen.findByText("Couldn't show it. It may have been moved.");
  });

  it("imports only into an empty vault, after saying what the zip holds; Settings waits for it", async () => {
    answer("holdings", nothing);
    answer("chooseImport", {
      kind: "Ready",
      name: "BioVault 2026-12-03.zip",
      exported_at: Date.UTC(2026, 11, 3),
      contents,
    });
    let end!: (value: unknown) => void;
    commands.importVault.mockImplementation(() => new Promise((r) => (end = r)));
    const { dialog, panel } = await settings("Export and import");
    await within(panel).findByText("Nothing to export yet.");
    fireEvent.click(within(panel).getByRole("button", { name: "Import a vault" }));
    const box = await within(panel).findByRole("group", { name: "BioVault 2026-12-03.zip" });
    expect(box.textContent).toContain("66 papers, 49 findings, 137 links, 1 lead");
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Import"));
    fireEvent.click(document.activeElement!);
    act(() => send("importEvent", { step: "Importing", percent: 62 }));
    await within(panel).findByText("Importing… 62%");
    const close = within(dialog).getByRole("button", { name: "Close" });
    expect(close.getAttribute("aria-disabled")).toBe("true");
    fireEvent.keyDown(dialog, { key: "Escape" });
    fireEvent.click(close);
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
    await act(async () => end({ kind: "Done", contents }));
    expect(within(panel).getByText(/^Imported 66 papers/)).toBeTruthy();
  });

  it("a file it can't use says why, and nothing was changed", async () => {
    answer("holdings", nothing);
    answer("chooseImport", { kind: "Refused", why: "Damaged" });
    const { panel } = await settings("Export and import");
    await within(panel).findByText("Nothing to export yet.");
    fireEvent.click(within(panel).getByRole("button", { name: "Import a vault" }));
    await within(panel).findByText("This file is damaged, so nothing was imported.");
  });

  it("counts in words", () => {
    expect(contentsWords(contents)).toBe(
      "66 papers, 49 findings, 137 links, 1 lead, 12 categories and 23 images",
    );
    expect(holdingWords({ papers: 1, leads: 0, categories: 0 })).toBe("1 paper");
    expect(missingWords(1)).toBe("1 image is missing from your vault, so it isn't in it.");
  });
});

describe("what couldn't be saved or opened", () => {
  it("a change that isn't saved says so, and Retry writes it again (D159)", async () => {
    render(<App />);
    await screen.findAllByText("Nikos's vault");
    const write = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce("Your disk is full.")
      .mockResolvedValue("done");
    let saved: string | undefined;
    await act(async () => void kept(write).then((v) => (saved = v)));
    screen.getByText("Couldn't save your change. Your disk is full.");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Retry" })));
    expect(write).toHaveBeenCalledTimes(2);
    expect(saved).toBe("done");
  });

  it("a vault that couldn't be opened: Try again, and its folder", async () => {
    const state = {
      vault_error: null as string | null,
      schema_version: 1,
      counts: { papers: 0, inbox: 0, last_saved: null },
      version: "0.8.0",
      name: null,
      setup: "Done",
    };
    answer("appState", { ...state, vault_error: "Another copy of BioVault has it open." });
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Show the vault's folder" }));
    expect(commands.showVaultFolder).toHaveBeenCalled();
    commands.showVaultFolder.mockRejectedValue("os error 2");
    fireEvent.click(screen.getByRole("button", { name: "Show the vault's folder" }));
    await screen.findByText("Couldn't open the folder.");
    commands.retryVault.mockImplementation(() => {
      answer("appState", state);
      return Promise.resolve(null);
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Try again" })).toBeNull());
  });
});
