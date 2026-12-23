// @vitest-environment jsdom
// Where focus goes: F6's landing in an area, and the net under a control that goes away (D218).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepFocus, landing } from "./dom";

const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const now = () => document.activeElement;
/** What removes a control is seen a moment later, then the net waits for what takes focus itself. */
const settle = async () => {
  await Promise.resolve();
  await vi.runAllTimersAsync();
};

let stop = () => {};
beforeEach(() => {
  vi.useFakeTimers();
  stop = keepFocus();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("F6's landing (D140)", () => {
  it("on a page with a paper open, the list is the main area's, and the title the paper view's", () => {
    document.body.innerHTML = `<main data-region="main">
        <button>Sort</button>
        <div role="row" tabindex="-1"></div><div role="row" tabindex="0" id="row"></div>
        <aside data-region="panel"><button>Process</button><h2 class="paper-title" tabindex="-1"></h2></aside>
      </main>`;
    expect(landing($("main"))).toBe($("#row"));
    expect(landing($("aside"))).toBe($("h2"));
    // A lead's heading is its claim (LeadCard).
    $("h2").className = "claim";
    expect(landing($("aside"))).toBe($("h2"));
  });
  it("an empty list: the area's first control, never one of the paper view's", () => {
    document.body.innerHTML = `<main data-region="main">
        <aside data-region="panel"><button>Process</button></aside><button id="sort">Sort</button>
      </main>`;
    expect(landing($("main"))).toBe($("#sort"));
  });
});

describe("focus never falls off the page (D218)", () => {
  it("a row's button that goes away leaves the focus on its row", async () => {
    document.body.innerHTML = `<div role="row" data-key="a" tabindex="0"><button>Save</button></div>`;
    $("button").focus();
    $("button").remove();
    expect(now()).toBe(document.body);
    await settle();
    expect(now()).toBe($("[role=row]"));
  });
  it("a row that moves to another group keeps it", async () => {
    document.body.innerHTML = `<section><div id="one"><div role="row" data-key="a" tabindex="-1"></div></div>
      <div id="two"><button>Other</button></div></section>`;
    $("[role=row]").focus();
    $("[role=row]").remove();
    $("#two").innerHTML += `<div role="row" data-key="a" tabindex="-1"></div>`;
    await settle();
    expect(now()).toBe($("#two [role=row]"));
  });
  it("from an overlay it goes back to where the overlay was opened", async () => {
    document.body.innerHTML = `<div id="root"><div role="row" data-key="a" tabindex="0"><button id="more"></button></div></div>`;
    $("#more").focus();
    document.body.insertAdjacentHTML("beforeend", `<div class="popover"><button></button></div>`);
    $(".popover button").focus();
    $(".popover").remove();
    await settle();
    expect(now()).toBe($("[role=row]"));
  });
  it("what takes the focus itself keeps it", async () => {
    document.body.innerHTML = `<div role="row" data-key="a" tabindex="0"><button></button></div><input />`;
    $("button").focus();
    $("button").remove();
    $("input").focus();
    await settle();
    expect(now()).toBe($("input"));
  });
  it("a press on empty ground lets it go, whatever goes away after", async () => {
    document.body.innerHTML = `<div role="row" data-key="a" tabindex="0"><button></button></div>`;
    $("button").focus();
    window.dispatchEvent(new Event("pointerdown"));
    $("button").blur();
    $("button").remove();
    await settle();
    expect(now()).toBe(document.body);
  });
});
