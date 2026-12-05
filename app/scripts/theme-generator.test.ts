import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generate } from "./theme-generator.ts";

const theme = (file: string) =>
  readFileSync(new URL(`../src/theme/${file}`, import.meta.url), "utf8");
const export0 = JSON.parse(theme("tokens.json"));

// Every family with a token or two, in the Design System's file shape, with a second theme: the
// paths Export 0 doesn't reach yet (Export 1 brings them at sitting 4).
const allFamilies = {
  name: "BioVault",
  version: 1,
  meta: { exported: "test" },
  color: {
    themes: [
      { id: "light", name: "Light" },
      { id: "dark", name: "Dark" },
    ],
    note: "Roles only.",
    tokens: [
      { name: "accent", value: { light: "#b85a1a", dark: "#e0894a" }, usage: "Actions and focus." },
      { name: "focus-ring", value: { light: "{accent}", dark: "{accent}" } },
      { name: "map-paper", value: { light: "#1f3a78", dark: "#9db1e6" }, usage: "The paper dot." },
      { name: "map-paper-muted-fill", value: { light: "#1f3a7859", dark: "#9db1e659" } },
      {
        name: "map-legend-paper",
        value: { light: "{map-paper}", dark: "{map-paper}" },
        sample: "●",
      },
    ],
  },
  shadow: { tokens: [{ name: "shadow-1", value: { light: "0 1px 2px #1d1b1814", dark: "none" } }] },
  spacing: { note: "", tokens: [{ name: "space-4", value: "16px" }] },
  radius: { tokens: [{ name: "radius-m", value: "6px" }] },
  type: { fonts: [], families: {}, groups: [] },
  size: {
    tokens: [
      { name: "size-control", value: "32px" },
      { name: "map-link-supports-width", value: "1.4px", usage: "Line 1.\nLine 2 with */ inside." },
    ],
  },
  "border-width": { tokens: [{ name: "border-width-1", value: "1px" }] },
  opacity: {
    tokens: [
      { name: "opacity-disabled", value: "0.4" },
      { name: "map-dim-alpha", value: 0.25 },
    ],
  },
  "z-index": { tokens: [{ name: "z-toast", value: "50" }] },
  duration: {
    tokens: [
      { name: "duration-panel", value: "200ms" },
      { name: "map-duration-fill", value: "600ms" },
    ],
  },
  easing: {
    tokens: [
      { name: "easing-standard", value: "cubic-bezier(0.2, 0, 0, 1)" },
      { name: "map-easing-camera", value: "cubic-bezier(0.3, 0, 0, 1)" },
    ],
  },
};

// The same file with the keys of every object in reverse order. Lists keep their order.
const reversedKeys = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(reversedKeys)
    : typeof v === "object" && v !== null
      ? Object.fromEntries(
          Object.entries(v)
            .reverse()
            .map(([k, x]) => [k, reversedKeys(x)]),
        )
      : v;

const ok = (input: unknown) => {
  const { code, errors } = generate(input);
  expect(errors).toEqual([]);
  return code;
};

describe("Export 0", () => {
  it("generates without errors, and the committed theme.gen.ts is up to date", () => {
    expect(ok(export0)).toBe(theme("theme.gen.ts"));
  });
});

describe("the Design System page's file shape (D114)", () => {
  it("accepts empty families", () => {
    const empty = {
      color: { themes: [{ id: "light", name: "Light" }], tokens: [] },
      shadow: { tokens: [] },
      spacing: { note: "", tokens: [] },
      radius: { note: "", tokens: [] },
      type: { fonts: [], families: {}, groups: [] },
      size: {},
      "border-width": { tokens: [] },
      opacity: { tokens: [] },
      "z-index": { tokens: [] },
      duration: { tokens: [] },
      easing: { tokens: [] },
    };
    const code = ok(empty);
    expect(code).toContain("export const css = ``;");
    expect(code).toContain('  "light": {},');
    // Export 0's type, spacing and radius are empty too.
    expect(export0.spacing.tokens).toEqual([]);
    ok(export0);
  });

  it("treats notes as optional: none, empty or written gives the same output", () => {
    const withNotes = (note: string | undefined) => {
      const copy: Record<string, unknown> = structuredClone(allFamilies);
      for (const family of Object.values(copy) as Record<string, unknown>[]) {
        if (typeof family !== "object" || !("tokens" in family)) continue;
        if (note === undefined) delete family.note;
        else family.note = note;
      }
      return ok(copy);
    };
    expect(withNotes(undefined)).toBe(withNotes(""));
    expect(withNotes("")).toBe(withNotes("A family note."));
  });

  it("treats a token's usage as optional: with one it becomes TSDoc, without one there is none", () => {
    const code = ok(allFamilies);
    expect(code).toContain('    /** The paper dot. */\n    "map-paper": "#1f3a78",');
    expect(code).toContain('    "map-paper-muted-fill": "#1f3a7859",');
    expect(code).not.toMatch(/\/\*\*\s*\*\/\n\s*"map-paper-muted-fill"/);
  });

  it("doesn't depend on key order: reversing every object's keys gives the same output", () => {
    expect(ok(reversedKeys(export0))).toBe(ok(export0));
    expect(ok(reversedKeys(allFamilies))).toBe(ok(allFamilies));
  });

  it("keeps the tokens' own order within a family (spec §7)", () => {
    const flipped = structuredClone(allFamilies);
    flipped.color.tokens.reverse();
    const paperFirst = (code: string) =>
      code.indexOf('"map-paper":') < code.indexOf('"map-paper-muted-fill":');
    expect(paperFirst(ok(allFamilies))).toBe(true);
    expect(paperFirst(ok(flipped))).toBe(false);
  });
});

describe("routing and values (D110)", () => {
  it("writes every family as the spec says", () => {
    expect(ok(allFamilies)).toMatchInlineSnapshot(`
      "// Generated by \`npm run theme\` from tokens.json, exported from the BioVault Design System.
      // Never edit it by hand: change the Design System, export again and rerun (D91, D110).

      export const themeIds = ["light", "dark"] as const;

      export const css = \`:root {
        --space-4: 16px;
        --radius-m: 6px;
        --size-control: 32px;
        --border-width-1: 1px;
        --opacity-disabled: 0.4;
        --z-toast: 50;
        --duration-panel: 200ms;
        --easing-standard: cubic-bezier(0.2, 0, 0, 1);
      }
      :root, [data-theme="light"] {
        --accent: #b85a1a;
        --focus-ring: var(--accent);
        --map-paper: #1f3a78;
        --map-paper-muted-fill: #1f3a7859;
        --map-legend-paper: var(--map-paper);
        --shadow-1: 0 1px 2px #1d1b1814;
      }
      [data-theme="dark"] {
        --accent: #e0894a;
        --focus-ring: var(--accent);
        --map-paper: #9db1e6;
        --map-paper-muted-fill: #9db1e659;
        --map-legend-paper: var(--map-paper);
        --shadow-1: none;
      }
      \`;

      export const map = {
        "light": {
          /** The paper dot. */
          "map-paper": "#1f3a78",
          "map-paper-muted-fill": "#1f3a7859",
          "map-legend-paper": "#1f3a78",
          /**
           * Line 1.
           * Line 2 with *\\/ inside.
           */
          "map-link-supports-width": 1.4,
          "map-dim-alpha": 0.25,
          "map-duration-fill": 600,
          "map-easing-camera": [0.3, 0, 0, 1],
        },
        "dark": {
          /** The paper dot. */
          "map-paper": "#9db1e6",
          "map-paper-muted-fill": "#9db1e659",
          "map-legend-paper": "#9db1e6",
          /**
           * Line 1.
           * Line 2 with *\\/ inside.
           */
          "map-link-supports-width": 1.4,
          "map-dim-alpha": 0.25,
          "map-duration-fill": 600,
          "map-easing-camera": [0.3, 0, 0, 1],
        },
      } as const;

      export const fonts = [] as const;
      "
    `);
  });
});

describe("strictness (spec §8)", () => {
  it("lists every problem in one run, and writes nothing", () => {
    const bad = {
      name: "BioVault",
      colour: {},
      color: {
        themes: [
          { id: "light", name: "Light" },
          { id: "dark", name: "Dark" },
        ],
        tokens: [
          { name: "accent", value: { light: "#B85A1A", dark: "#e0894a" } },
          { name: "accent", value: { light: "#b85a1a", dark: "#e0894a" } },
          { name: "ink", value: "#1d1b18" },
          { name: "Text_Primary", value: { light: "#1d1b18", dark: "#f0ede6" } },
          { name: "focus-ring", value: { light: "{acent}", dark: "{focus-ring}" } },
          { name: "loop-a", value: { light: "{loop-b}", dark: "#000000" } },
          { name: "loop-b", value: { light: "{loop-a}", dark: "#000000" } },
          { name: "to-space", value: { light: "{space-4}", dark: "#000000" } },
          { name: "sepia", value: { light: "#704214", sepia: "#704214", dark: "#000000" } },
          { name: "danger", value: { light: "#b8323f", dark: "#e06070" }, hint: "red" },
        ],
      },
      spacing: {
        tokens: [
          { name: "space-4", value: "16px" },
          { name: "space-2", value: "8" },
        ],
      },
      duration: { tokens: [{ name: "duration-panel", value: "0.2s" }] },
      easing: { tokens: [{ name: "easing-out", value: "ease-out" }] },
      opacity: { tokens: [{ name: "opacity-dim", value: 1.5 }] },
      type: { fonts: [{ family: "Manrope" }], families: {}, groups: [] },
    };
    const { code, errors } = generate(bad);
    expect(code).toBe("");
    expect(errors).toMatchInlineSnapshot(`
      [
        "unknown family "colour"",
        "type: fonts and type styles aren't read yet; write the type part against this export (spec §6)",
        "color.tokens[0] "accent" (light): "#B85A1A" isn't #rrggbb, #rrggbbaa (lower case) or {name}",
        "color.tokens[1] "accent": duplicate name",
        "color.tokens[2] "ink": no value for theme "dark"",
        "color.tokens[3] "Text_Primary": names use only a–z, 0–9 and -",
        "color.tokens[8] "sepia": unexpected key "sepia"",
        "color.tokens[9] "danger": unexpected key "hint"",
        "spacing.tokens[1] "space-2": "8" isn't <n>px",
        "opacity.tokens[0] "opacity-dim": "1.5" isn't a number from 0 to 1",
        "duration.tokens[0] "duration-panel": "0.2s" isn't <n>ms",
        "easing.tokens[0] "easing-out": "ease-out" isn't cubic-bezier(x1, y1, x2, y2) with x1 and x2 from 0 to 1",
        "color "focus-ring" (light): {acent} doesn't exist",
        "color "focus-ring" (dark): refers to itself",
        "color "loop-a" (light): reference loop loop-a → loop-b → loop-a",
        "color "loop-b" (light): reference loop loop-b → loop-a → loop-b",
        "color "to-space" (light): {space-4} isn't a colour",
      ]
    `);
  });
});
