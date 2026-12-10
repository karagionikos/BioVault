import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");

// A container query can't read variables, so layout.css writes D155's breakpoint as a number.
it("overlays the paper view where a page's list would fall under its minimum", () => {
  const theme = read("theme/theme.gen.ts");
  const px = (name: string) => Number(new RegExp(`--${name}: (\\d+)px;`).exec(theme)?.[1]);
  const breakpoint = 2 * px("space-6") + px("size-list-pane-min") + px("size-panel-min");
  expect(read("layout.css")).toContain(`@container (width < ${breakpoint}px)`);
});
