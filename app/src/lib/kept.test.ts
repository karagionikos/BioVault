// A change that fails, said one way (D267).

import { afterEach, describe, expect, it, vi } from "vitest";
import type { Toast } from "../components/feedback";
import { failure, kept, notKept, opened, whenNotKept } from "./kept";

const said: Toast[] = [];
afterEach(() => {
  said.length = 0;
  whenNotKept(null);
});

describe("a change that fails (D267)", () => {
  it("what failed, then the reason, or else that nothing changed", () => {
    expect(notKept("database is locked", "Couldn't swap the link.")).toBe(
      "Couldn't swap the link. Nothing changed.",
    );
    expect(notKept("Your disk is full.", "Couldn't delete the lead.")).toBe(
      "Couldn't delete the lead. Your disk is full.",
    );
    expect(notKept(new Error("x"))).toBe("Couldn't save your change. Nothing changed.");
  });

  it("a link that can't be opened says so", async () => {
    whenNotKept((t) => said.push(t));
    await opened(Promise.resolve(null));
    await opened(Promise.reject("no browser"));
    expect(said.map((t) => t.text)).toEqual(["Couldn't open the link."]);
  });

  it("Retry only when the same thing can be tried again: never after a refusal", () => {
    const label = (why: unknown) => failure(why, "Couldn't add the link.", () => {}).action?.label;
    expect(label("database is locked")).toBe("Retry");
    expect(label("Your disk is full.")).toBe("Retry");
    expect(label("This link is already attached.")).toBeUndefined();
  });

  it("Retry does it again, and what follows waits until it's kept", async () => {
    whenNotKept((toast) => said.push(toast));
    const write = vi.fn<() => Promise<string>>();
    write.mockRejectedValueOnce("busy").mockResolvedValueOnce("made");
    const then = vi.fn();
    const done = kept(write, "Couldn't add a note.").then(then);
    await vi.waitFor(() => expect(said).toHaveLength(1));
    expect(said[0]).toMatchObject({ text: "Couldn't add a note. Nothing changed.", icon: "error" });
    expect(then).not.toHaveBeenCalled();
    said[0].action!.run();
    await done;
    expect(then).toHaveBeenCalledWith("made");
    expect(write).toHaveBeenCalledTimes(2);
  });
});
