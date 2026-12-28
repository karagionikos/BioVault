// @vitest-environment jsdom
// What the shell does for every page: the last Undo on Ctrl Z (D259), what arrives and leaves with a
// move (README § Motion), and the window when the interface fails (D258).

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Crash } from "./components/Crash";
import { ToastView, type Toast } from "./components/feedback";
import { Dialog } from "./components/overlays";
import { keepFocus, watchInput } from "./lib/dom";
import { useLeaving } from "./lib/leaving";
import { useToasts } from "./lib/useToasts";

// The window's own buttons ask only what has to end before it closes.
vi.mock("./state", () => ({ closing: new Set() }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: vi.fn() }));

afterEach(cleanup);

describe("the last Undo stays on Ctrl Z (D259)", () => {
  let say: (toast: Toast) => void;
  function Shell() {
    const toasts = useToasts();
    say = toasts.say;
    const { toast } = toasts;
    return (
      <>
        <input aria-label="Name" />
        {toast && <ToastView key={toast.n} toast={toast.toast} onDone={toasts.closeToast} />}
      </>
    );
  }
  const undo = async (at: Element = document.body) => {
    await act(async () => void fireEvent.keyDown(at, { key: "z", ctrlKey: true }));
  };
  const offer = (text: string, run: () => unknown) =>
    act(() => say({ text, action: { label: "Undo", undo: true, run } }));
  const gone = () => act(() => void vi.advanceTimersByTime(5000));
  beforeEach(() => {
    vi.useFakeTimers();
    document.documentElement.style.setProperty("--duration-toast", "5000ms");
    render(<Shell />);
  });
  afterEach(() => {
    vi.useRealTimers();
    document.documentElement.removeAttribute("style");
  });

  it("while its toast shows, it goes with it; one step only", async () => {
    const back = vi.fn();
    offer("Deleted a note", back);
    await undo();
    expect(back).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).toBeNull();
    await undo();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("once the toast has gone it still works, and says what came back", async () => {
    const back = vi.fn(() => Promise.resolve());
    offer("Deleted a note", back);
    gone();
    expect(screen.queryByRole("status")).toBeNull();
    await undo();
    expect(back).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("Undone: deleted a note");
  });

  it("another message doesn't take its place; another Undo does", async () => {
    const [first, second] = [vi.fn(), vi.fn()];
    offer("Deleted a note", first);
    act(() => say({ text: "Copied the DOI" }));
    await undo();
    expect(first).toHaveBeenCalledTimes(1);
    offer("Deleted a note", first);
    offer("Tidied up", second);
    gone();
    await undo();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
  });

  it("an Undo with a message of its own keeps it, and one that fails isn't called undone", async () => {
    offer("Saved to the Inbox", () => act(() => say({ text: "Moved to Trash" })));
    gone();
    await undo();
    expect(screen.getByRole("status").textContent).toBe("Moved to Trash");
    // `undone` never resolves after a refusal.
    offer("Deleted a note", () => new Promise(() => {}));
    gone();
    await undo();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("in a text field Ctrl Z is the field's own", async () => {
    const back = vi.fn();
    offer("Deleted a note", back);
    await undo(screen.getByRole("textbox"));
    expect(back).not.toHaveBeenCalled();
  });
});

describe("what leaves with a move (README § Motion)", () => {
  function Pane({ label }: { label: string }) {
    const root = useRef<HTMLElement>(null);
    useLeaving(root, "base-exit", "right");
    return (
      <aside ref={root} aria-label={label} data-region="panel">
        <button type="button">In {label}</button>
      </aside>
    );
  }
  const page = (what: React.ReactNode) => (
    <div className="canvas">
      <button type="button">Row</button>
      {what}
    </div>
  );
  let stop: (() => void)[] = [];
  beforeEach(() => {
    vi.useFakeTimers();
    const { style } = document.documentElement;
    style.setProperty("--duration-base", "240ms");
    style.setProperty("--duration-base-exit", "180ms");
    // jsdom draws nothing: every element counts as on the screen.
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    stop = [keepFocus(), watchInput()];
    fireEvent.pointerDown(document.body);
  });
  afterEach(() => {
    stop.forEach((off) => off());
    vi.restoreAllMocks();
    vi.useRealTimers();
    document.documentElement.removeAttribute("style");
  });

  it("a pane slides in, and out over the page: out of reach, unread, then gone", async () => {
    const { rerender } = render(page(<Pane label="Paper" />));
    const pane = screen.getByRole("complementary", { name: "Paper" });
    expect(pane.dataset.entering).toBe("right");
    act(() => void vi.advanceTimersByTime(240));
    expect(pane.dataset.entering).toBeUndefined();
    await act(async () => rerender(page(null)));
    expect(pane.isConnected).toBe(true);
    expect(pane.dataset.leaving).toBe("right");
    expect(pane.inert).toBe(true);
    // F6 goes by `data-region`, and a reader by the tree of roles: it's in neither.
    expect(document.querySelector("[data-region]")).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
    act(() => void vi.advanceTimersByTime(180));
    expect(pane.isConnected).toBe(false);
  });

  it("another in its place swaps at once: nothing moves (D156)", async () => {
    const { rerender } = render(page(<Pane key="a" label="Paper" />));
    const first = screen.getByRole("complementary");
    await act(async () => rerender(page(<Pane key="b" label="Lead" />)));
    expect(first.isConnected).toBe(false);
    expect(screen.getByRole("complementary", { name: "Lead" }).dataset.entering).toBeUndefined();
  });

  it("nor does one the keyboard opens or closes", async () => {
    fireEvent.keyDown(screen.queryByText("Row") ?? document.body, { key: "Enter" });
    const { rerender } = render(page(<Pane label="Paper" />));
    const pane = screen.getByRole("complementary");
    expect(pane.dataset.entering).toBeUndefined();
    await act(async () => rerender(page(null)));
    expect(pane.isConnected).toBe(false);
  });

  it("the focus doesn't stay in it: it goes on to what is still there (D218)", async () => {
    document.documentElement.style.setProperty("--duration-fast", "160ms");
    const { rerender } = render(page(<Pane label="Paper" />));
    act(() => screen.getByRole("button", { name: "Row" }).focus());
    act(() => screen.getByRole("button", { name: "In Paper" }).focus());
    await act(async () => rerender(page(null)));
    await act(async () => void vi.advanceTimersByTime(170));
    expect(document.activeElement?.textContent).toBe("Row");
  });

  it("a dialog on its way out holds no shortcut back", async () => {
    const dialog = (
      <Dialog title="Compare" onCancel={() => {}} footer={<button type="button">Cancel</button>}>
        <p>Two papers</p>
      </Dialog>
    );
    const { rerender } = render(page(dialog));
    await act(async () => rerender(page(null)));
    expect(document.querySelector(".scrim")).toBeTruthy();
    expect(document.querySelector("[aria-modal=true]")).toBeNull();
    act(() => void vi.advanceTimersByTime(180));
    expect(document.querySelector(".scrim")).toBeNull();
  });
});

describe("the interface fails (D258)", () => {
  it("the plain window: what happened, that your vault is safe, Reload, and the window's buttons", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const Broken = () => {
      throw new Error("Cannot read properties of null");
    };
    render(
      <Crash>
        <Broken />
      </Crash>,
    );
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("Something went wrongYour vault is safe.Reload");
    expect(document.activeElement?.textContent).toBe("Reload");
    for (const name of ["Minimize", "Maximize", "Close"])
      expect(screen.getByRole("button", { name })).toBeTruthy();
    vi.restoreAllMocks();
  });
});
