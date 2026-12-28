// @vitest-environment jsdom
// Step 1.5's interface (sitting 15, docs/09 § UI): linking (D199), a paper's links (D200), attachments
// (D202), leads (D206–D209) and the window's title bar (D192). The core is a small one in memory,
// kept to the command contract: a link resolves an open lead, deleting it opens the lead again.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Ref = { kind: "Paper" | "Finding" | "Lead"; id: string };
type FakeLink = {
  id: string;
  kind: string;
  from: Ref;
  to: Ref;
  note: string;
  version: string;
  gone?: boolean;
};
type FakeLead = {
  id: string;
  text: string;
  version: string;
  state: string;
  by: string | null;
  gone?: boolean;
};
type FakeFile = {
  id: string;
  owner: Ref;
  kind: "Link" | "Image";
  url: string | null;
  name: string;
  caption: string;
  caption_version: string;
  found_via: boolean;
  gone?: boolean;
};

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
  const noted = Date.UTC(2026, 11, 3);
  const papers: Record<string, [title: string, author: string, year: number]> = {
    p1: ["Melatonin for sleep", "E Ferracioli-Oda", 2013],
    p2: ["Efficacy of melatonin", "F Auld", 2017],
    p3: ["Insomnia guideline", "D Riemann", 2023],
  };
  // Papers a source lists as retracted.
  const retracted = new Set<string>();
  const concern = new Set<string>();
  // p1's findings, by takeaway.
  const findings: Record<string, string[]> = { f1: ["p1", "Seven minutes faster"], f2: ["p1", ""] };
  const db: { links: FakeLink[]; leads: FakeLead[]; files: FakeFile[] } = {
    links: [],
    leads: [],
    files: [],
  };
  let n = 0;
  const changed = () => listeners.vaultChanged?.forEach((h) => h({ payload: null }));
  const done = <T,>(value: T) => {
    setTimeout(changed);
    return Promise.resolve(value);
  };
  const same = (a: Ref, b: Ref) => a.kind === b.kind && a.id === b.id;
  const end = (r: Ref) => {
    const lead = db.leads.find((l) => l.id === r.id);
    const paper = r.kind === "Lead" ? null : r.kind === "Finding" ? findings[r.id][0] : r.id;
    const [title, author, year] = paper ? papers[paper] : ["", "", null];
    return {
      ...r,
      text: lead ? lead.text : r.kind === "Finding" ? findings[r.id][1] : title,
      paper,
      number: r.kind === "Finding" ? Number(r.id.slice(1)) : null,
      authors: author ? [author, "Another One"] : [],
      year,
      status: paper ? "Processed" : null,
      retraction:
        paper && retracted.has(paper)
          ? "retracted"
          : paper && concern.has(paper)
            ? "expression_of_concern"
            : "none",
      lead: lead?.state ?? null,
      resolved_by: lead?.by ?? null,
    };
  };
  const outLink = (l: FakeLink) => ({
    id: l.id,
    kind: l.kind,
    note: l.note,
    note_version: l.version,
    from: end(l.from),
    to: end(l.to),
    created_at: noted,
  });
  const outLead = (l: FakeLead) => {
    const by = db.links.find((k) => k.id === l.by);
    return {
      id: l.id,
      text: l.text,
      text_version: l.version,
      state: l.state,
      noted_at: noted - db.leads.indexOf(l) * 86400000,
      resolved_at: l.state === "Resolved" ? noted : null,
      resolved_by: by ? outLink(by) : null,
      attachments: db.files.filter((f) => f.owner.id === l.id && !f.gone).length,
      deleted: !!l.gone,
    };
  };
  const mine = (node: Ref) => (r: Ref) =>
    same(r, node) ||
    (r.kind === "Finding" && node.kind === "Paper" && findings[r.id][0] === node.id);
  const link = (id: string) => db.links.find((l) => l.id === id)!;
  const lead = (id: string) => db.leads.find((l) => l.id === id)!;
  const file = (id: string) => db.files.find((f) => f.id === id)!;
  const settle = (l: FakeLink) => {
    const open = [l.from, l.to].map((r) =>
      db.leads.find((x) => x.id === r.id && x.state === "Open"),
    );
    const hit = open.find(Boolean);
    if (hit) Object.assign(hit, { state: "Resolved", by: l.id });
    return hit?.id ?? null;
  };
  const row = (id: string) => ({
    id,
    title: papers[id][0],
    authors: [papers[id][1]],
    journal: null,
    year: papers[id][2],
    labels: {
      study_type: "rct",
      species: "human",
      peer_review: "peer_reviewed",
      retraction: "none",
    },
    status: "Inbox",
    details_verified: true,
    saved_at: noted,
    inbox_since: noted,
    categories: [],
    findings: 0,
    takeaway: false,
    back: false,
    links: 0,
    found_via: db.files.some((f) => f.found_via && f.owner.id === id && !f.gone)
      ? "reddit.com"
      : null,
  });
  const commands = {
    paper: vi.fn((id: string) =>
      Promise.resolve({
        id,
        record: {
          sources: ["PubMed"],
          doi: "10.1/x",
          title: papers[id][0],
          abstract: "Words.",
          abstract_parts: [],
          authors: [{ name: papers[id][1] }],
          journal: "Sleep",
          year: papers[id][2],
          trial_ids: [],
          labels: row(id).labels,
        },
        labels: row(id).labels,
        own: { study_type: null, species: null, peer_review: null, retraction: null },
        status: "Processed",
        details_verified: true,
        saved_at: noted,
        deleted: false,
        back: false,
        read: null,
      }),
    ),
    processing: vi.fn((id: string) =>
      Promise.resolve({
        findings: Object.entries(findings)
          .filter(([, [paper]]) => paper === id)
          .map(([f, [, takeaway]]) => ({
            id: f,
            blocks: [
              { id: `${f}k`, kind: "KeyResult", text: `Result ${f}`, parent: null, version: "1" },
              { id: `${f}t`, kind: "Takeaway", text: takeaway, parent: null, version: "1" },
            ],
          })),
        categories: ["s"],
      }),
    ),
    categories: vi.fn(() => Promise.resolve([{ id: "s", name: "Sleep", parent: null, count: 1 }])),
    suggestCategories: vi.fn(() => Promise.resolve({ shown: [], ignored: [] })),
    // The map has tests of its own (map.test.tsx): here it never answers.
    map: vi.fn(() => new Promise<never>(() => {})),
    vault: vi.fn(() => Promise.resolve(Object.keys(papers).map(row))),
    inbox: vi.fn(() => Promise.resolve([row("p1")])),
    recognize: vi.fn((text: string): Promise<unknown> =>
      Promise.resolve({
        id: text.includes("doi.org") ? { kind: "Doi", value: "10.1/x" } : null,
        maybe_pmid: null,
      }),
    ),
    openLink: vi.fn(() => Promise.resolve(null)),
    leads: vi.fn(() =>
      Promise.resolve(db.leads.filter((l) => l.state === "Open" && !l.gone).map(outLead)),
    ),
    lead: vi.fn((id: string) => Promise.resolve(outLead(lead(id)))),
    createLead: vi.fn((text: string, url: string | null) => {
      const made: FakeLead = { id: `new${++n}`, text, version: "v1", state: "Open", by: null };
      db.leads.push(made);
      const owner: Ref = { kind: "Lead", id: made.id };
      if (url) db.files.push({ ...blank, id: `a${++n}`, owner, url });
      return done(outLead(made));
    }),
    setLeadText: vi.fn((id: string, text: string) => {
      Object.assign(lead(id), { text, version: `v${++n}` });
      return done(outLead(lead(id)));
    }),
    reopenLead: vi.fn((id: string) => {
      Object.assign(lead(id), { state: "Open", was: lead(id).by, by: null });
      return done(null);
    }),
    undoReopen: vi.fn((id: string) => {
      const l = lead(id) as FakeLead & { was: string };
      Object.assign(l, { state: "Resolved", by: l.was });
      return done(null);
    }),
    deleteLead: vi.fn((id: string) => {
      lead(id).gone = true;
      return done(null);
    }),
    restoreLead: vi.fn((id: string) => {
      lead(id).gone = false;
      return done(null);
    }),
    related: vi.fn((): Promise<unknown> => Promise.resolve([])),
    ignoreRelated: vi.fn(() => Promise.resolve(null)),
    searchVault: vi.fn((): Promise<unknown> =>
      Promise.resolve({ hits: [], matches: [], more: false }),
    ),
    links: vi.fn((node: Ref) =>
      Promise.resolve(
        db.links.filter((l) => !l.gone && [l.from, l.to].some(mine(node))).map(outLink),
      ),
    ),
    linkTargets: vi.fn((from: Ref, query: string) => {
      const words = query.toLowerCase();
      const all: Ref[] = [
        { kind: "Paper", id: "p2" },
        { kind: "Paper", id: "p3" },
        ...(words ? db.leads.map((l): Ref => ({ kind: "Lead", id: l.id })) : []),
      ];
      return Promise.resolve(
        all
          .filter((r) => !same(r, from) && end(r).text.toLowerCase().includes(words))
          .map((r) => ({
            end: end(r),
            linked: db.links
              .filter((l) => !l.gone && [l.from, l.to].every((x) => same(x, r) || same(x, from)))
              .map((l) => l.kind),
          })),
      );
    }),
    createLink: vi.fn((from: Ref, to: Ref, kind: string, note: string) => {
      const made = { id: `k${++n}`, kind, from, to, note, version: "v1" };
      db.links.push(made);
      const resolved = settle(made);
      return done({ link: outLink(made), resolved });
    }),
    changeLink: vi.fn((id: string, kind: string, swap: boolean, note: string | null) => {
      const l = link(id);
      Object.assign(l, { kind }, swap ? { from: l.to, to: l.from } : {});
      if (note !== null) Object.assign(l, { note, version: `v${++n}` });
      return done(null);
    }),
    setLinkNote: vi.fn((id: string, note: string) => {
      Object.assign(link(id), { note, version: `v${++n}` });
      return done(null);
    }),
    deleteLink: vi.fn((id: string) => {
      link(id).gone = true;
      db.leads
        .filter((l) => l.by === id)
        .forEach((l) => Object.assign(l, { state: "Open", by: null }));
      return done(null);
    }),
    restoreLink: vi.fn((id: string) => {
      link(id).gone = false;
      settle(link(id));
      return done(null);
    }),
    attachments: vi.fn((node: Ref) =>
      Promise.resolve(
        db.files
          .filter((f) => !f.gone && mine(node)(f.owner))
          .map((f) => ({ ...f, mime: "image/png", size: 421888, added_at: noted })),
      ),
    ),
    attachLink: vi.fn((owner: Ref, url: string, found_via: boolean) => {
      if (db.files.some((f) => f.url === url && !f.gone))
        return Promise.reject("This link is already attached.");
      const made = { ...blank, id: `a${++n}`, owner, url, found_via };
      db.files.push(made);
      return done(made);
    }),
    attachImage: vi.fn((owner: Ref, name: string, data: string) => {
      if (!data) return Promise.resolve(null);
      const made: FakeFile = { ...blank, id: `a${++n}`, owner, kind: "Image", name };
      db.files.push(made);
      return done<FakeFile | null>(made);
    }),
    attachmentImage: vi.fn((id: string) =>
      id === "broken" ? Promise.reject("damaged") : Promise.resolve("data:image/png;base64,AA"),
    ),
    openAttachment: vi.fn(() => Promise.resolve(null)),
    setCaption: vi.fn((id: string, caption: string) => {
      Object.assign(file(id), { caption, caption_version: `v${++n}` });
      return done(null);
    }),
    removeAttachment: vi.fn((id: string) => {
      file(id).gone = true;
      return done(null);
    }),
    restoreAttachment: vi.fn((id: string) => {
      file(id).gone = false;
      return done(null);
    }),
  };
  const blank = {
    kind: "Link" as const,
    url: null,
    name: "",
    caption: "",
    caption_version: "v1",
    found_via: false,
  };
  return {
    db,
    retracted,
    concern,
    blank,
    changed,
    commands,
    events: {
      vaultChanged: on("vaultChanged"),
      detailsEvent: on("detailsEvent"),
      searchEvent: on("searchEvent"),
      lookupEvent: on("lookupEvent"),
    },
  };
});
vi.mock("./bindings.gen", () => core);

const win = vi.hoisted(() => ({
  isMaximized: vi.fn(() => Promise.resolve(false)),
  onResized: vi.fn(() => Promise.resolve(() => {})),
  onFocusChanged: vi.fn(() => Promise.resolve(() => {})),
  onCloseRequested: vi.fn<(leave: () => void) => Promise<() => void>>(() =>
    Promise.resolve(() => {}),
  ),
  minimize: vi.fn(),
  startDragging: vi.fn(),
  toggleMaximize: vi.fn(),
  close: vi.fn(),
}));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => win }));

import { AddPopover } from "./adding";
import { PaperPanel } from "./components/PaperPanel";
import { TitleBar } from "./components/TitleBar";
import { Inbox } from "./pages/Inbox";
import { whenNotKept } from "./lib/kept";
import { closing, leaving, ShellContext, type Shell, type Then } from "./state";

const { db, changed, commands, retracted, concern } = core;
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
type ToastSpec = { text: string; action?: { label: string; run: () => void } };
const lastToast = () => (shell.toast as ReturnType<typeof vi.fn>).mock.lastCall?.[0] as ToastSpec;
// A refused Undo never ends: nothing to wait for.
const undo = () => act(async () => void lastToast().action!.run());

const P = (id: string): Ref => ({ kind: "Paper", id });
const F = (id: string): Ref => ({ kind: "Finding", id });
const L = (id: string): Ref => ({ kind: "Lead", id });
const addLead = (id: string, text: string) =>
  db.leads.push({ id, text, version: "v1", state: "Open", by: null });
const addLink = (id: string, kind: string, from: Ref, to: Ref, note = "") =>
  db.links.push({ id, kind, from, to, note, version: "v1" });

beforeEach(() => {
  whenNotKept(shell.toast);
  localStorage.clear();
  db.links = [];
  db.leads = [];
  db.files = [];
  retracted.clear();
  concern.clear();
  Object.values(commands).forEach((f) => f.mockClear());
  (shell.toast as ReturnType<typeof vi.fn>).mockClear();
  (shell.go as ReturnType<typeof vi.fn>).mockClear();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  leaving.guard = null;
});

const openPaper = async (id = "p1") => {
  withShell(
    <PaperPanel
      target={{ kind: "paper", id }}
      editing={null}
      onEditing={() => {}}
      focusKey={1}
      onClose={() => {}}
    />,
  );
  await screen.findByRole("region", { name: "Links" });
};
const openInbox = async (request: Then | null = null) => {
  withShell(<Inbox active request={request} anyPapers />);
  await screen.findByText("Melatonin for sleep");
};
const section = (name: string) => within(screen.getByRole("region", { name }));
const dialog = () => within(screen.getByRole("dialog"));
const pick = async (button: HTMLElement, item: string) => {
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(`^${item}`) }));
};

describe("Link to… (C11, D199)", () => {
  it("offers your recent papers, then finds by words; Enter picks the active row", async () => {
    await openPaper();
    fireEvent.click(section("Links").getByRole("button", { name: "Link" }));
    const field = await screen.findByRole("combobox");
    expect(document.activeElement).toBe(field);
    expect(await screen.findByText("Opened recently")).toBeTruthy();
    // An empty field waits for ↓: nothing is active yet.
    expect(screen.queryByRole("option", { selected: true })).toBeNull();
    fireEvent.change(field, { target: { value: "guideline" } });
    expect((await screen.findByText("1 paper")).getAttribute("role")).toBe("status");
    expect(screen.getByRole("option", { selected: true }).textContent).toContain(
      "Insomnia guideline",
    );
    fireEvent.keyDown(field, { key: "Enter" });
    expect(await screen.findByRole("radiogroup", { name: "Type" })).toBeTruthy();
    // Esc steps back to the search with its words; there it clears them first.
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    const again = await screen.findByRole<HTMLInputElement>("combobox");
    expect(again.value).toBe("guideline");
    fireEvent.keyDown(again, { key: "Escape" });
    expect(again.value).toBe("");
  });

  it("marks the words you typed, with or without their accents", async () => {
    addLead("l9", "Café-au-lait spots (Müller)");
    await openPaper();
    fireEvent.click(section("Links").getByRole("button", { name: "Link" }));
    const field = await screen.findByRole("combobox");
    // The core finds it either way; the fake one doesn't fold accents.
    const found = await commands.linkTargets(P("p1"), "spots");
    const marks = async (typed: string) => {
      commands.linkTargets.mockResolvedValueOnce(found);
      fireEvent.change(field, { target: { value: typed } });
      await screen.findByText("1 lead");
      return [...screen.getByRole("option").querySelectorAll("mark")].map((m) => m.textContent);
    };
    expect(await marks("cafe mull")).toEqual(["Café", "Müll"]);
    expect(await marks("Müller, (lait")).toEqual(["lait", "Müller"]);
  });

  it("nothing matches: it says so, and where new papers come from", async () => {
    await openPaper();
    fireEvent.click(section("Links").getByRole("button", { name: "Link" }));
    fireEvent.change(await screen.findByRole("combobox"), { target: { value: "zzz" } });
    expect(await screen.findByText("Nothing in your vault matches “zzz”")).toBeTruthy();
  });

  const picker = async (query = "Efficacy") => {
    fireEvent.click(section("Links").getByRole("button", { name: "Link" }));
    fireEvent.change(await screen.findByRole("combobox"), { target: { value: query } });
    fireEvent.click(await screen.findByRole("option"));
    return screen.findByRole("radiogroup", { name: "Type" });
  };

  it("1 to 5 choose a type, the sentence reads the link, Swap turns the one-way types round", async () => {
    await openPaper();
    const types = await picker();
    const action = dialog().getByRole<HTMLButtonElement>("button", { name: "Link" });
    expect(action.disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Swap the direction" })).toBeNull();
    fireEvent.keyDown(types.firstElementChild!, { key: "1" });
    expect(screen.getByText("supports").parentElement?.textContent).toBe(
      "Ferracioli-Oda 2013 supports Auld 2017.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Swap the direction" }));
    expect(screen.getByText("supports").parentElement?.textContent).toBe(
      "Auld 2017 supports Ferracioli-Oda 2013.",
    );
    // Two-way types have no direction to swap.
    fireEvent.keyDown(types.firstElementChild!, { key: "5" });
    expect(screen.queryByRole("button", { name: "Swap the direction" })).toBeNull();
    fireEvent.keyDown(types.firstElementChild!, { key: "2" });
    const note = screen.getByRole("textbox", { name: /^Note/ });
    fireEvent.change(note, { target: { value: " Same direction. " } });
    // In the note, digits are words and Enter links.
    fireEvent.keyDown(note, { key: "3" });
    fireEvent.keyDown(note, { key: "Enter" });
    await waitFor(() =>
      expect(commands.createLink).toHaveBeenCalledWith(
        P("p2"),
        P("p1"),
        "Extends",
        "Same direction.",
      ),
    );
    // The new row joins its group, tinted for a moment, and the toast has Undo.
    const row = await screen.findByRole("row", { name: /^Extended by: Efficacy/ });
    expect(row.className).toContain("fresh");
    expect(lastToast().text).toBe("Linked");
    await undo();
    expect(commands.deleteLink).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("row", { name: /Efficacy/ })).toBeNull());
  });

  it("a type the two already share can't be chosen again", async () => {
    addLink("k1", "Related", P("p1"), P("p2"));
    await openPaper();
    const types = await picker();
    const related = within(types).getByRole("radio", { name: /Related/ });
    expect(related.getAttribute("aria-disabled")).toBe("true");
    expect(related.textContent).toContain("Already linked");
    fireEvent.click(related);
    expect(related.getAttribute("aria-checked")).toBe("false");
  });

  it("Enter waits for what you typed: never a row of the search before (D221)", async () => {
    await openPaper();
    fireEvent.click(section("Links").getByRole("button", { name: "Link" }));
    const field = await screen.findByRole("combobox");
    fireEvent.change(field, { target: { value: "efficacy" } });
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1));
    fireEvent.change(field, { target: { value: "insomnia" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(screen.queryByRole("radiogroup")).toBeNull();
    await screen.findByRole("option", { name: /Insomnia guideline/ });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(dialog().getByText("Insomnia guideline")).toBeTruthy();
  });

  it("a refused link keeps the picker and your note", async () => {
    commands.createLink.mockImplementationOnce(() => Promise.reject("refused"));
    await openPaper();
    const types = await picker();
    fireEvent.keyDown(types.firstElementChild!, { key: "5" });
    const note = screen.getByRole<HTMLTextAreaElement>("textbox", { name: /^Note/ });
    fireEvent.change(note, { target: { value: "Mine" } });
    fireEvent.click(dialog().getByRole("button", { name: "Link" }));
    await waitFor(() => expect(lastToast().text).toBe("Couldn't save the link. Nothing changed."));
    expect(note.value).toBe("Mine");
  });
});

describe("a paper's links (C11, D200)", () => {
  it("grouped by type and direction, yours from its findings included", async () => {
    addLink("k1", "Supports", P("p1"), P("p2"), "Same effect.");
    addLink("k2", "Supports", P("p3"), P("p1"));
    addLink("k3", "Contradicts", P("p3"), F("f1"));
    await openPaper();
    const groups = await section("Links").findAllByRole("rowgroup");
    expect(groups.map((g) => g.getAttribute("aria-label"))).toEqual([
      "Supports",
      "Supported by",
      "Contradicts",
    ]);
    expect(within(groups[0]).getByText("Same effect.")).toBeTruthy();
    expect(within(groups[2]).getByText(/From your finding 1/)).toBeTruthy();
    // And on the finding's own card, a row.
    const own = screen.getByRole("list", { name: "This finding's links" });
    expect(within(own).getByRole("button").textContent).toBe("ContradictsInsomnia guideline");
  });

  it("one Tab stop: ↑ ↓ move, F2 edits the note, Del moves it to Trash with Undo", async () => {
    addLink("k1", "Supports", P("p1"), P("p2"), "Before");
    addLink("k2", "Related", P("p1"), P("p3"));
    await openPaper();
    const rows = await section("Links").findAllByRole("row");
    expect(rows.map((r) => r.tabIndex)).toEqual([0, -1]);
    act(() => rows[0].focus());
    fireEvent.keyDown(rows[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[1]);
    fireEvent.keyDown(rows[1], { key: "ArrowUp" });
    fireEvent.keyDown(rows[0], { key: "F2" });
    const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Note" });
    expect(document.activeElement).toBe(field);
    // Esc puts it back.
    fireEvent.change(field, { target: { value: "Nothing" } });
    fireEvent.keyDown(field, { key: "Escape" });
    expect(commands.setLinkNote).not.toHaveBeenCalled();
    fireEvent.keyDown(rows[0], { key: "F2" });
    fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "After" } });
    act(() => screen.getByRole("textbox", { name: "Note" }).blur());
    expect(commands.setLinkNote).toHaveBeenCalledWith("k1", "After", "v1");
    await section("Links").findByText("After");
    const first = section("Links").getAllByRole("row")[0];
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "Delete" });
    await waitFor(() => expect(lastToast().text).toBe("Moved the link to Trash"));
    await waitFor(() => expect(section("Links").getAllByRole("row")).toHaveLength(1));
    await undo();
    await waitFor(() => expect(section("Links").getAllByRole("row")).toHaveLength(2));
  });

  it("Change type… keeps the link and its note; Swap direction is for the one-way types", async () => {
    addLink("k1", "Supports", P("p1"), P("p2"), "Mine");
    addLink("k2", "Related", P("p1"), P("p3"));
    await openPaper();
    const [supports, related] = await section("Links").findAllByRole("row");
    fireEvent.click(within(related).getByRole("button", { name: "More" }));
    expect(screen.queryByRole("menuitem", { name: "Swap direction" })).toBeNull();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await pick(within(supports).getByRole("button", { name: "More" }), "Swap direction");
    expect(commands.changeLink).toHaveBeenCalledWith("k1", "Supports", true, null, "v1");
    const turned = await screen.findByRole("row", { name: /^Supported by: Efficacy/ });
    await pick(within(turned).getByRole("button", { name: "More" }), "Change type");
    const types = await screen.findByRole("radiogroup");
    expect(within(types).getByRole("radio", { checked: true }).textContent).toContain("Supports");
    fireEvent.keyDown(document.activeElement!, { key: "3" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(commands.changeLink).toHaveBeenLastCalledWith("k1", "Contradicts", false, null, "v1");
  });

  it("a note that arrives while you edit isn't taken: yours says which one it started from", async () => {
    addLink("k1", "Supports", P("p1"), P("p2"), "Mine");
    await openPaper();
    const arrives = async (note: string, version: string) => {
      Object.assign(db.links[0], { note, version });
      const asked = commands.links.mock.calls.length;
      act(changed);
      await waitFor(() => expect(commands.links.mock.calls.length).toBeGreaterThan(asked));
      await act(async () => {});
    };
    // In place.
    const row = () => section("Links").getByRole("row");
    await section("Links").findByRole("row");
    act(() => row().focus());
    fireEvent.keyDown(row(), { key: "F2" });
    const field = () => screen.getByRole("textbox", { name: "Note" });
    await arrives("Theirs", "w1");
    fireEvent.change(field(), { target: { value: "Mine, edited" } });
    act(() => field().blur());
    expect(commands.setLinkNote).toHaveBeenLastCalledWith("k1", "Mine, edited", "v1");
    // Opened and left as it was, it isn't an edit.
    await section("Links").findByText("Mine, edited");
    act(() => row().focus());
    fireEvent.keyDown(row(), { key: "F2" });
    await arrives("Theirs again", "w2");
    act(() => field().blur());
    await section("Links").findByText("Theirs again");
    expect(commands.setLinkNote).toHaveBeenCalledTimes(1);
    // In Change type….
    await pick(within(row()).getByRole("button", { name: "More" }), "Change type");
    const note = await screen.findByRole("textbox", { name: /note/i });
    await arrives("Theirs, later", "w3");
    fireEvent.change(note, { target: { value: "Mine again" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(commands.changeLink).toHaveBeenLastCalledWith(
      "k1",
      "Supports",
      false,
      "Mine again",
      "w2",
    );
  });

  it("the note's field stays while another window is in front (D221)", async () => {
    addLink("k1", "Supports", P("p1"), P("p2"));
    await openPaper();
    fireEvent.keyDown(await screen.findByRole("row", { name: /Efficacy/ }), { key: "F2" });
    const field = screen.getByRole("textbox", { name: "Note" });
    fireEvent.change(field, { target: { value: "half a thought" } });
    fireEvent.blur(field); // the window's own: the field is still the active element
    expect(commands.setLinkNote).not.toHaveBeenCalled();
    act(() => field.blur());
    expect(commands.setLinkNote).toHaveBeenCalledWith("k1", "half a thought", "v1");
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Note" })).toBeNull());
  });

  it("another paper never shows the links of the one before (D221)", async () => {
    addLink("k1", "Supports", P("p1"), P("p2"), "p1's note");
    const view = (id: string) => (
      <ShellContext.Provider value={shell}>
        <PaperPanel
          target={{ kind: "paper", id }}
          editing={null}
          onEditing={() => {}}
          focusKey={1}
          onClose={() => {}}
        />
      </ShellContext.Provider>
    );
    const { rerender } = render(view("p1"));
    await screen.findByText("p1's note");
    commands.links.mockImplementationOnce(() => Promise.reject("busy"));
    rerender(view("p3"));
    await screen.findByRole("heading", { name: "Insomnia guideline" });
    expect(screen.queryByText("p1's note")).toBeNull();
  });

  it("an Undo the core refuses says why (D221)", async () => {
    addLink("k1", "Supports", P("p1"), P("p2"));
    await openPaper();
    fireEvent.keyDown(await screen.findByRole("row", { name: /Efficacy/ }), { key: "Delete" });
    await waitFor(() => expect(lastToast()?.text).toBe("Moved the link to Trash"));
    const why = "These two already share a link of that type.";
    commands.restoreLink.mockImplementationOnce(() => Promise.reject(why));
    await undo();
    // The same again would be refused too: no Retry (D267).
    expect(lastToast()).toEqual({ text: `Couldn't undo that. ${why}`, icon: "error" });
  });

  it("an Undo that fails for a technical reason keeps it out of the words", async () => {
    addLink("k1", "Supports", P("p1"), P("p2"));
    db.files.push({ ...core.blank, id: "a1", owner: P("p1"), url: "https://a.org/x" });
    await openPaper();
    for (const [row, moved, command] of [
      [/Efficacy/, "Moved the link to Trash", commands.restoreLink],
      [/a.org/, "Removed a.org", commands.restoreAttachment],
    ] as const) {
      fireEvent.keyDown(await screen.findByRole("row", { name: row }), { key: "Delete" });
      await waitFor(() => expect(lastToast()?.text).toBe(moved));
      command.mockImplementationOnce(() => Promise.reject("database is locked"));
      await undo();
      expect(lastToast().text).toBe("Couldn't undo that. Nothing changed.");
      expect(lastToast().action?.label).toBe("Retry");
    }
  });

  it("following a link opens its other end; Back and Alt ← return to where you were", async () => {
    addLink("k1", "Supports", P("p1"), P("p2"));
    addLead("l1", "Early beats high.");
    addLink("k2", "Related", P("p2"), L("l1"));
    db.leads[0].state = "Resolved";
    await openPaper();
    expect(screen.queryByRole("button", { name: /^Back to/ })).toBeNull();
    fireEvent.click(await screen.findByRole("row", { name: /Efficacy/ }));
    await screen.findByRole("heading", { level: 2, name: "Efficacy of melatonin" });
    expect(screen.getByRole("button", { name: "Back to Melatonin for sleep" })).toBeTruthy();
    // A resolved lead's claim steps back (LeadCard).
    await screen.findByText("Early beats high.", { selector: ".row-words.resolved *" });
    fireEvent.click(await screen.findByRole("row", { name: /Early beats high/ }));
    await screen.findByRole("heading", { level: 2, name: "Early beats high." });
    fireEvent.keyDown(screen.getByRole("complementary", { name: "Lead" }), {
      key: "ArrowLeft",
      altKey: true,
    });
    await screen.findByRole("heading", { level: 2, name: "Efficacy of melatonin" });
    fireEvent.click(screen.getByRole("button", { name: "Back to Melatonin for sleep" }));
    await screen.findByRole("heading", { level: 2, name: "Melatonin for sleep" });
    expect(screen.queryByRole("button", { name: /^Back to/ })).toBeNull();
  });

  it("after following a lead's link, the lead's own menu opens it again", async () => {
    addLead("l1", "Early beats high.");
    addLink("k1", "Related", P("p2"), L("l1"));
    db.leads[0].state = "Open";
    await openInbox();
    const row = await screen.findByRole("row", { name: /Early beats high/ });
    fireEvent.click(row);
    await screen.findByRole("heading", { level: 2, name: "Early beats high." });
    fireEvent.click(await section("Links").findByRole("row", { name: /Efficacy/ }));
    await screen.findByRole("heading", { level: 2, name: "Efficacy of melatonin" });
    await pick(within(row).getByRole("button", { name: "More" }), "Link to");
    expect(await screen.findByRole("dialog", { name: /^Link/ })).toBeTruthy();
  });
  it("a finding followed to is focused and tinted for a moment", async () => {
    addLink("k1", "Extends", P("p2"), F("f1"));
    await openPaper("p2");
    fireEvent.click(await screen.findByRole("row", { name: /Seven minutes faster/ }));
    await screen.findByRole("heading", { level: 2, name: "Melatonin for sleep" });
    await waitFor(() =>
      expect(document.querySelector('[data-finding="f1"]')?.className).toContain("found"),
    );
    expect(document.activeElement?.getAttribute("data-finding")).toBe("f1");
  });
});

describe("attachments (C14, D202)", () => {
  const image = (name: string, size = 10, type = "image/png") => {
    const file = new File(["x"], name, { type });
    Object.defineProperty(file, "size", { value: size });
    return file;
  };

  it("a caption's edit says which version it started from; left as it was, it isn't an edit", async () => {
    db.files.push({
      ...core.blank,
      id: "a1",
      owner: P("p1"),
      url: "https://a.org",
      caption: "Old",
    });
    await openPaper();
    const row = () => section("Attachments").getByRole("row");
    const field = () => screen.getByRole("textbox", { name: "Caption" });
    const arrives = async (caption: string, caption_version: string) => {
      Object.assign(db.files[0], { caption, caption_version });
      const asked = commands.attachments.mock.calls.length;
      act(changed);
      await waitFor(() => expect(commands.attachments.mock.calls.length).toBeGreaterThan(asked));
      await act(async () => {});
    };
    await section("Attachments").findByText("Old");
    act(() => row().focus());
    fireEvent.keyDown(row(), { key: "F2" });
    await arrives("Theirs", "w1");
    act(() => field().blur());
    await section("Attachments").findByText("Theirs");
    expect(commands.setCaption).not.toHaveBeenCalled();
    fireEvent.keyDown(row(), { key: "F2" });
    await arrives("Theirs again", "w2");
    fireEvent.change(field(), { target: { value: "Mine" } });
    act(() => field().blur());
    await section("Attachments").findByText("Mine");
    expect(commands.setCaption).toHaveBeenLastCalledWith("a1", "Mine", "w1");
  });

  it("a link is checked on Add, never while you type; the core's refusal shows as it is", async () => {
    await openPaper();
    const add = () => section("Attachments").getByRole("button", { name: "Attachment" });
    await pick(add(), "Add a link");
    const field = await screen.findByRole("textbox", { name: "Link" });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "sleep foundation" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect((await screen.findByRole("alert")).textContent).toContain("That isn't a link.");
    fireEvent.change(field, { target: { value: "https://www.reddit.com/r/sleep/1" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.submit(field);
    const row = await section("Attachments").findByRole("row");
    // The site without "www.", then the rest of the address.
    expect(row.textContent).toContain("reddit.com/r/sleep/1");
    expect(row.textContent).not.toContain("www.");
    await pick(add(), "Add a link");
    const again = await screen.findByRole("textbox", { name: "Link" });
    fireEvent.change(again, { target: { value: "https://www.reddit.com/r/sleep/1" } });
    fireEvent.submit(again);
    expect((await screen.findByRole("alert")).textContent).toBe("This link is already attached.");
    fireEvent.keyDown(again, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Link" })).toBeNull();
  });

  it("dropped files: an image is kept, a large one asks first, another kind is refused", async () => {
    const scrolled = vi.fn();
    Object.assign(Element.prototype, { scrollIntoView: scrolled });
    await openPaper();
    const panel = screen.getByRole("complementary", { name: "Paper" });
    const files = [
      image("figure.png"),
      image("poster.png", 25 * 1024 * 1024),
      image("protocol.pdf", 10, "application/pdf"),
    ];
    fireEvent.dragOver(panel, { dataTransfer: { types: ["Files"], files } });
    expect(await screen.findByText("Drop to attach to this paper")).toBeTruthy();
    fireEvent.drop(panel, { dataTransfer: { types: ["Files"], files } });
    expect(screen.queryByText("Drop to attach to this paper")).toBeNull();
    expect(scrolled).toHaveBeenCalled(); // where the row, or why not, shows
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    await screen.findByRole("row", { name: "figure.png" });
    expect(commands.attachImage).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/^protocol.pdf isn't an image\./)).toBeTruthy();
    expect(screen.getByText(/^poster.png is 25 MB\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add anyway" }));
    await screen.findByRole("row", { name: "poster.png" });
    expect(screen.queryByText(/^poster.png is/)).toBeNull();
  });

  it("an image that couldn't be kept isn't called something else (D221)", async () => {
    await openPaper();
    const panel = screen.getByRole("complementary", { name: "Paper" });
    const drop = (file: File) =>
      fireEvent.drop(panel, { dataTransfer: { types: ["Files"], files: [file] } });
    commands.attachImage.mockImplementationOnce(() => Promise.reject("no space on the disk"));
    drop(image("figure.png"));
    await waitFor(() =>
      expect(lastToast()?.text).toBe("Couldn't add figure.png. Nothing changed."),
    );
    expect(screen.queryByText(/isn't an image/)).toBeNull();
    // Its name says PNG, its content doesn't.
    drop(new File([], "notes.png", { type: "image/png" }));
    expect(await screen.findByText(/^notes.png isn't an image\./)).toBeTruthy();
  });

  it("Ctrl V adds an image or a link to the section, and stays the field's inside one", async () => {
    await openPaper();
    const at = section("Attachments").getByText("No attachments");
    fireEvent.paste(at, { clipboardData: { files: [], getData: () => "just words" } });
    expect(commands.attachLink).not.toHaveBeenCalled();
    fireEvent.paste(at, { clipboardData: { files: [], getData: () => "https://a.org/x" } });
    expect(commands.attachLink).toHaveBeenCalledWith(P("p1"), "https://a.org/x", false);
    fireEvent.paste(at, { clipboardData: { files: [image("shot.png")], getData: () => "" } });
    await screen.findByRole("row", { name: "shot.png" });
  });

  it("the viewer walks the images with ← →; Esc closes it and returns to the row", async () => {
    db.files = ["one.png", "two.png"].map((name, i) => ({
      ...core.blank,
      id: `i${i}`,
      owner: P("p1"),
      kind: "Image",
      name,
    }));
    await openPaper();
    fireEvent.click(await screen.findByRole("row", { name: "one.png" }));
    const viewer = await screen.findByRole("dialog", { name: "one.png" });
    expect(viewer.textContent).toContain("1 of 2");
    fireEvent.keyDown(viewer, { key: "ArrowRight" });
    expect(screen.getByRole("dialog", { name: "two.png" }).textContent).toContain("2 of 2");
    fireEvent.keyDown(viewer, { key: "ArrowRight" });
    expect(screen.getByRole("dialog", { name: "two.png" })).toBeTruthy();
    fireEvent.keyDown(viewer, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("row", { name: "one.png" }));
  });

  it("an Undo refused because the link is there again says so (D221)", async () => {
    db.files.push({ ...core.blank, id: "a1", owner: P("p1"), url: "https://a.org/x" });
    await openPaper();
    fireEvent.keyDown(await screen.findByRole("row", { name: /a.org/ }), { key: "Delete" });
    await waitFor(() => expect(lastToast()?.text).toBe("Removed a.org"));
    const why = "This link is already attached.";
    commands.restoreAttachment.mockImplementationOnce(() => Promise.reject(why));
    await undo();
    expect(lastToast()).toEqual({ text: `Couldn't undo that. ${why}`, icon: "error" });
  });

  it("an image that can't be shown says so and can be removed; Undo is the toast's", async () => {
    db.files = [{ ...core.blank, id: "broken", owner: P("p1"), kind: "Image", name: "scan.png" }];
    await openPaper();
    const row = await screen.findByRole("row", { name: "scan.png" });
    expect(await within(row).findByText(/Couldn't open this image\./)).toBeTruthy();
    act(() => row.focus());
    fireEvent.keyDown(row, { key: "Delete" });
    await waitFor(() => expect(lastToast().text).toBe("Removed scan.png"));
    await waitFor(() => expect(screen.queryByRole("row", { name: "scan.png" })).toBeNull());
    await undo();
    await screen.findByRole("row", { name: "scan.png" });
  });
});

describe("leads on the Inbox page (S10, D206)", () => {
  it("a claim that arrives while you edit isn't taken: yours says which one it started from", async () => {
    addLead("l1", "Early beats high.");
    await openInbox();
    fireEvent.click(await screen.findByText("Early beats high."));
    fireEvent.click(await screen.findByRole("heading", { level: 2, name: "Early beats high." }));
    const field = screen.getByRole("textbox", { name: "Claim" });
    Object.assign(db.leads[0], { text: "Theirs", version: "w1" });
    act(changed);
    await screen.findByText("Theirs");
    fireEvent.change(field, { target: { value: "Mine" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await screen.findByRole("heading", { level: 2, name: "Mine" });
    expect(commands.setLeadText).toHaveBeenLastCalledWith("l1", "Mine", "v1");
  });

  it("a group above the papers, three at first; the count is all of them (D257)", async () => {
    ["a", "b", "c", "d", "e"].forEach((l) => addLead(l, `Claim ${l}`));
    await openInbox();
    const rows = () => document.querySelectorAll(".paper-row");
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(screen.getByText("Leads").textContent).toBe("Leads 5");
    expect(screen.getByText("Papers").textContent).toBe("Papers 1");
    fireEvent.click(screen.getByRole("button", { name: "Show 2 more" }));
    expect(rows()).toHaveLength(6);
    fireEvent.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(rows()).toHaveLength(4);
    // The labels and the button are rows of the grid, their buttons in a cell (D268).
    const grid = screen.getByRole("grid", { name: "Inbox" });
    for (const button of within(grid).getAllByRole("button"))
      expect(button.closest("[role=gridcell]")?.closest("[role=row]")).toBeTruthy();
  });

  it("the label folds the group, on this device; adding a lead or going to one opens it (D257)", async () => {
    ["a", "b"].forEach((l) => addLead(l, `Claim ${l}`));
    await openInbox();
    const label = () => screen.getByRole("button", { name: /^Leads/ });
    const claims = () => screen.queryAllByText(/^Claim/).length;
    await waitFor(() => expect(claims()).toBe(2));
    // ↑ from the first row stops on it, and ↓ comes back.
    const first = document.querySelector<HTMLElement>(".paper-row")!;
    act(() => first.focus());
    fireEvent.keyDown(first, { key: "ArrowUp" });
    expect(document.activeElement).toBe(label());
    fireEvent.keyDown(label(), { key: "ArrowDown" });
    expect(document.activeElement).toBe(first);

    fireEvent.click(label());
    expect(claims()).toBe(0);
    expect(label().getAttribute("aria-expanded")).toBe("false");
    cleanup();
    await openInbox();
    await waitFor(() => expect(label().getAttribute("aria-expanded")).toBe("false"));
    fireEvent.click(screen.getByRole("button", { name: "Lead" }));
    expect(claims()).toBe(2);

    fireEvent.keyDown(screen.getByRole("textbox", { name: "Claim" }), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Claim" })).toBeNull());
    fireEvent.click(label());
    addLink("k1", "Supports", P("p1"), L("a"));
    fireEvent.click(screen.getByText("Melatonin for sleep"));
    fireEvent.click(await screen.findByText("Claim a"));
    await waitFor(() => expect(label().getAttribute("aria-expanded")).toBe("true"));
  });

  it("folding and unfolding it keeps the focus on its label (D273)", async () => {
    addLead("a", "Claim a");
    await openInbox();
    const label = await screen.findByRole("button", { name: /^Leads/ });
    label.focus();
    for (const open of ["false", "true"]) {
      fireEvent.click(label);
      expect(document.activeElement).toBe(label);
      expect(label.getAttribute("aria-expanded")).toBe(open);
    }
  });

  it("folded with no papers waiting, it keeps its label, and only Papers is empty (D257)", async () => {
    addLead("a", "Claim a");
    localStorage.setItem("folded:leads", "1");
    commands.inbox.mockImplementation(() => Promise.resolve([]));
    withShell(<Inbox active request={null} anyPapers />);
    expect((await screen.findByRole("button", { name: /^Leads/ })).textContent).toBe("Leads 1");
    expect(screen.getByText("Papers").textContent).toBe("Papers 0");
    expect(screen.getByText("Inbox zero").closest(".empty")?.className).toContain("compact");
    commands.inbox.mockReset();
  });

  it("no open leads: the page is as it was, with + Lead in its header", async () => {
    await openInbox();
    expect(screen.queryByText("Leads")).toBeNull();
    expect(screen.queryByText("Papers")).toBeNull();
    expect(screen.getByRole("button", { name: "Lead" })).toBeTruthy();
  });

  it("a new lead is kept once its claim has text; Esc with nothing typed leaves nothing", async () => {
    await openInbox();
    fireEvent.click(screen.getByRole("button", { name: "Lead" }));
    const field = screen.getByRole("textbox", { name: "Claim" });
    expect(document.activeElement).toBe(field);
    expect(screen.getByText("Not saved yet")).toBeTruthy();
    fireEvent.keyDown(field, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Claim" })).toBeNull());
    expect(commands.createLead).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Lead" }));
    const claim = screen.getByRole("textbox", { name: "Claim" });
    fireEvent.change(claim, { target: { value: "N" } });
    await waitFor(() => expect(commands.createLead).toHaveBeenCalledWith("N", null));
    // The same field goes on under your typing, and saves as you type.
    await screen.findByText(/^Lead · open · noted/, { selector: ".lead-state span" });
    expect(document.activeElement).toBe(claim);
    fireEvent.change(claim, { target: { value: "Naps don't hurt" } });
    await waitFor(() =>
      expect(commands.setLeadText).toHaveBeenCalledWith(
        expect.any(String),
        "Naps don't hurt",
        "v1",
      ),
    );
    // The next save of the same edit starts from what the last one returned.
    const { text_version } = await commands.setLeadText.mock.results[0].value;
    fireEvent.change(claim, { target: { value: "Naps don't hurt sleep" } });
    await waitFor(() =>
      expect(commands.setLeadText).toHaveBeenLastCalledWith(
        expect.any(String),
        "Naps don't hurt sleep",
        text_version,
      ),
    );
    expect(commands.createLead).toHaveBeenCalledTimes(1);
  });

  it("linking a paper to it resolves it: the row stays until you move on, and Undo opens it", async () => {
    addLead("l1", "Early beats high.");
    await openInbox();
    fireEvent.click(await screen.findByText("Early beats high."));
    await screen.findByRole("heading", { level: 2, name: "Early beats high." });
    fireEvent.click(section("Links").getByRole("button", { name: "Link" }));
    fireEvent.change(await screen.findByRole("combobox"), { target: { value: "Efficacy" } });
    fireEvent.click(await screen.findByRole("option"));
    fireEvent.keyDown(await screen.findByRole("radiogroup"), { key: "1" });
    // From a lead, Supports points at it: the evidence backs the claim.
    expect(screen.getByText("supports").parentElement?.textContent).toBe(
      "Auld 2017 supports this lead.",
    );
    fireEvent.click(dialog().getByRole("button", { name: "Link" }));
    await waitFor(() =>
      expect(commands.createLink).toHaveBeenCalledWith(P("p2"), L("l1"), "Supports", ""),
    );
    await waitFor(() => expect(lastToast().text).toBe("Resolved"));
    await screen.findByText(/supported by Auld 2017$/, { selector: ".lead-state span" });
    // Its row stays, with the resolved mark.
    await screen.findByRole("img", { name: "Lead, resolved" });
    expect(screen.getByText("Leads").textContent).toBe("Leads 0");
    await undo();
    await screen.findByText(/^Lead · open/, { selector: ".lead-state span" });
    // Resolved again, then on to a paper: its row goes.
    await act(async () => void commands.createLink(P("p2"), L("l1"), "Supports", ""));
    await screen.findByText(/^Lead · resolved/, { selector: ".lead-state span" });
    fireEvent.click(screen.getByText("Melatonin for sleep"));
    await waitFor(() => expect(screen.queryByText("Early beats high.")).toBeNull());
  });

  it("a resolved lead's row folds away when you go on to another lead", async () => {
    addLead("l1", "Early beats high.");
    addLead("l2", "Naps delay sleep.");
    await openInbox();
    fireEvent.click(await screen.findByText("Early beats high."));
    await screen.findByRole("heading", { level: 2, name: "Early beats high." });
    await act(async () => void commands.createLink(P("p2"), L("l1"), "Supports", ""));
    await screen.findByText(/^Lead · resolved/, { selector: ".lead-state span" });
    fireEvent.click(screen.getByText("Naps delay sleep."));
    const row = screen.getByText("Early beats high.", { selector: ".paper-row *" });
    expect(row.closest("[role=row]")!.classList).toContain("leaving");
    await waitFor(() => expect(screen.queryByText("Early beats high.")).toBeNull());
  });

  it("Re-open keeps the link and has Undo", async () => {
    addLead("l1", "Early beats high.");
    addLink("k1", "Supports", P("p1"), L("l1"));
    Object.assign(db.leads[0], { state: "Resolved", by: "k1" });
    await openPaper();
    fireEvent.click(await screen.findByRole("row", { name: /Early beats high/ }));
    await screen.findByText(/supported by Ferracioli-Oda 2013$/);
    await pick(screen.getAllByRole("button", { name: "More" })[0], "Re-open");
    await screen.findByText(/^Lead · open/);
    expect(screen.getByRole("row", { name: /Melatonin for sleep/ })).toBeTruthy();
    expect(lastToast().text).toBe("Re-opened");
    await undo();
    await screen.findByText(/^Lead · resolved/);
  });

  it("the claim is edited in place: Esc puts it back, an emptied one isn't saved", async () => {
    addLead("l1", "Early beats high.");
    await openInbox();
    fireEvent.click(await screen.findByText("Early beats high."));
    fireEvent.click(await screen.findByRole("heading", { level: 2, name: "Early beats high." }));
    let field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Claim" });
    fireEvent.change(field, { target: { value: "Something else" } });
    fireEvent.keyDown(field, { key: "Escape" });
    await screen.findByRole("heading", { level: 2, name: "Early beats high." });
    fireEvent.click(screen.getByRole("heading", { level: 2 }));
    field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Claim" });
    fireEvent.change(field, { target: { value: "  " } });
    expect(screen.getByText(/^A lead needs its claim/)).toBeTruthy();
    // Enter waits for words; leaving puts the old claim back.
    fireEvent.keyDown(field, { key: "Enter" });
    expect(screen.getByRole("textbox", { name: "Claim" })).toBeTruthy();
    act(() => field.blur());
    await screen.findByRole("heading", { level: 2, name: "Early beats high." });
    expect(commands.setLeadText).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("heading", { level: 2 }));
    field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Claim" });
    expect(field.maxLength).toBe(1000);
    fireEvent.change(field, { target: { value: "x".repeat(912) } });
    expect(screen.getByText("912 / 1,000")).toBeTruthy();
    fireEvent.change(field, { target: { value: "Earlier beats higher." } });
    fireEvent.keyDown(field, { key: "Enter" });
    await screen.findByRole("heading", { level: 2, name: "Earlier beats higher." });
    expect(commands.setLeadText).toHaveBeenCalledWith("l1", "Earlier beats higher.", "v1");
  });

  it("Del on its row moves it to Trash; Undo brings it back", async () => {
    addLead("l1", "Early beats high.");
    await openInbox();
    const row = (await screen.findByText("Early beats high.")).closest<HTMLElement>("[role=row]")!;
    act(() => row.focus());
    fireEvent.keyDown(row, { key: "Delete" });
    await waitFor(() => expect(lastToast().text).toBe("Moved the lead to Trash"));
    await waitFor(() => expect(screen.queryByText("Early beats high.")).toBeNull());
    await undo();
    await waitFor(() => expect(screen.getAllByText("Early beats high.").length).toBeGreaterThan(0));
  });
});

describe("Add link starts a lead (D209)", () => {
  const popover = () => {
    const anchor = { current: document.body };
    withShell(<AddPopover link anchor={anchor} onClose={() => {}} onByHand={() => {}} />);
    return screen.getByRole("textbox", { name: "A link" });
  };

  it("a link with a DOI adds the paper; any other offers New lead", async () => {
    const field = popover();
    fireEvent.change(field, { target: { value: "https://doi.org/10.1/x" } });
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>("button", { name: "Add to Inbox" }).disabled).toBe(
        false,
      ),
    );
    fireEvent.change(field, { target: { value: "https://www.reddit.com/r/sleep/1" } });
    fireEvent.click(await screen.findByRole("button", { name: "New lead" }));
    expect(shell.go).toHaveBeenCalledWith("inbox", {
      lead: { link: "https://www.reddit.com/r/sleep/1" },
    });
  });

  it("the new lead holds the link, and asks before it goes without a claim", async () => {
    const url = "https://www.reddit.com/r/sleep/1";
    await openInbox({ lead: { link: url } });
    expect(section("Attachments").getByText("reddit.com")).toBeTruthy();
    fireEvent.click(screen.getByText("Melatonin for sleep"));
    expect(await screen.findByText("Discard this lead?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    const field = screen.getByRole("textbox", { name: "Claim" });
    fireEvent.change(field, { target: { value: "Cherries help" } });
    await waitFor(() => expect(commands.createLead).toHaveBeenCalledWith("Cherries help", url));
  });
});

describe("a retracted paper says so wherever it shows (D216)", () => {
  const says = (el: Element) => within(el as HTMLElement).queryByText("Retracted");
  it("in a paper's links, on the finding's card, in Link to… and the type picker", async () => {
    retracted.add("p2");
    addLink("k1", "Supports", P("p1"), P("p2"));
    addLink("k2", "Contradicts", F("f1"), P("p2"));
    addLink("k3", "Related", P("p1"), P("p3"));
    concern.add("p3");
    await openPaper();
    const rows = await section("Links").findAllByRole("row");
    expect(rows.map((r) => !!says(r))).toEqual([true, true, false]);
    // Its name says it too, for a screen reader moving by rows: whichever label its badge shows.
    expect(rows[0].getAttribute("aria-label")).toBe("Supports: Efficacy of melatonin. Retracted.");
    expect(rows[2].getAttribute("aria-label")).toBe(
      "Related: Insomnia guideline. Expression of concern.",
    );
    expect(says(screen.getByRole("list", { name: "This finding's links" }))).toBeTruthy();
    fireEvent.click(section("Links").getByRole("button", { name: "Link" }));
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => !!says(o))).toEqual([true, false]);
    fireEvent.mouseDown(options[0]);
    fireEvent.click(options[0]);
    expect(says(screen.getByRole("dialog"))).toBeTruthy();
  });
  it("on a lead it resolved: its row and its own line", async () => {
    retracted.add("p2");
    addLead("l1", "Low doses work");
    await openInbox();
    fireEvent.click(await screen.findByRole("row", { name: /Low doses work/ }));
    await screen.findByRole("region", { name: "Links" });
    await act(async () => void (await commands.createLink(P("p2"), L("l1"), "Supports", "")));
    const line = await screen.findByText(/^Lead · resolved .* supported by Auld 2017$/, {
      selector: ".state-line span",
    });
    expect(says(line.closest(".state-line")!)).toBeTruthy();
    // The list reloads on its own, a moment after the paper view.
    await waitFor(() =>
      expect(says(screen.getByRole("row", { name: /Low doses work/ }))).toBeTruthy(),
    );
  });
});

describe("the keyboard keeps its place (D218)", () => {
  const gridRows = (name: string) => section(name).findAllByRole("row");
  it("deleting a link from its menu goes to the next row, and from the last one to + Link", async () => {
    addLink("k1", "Supports", P("p1"), P("p2"));
    addLink("k2", "Related", P("p1"), P("p3"));
    await openPaper();
    const [first, second] = await gridRows("Links");
    await pick(within(first).getByRole("button", { name: "More" }), "Delete");
    expect(document.activeElement).toBe(second);
    // It folds away under the keys, no longer a row to go to.
    expect(first.classList).toContain("leaving");
    fireEvent.keyDown(second, { key: "ArrowUp" });
    expect(document.activeElement).toBe(second);
    await waitFor(() => expect(section("Links").getAllByRole("row")).toHaveLength(1));
    await pick(section("Links").getByRole("button", { name: "More" }), "Delete");
    expect(document.activeElement).toBe(section("Links").getByRole("button", { name: "Link" }));
  });
  it("a link you attach has it, and Esc gives it back to + Attachment", async () => {
    await openPaper();
    const plus = section("Attachments").getByRole("button", { name: "Attachment" });
    await pick(plus, "Add a link");
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Link" }), { key: "Escape" });
    expect(document.activeElement).toBe(plus);
    await pick(plus, "Add a link");
    const field = screen.getByRole("textbox", { name: "Link" });
    fireEvent.change(field, { target: { value: "https://reddit.com/r/sleep" } });
    fireEvent.submit(field.closest("form")!);
    const [row] = await gridRows("Attachments");
    await waitFor(() => expect(document.activeElement).toBe(row));
  });
});

describe("the title bar (C7, D192)", () => {
  it("is drawn with Windows' three buttons, out of the Tab order; they act on the window", () => {
    Object.assign(window, { __TAURI_INTERNALS__: {} });
    render(<TitleBar />);
    const names = ["Minimize", "Maximize", "Close"];
    const buttons = names.map((name) => screen.getByRole("button", { name }));
    expect(buttons.map((b) => b.tabIndex)).toEqual([-1, -1, -1]);
    buttons.forEach((b) => fireEvent.click(b));
    expect(win.minimize).toHaveBeenCalled();
    expect(win.toggleMaximize).toHaveBeenCalled();
    expect(win.close).toHaveBeenCalled();
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });

  it("pressing it under a dialog leaves you in the dialog (D219); else it leaves your field, which saves it", () => {
    const { rerender } = render(<TitleBar />);
    const press = () => fireEvent.mouseDown(screen.getByRole("button", { name: "Close" }));
    expect(press()).toBe(true);
    rerender(
      <>
        <TitleBar />
        <div className="scrim" />
      </>,
    );
    expect(press()).toBe(false);
  });

  it.each([true, false])(
    "however the window closes, it leaves your field first, which saves it (in front: %s) (D221)",
    async (inFront) => {
      Object.assign(window, { __TAURI_INTERNALS__: {} });
      const focus = vi.spyOn(document, "hasFocus").mockReturnValue(inFront);
      render(<TitleBar />);
      addLink("k1", "Supports", P("p1"), P("p2"));
      await openPaper();
      fireEvent.keyDown(await screen.findByRole("row", { name: /Efficacy/ }), { key: "F2" });
      const field = screen.getByRole("textbox", { name: "Note" });
      fireEvent.change(field, { target: { value: "half a thought" } });
      // Behind another window, Chromium leaves a field without an event; jsdom sends one.
      const swallow = (e: Event) => e.stopImmediatePropagation();
      if (!inFront) window.addEventListener("focusout", swallow, { capture: true, once: true });
      await act(async () => win.onCloseRequested.mock.lastCall![0]());
      expect(commands.setLinkNote).toHaveBeenCalledExactlyOnceWith("k1", "half a thought", "v1");
      focus.mockRestore();
      delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    },
  );

  it("the window waits for what has to end first (F-14)", async () => {
    Object.assign(window, { __TAURI_INTERNALS__: {} });
    render(<TitleBar />);
    let end!: () => void;
    const job = () => new Promise<void>((r) => (end = r));
    closing.add(job);
    let closed = false;
    const leave = win.onCloseRequested.mock.lastCall![0] as () => unknown;
    const close = Promise.resolve(leave()).then(() => (closed = true));
    await act(async () => {});
    expect(closed).toBe(false);
    end();
    await close;
    closing.delete(job);
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });

  it("a drive that stopped answering doesn't keep the window open", async () => {
    Object.assign(window, { __TAURI_INTERNALS__: {} });
    render(<TitleBar />);
    const stuck = () => new Promise<void>(() => {});
    closing.add(stuck);
    vi.useFakeTimers();
    let closed = false;
    const leave = win.onCloseRequested.mock.lastCall![0] as () => unknown;
    void Promise.resolve(leave()).then(() => (closed = true));
    await vi.advanceTimersByTimeAsync(9_000);
    expect(closed).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(closed).toBe(true);
    vi.useRealTimers();
    closing.delete(stuck);
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });

  it("moves the window once the pointer moves, never on a click; a double-click maximizes", () => {
    Object.assign(window, { __TAURI_INTERNALS__: {} });
    win.toggleMaximize.mockClear();
    const held = new Set<number>(); // jsdom has no pointer capture
    Object.assign(Element.prototype, {
      setPointerCapture: (id: number) => held.add(id),
      hasPointerCapture: (id: number) => held.has(id),
      releasePointerCapture: (id: number) => held.delete(id),
    });
    const { container } = render(<TitleBar />);
    const band = container.querySelector(".titlebar")!;
    fireEvent.pointerDown(screen.getByRole("button", { name: "Minimize" }), { pointerId: 1 });
    fireEvent.pointerMove(band, { pointerId: 1 });
    fireEvent.pointerDown(band, { pointerId: 1 });
    expect(win.startDragging).not.toHaveBeenCalled();
    fireEvent.pointerMove(band, { pointerId: 1 });
    fireEvent.pointerMove(band, { pointerId: 1 });
    expect(win.startDragging).toHaveBeenCalledTimes(1);
    fireEvent.doubleClick(screen.getByRole("button", { name: "Minimize" }));
    expect(win.toggleMaximize).not.toHaveBeenCalled();
    fireEvent.doubleClick(band);
    expect(win.toggleMaximize).toHaveBeenCalledTimes(1);
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });
});
