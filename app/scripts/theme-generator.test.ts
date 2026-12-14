import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generate } from "./theme-generator.ts";

const theme = (file: string) =>
  readFileSync(new URL(`../src/theme/${file}`, import.meta.url), "utf8");
// The committed export (Export 3.2 since the Post-Sitting 9 audit, D158, D161, D162).
const committed = JSON.parse(theme("tokens.json"));
// The Design System's tokens.json at the end of sitting 3, downloaded unchanged: the first with type,
// and like every page save it holds empty built-in families (spacing, radius).
const sitting3 = JSON.parse(
  readFileSync(new URL("fixtures/tokens-sitting-3.json", import.meta.url), "utf8"),
);

// Every family with a token or two, in the Design System's file shape, with a second theme: the
// paths the exports don't reach yet (a second theme, references to map- colours, multi-line notes).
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
  type: {
    note: "Two families.",
    fonts: [
      { family: "Source Sans 3", file: "SourceSans3-VF.woff2", weight: "200 900", style: "normal" },
      {
        family: "Source Serif 4",
        file: "SourceSerif4-Italic-VF.woff2",
        weight: "200 900",
        style: "italic",
      },
    ],
    // Out of order on purpose: object keys come out sorted.
    families: { serif: "'Source Serif 4', serif", sans: "'Source Sans 3', sans-serif" },
    groups: [
      {
        name: "Interface",
        family: "sans",
        styles: [
          { name: "body", fontSize: "14px", lineHeight: "20px", fontWeight: 400, usage: "Text." },
          {
            name: "quote",
            family: "serif",
            fontSize: "16px",
            lineHeight: "26px",
            fontWeight: 400,
            letterSpacing: "0.2px",
            sample: "Aa",
          },
        ],
      },
      {
        name: "Map labels",
        family: "sans",
        styles: [
          {
            name: "map-label-title",
            fontSize: "12px",
            lineHeight: "16px",
            fontWeight: 400,
            usage: "The short title.",
          },
          {
            name: "map-label-category",
            fontSize: "11px",
            lineHeight: "14px",
            fontWeight: 600,
            letterSpacing: "0.66px",
          },
        ],
      },
    ],
  },
  size: {
    tokens: [
      { name: "size-control", value: "32px" },
      { name: "map-link-supports-width", value: "1.4px", usage: "Line 1.\nLine 2 with */ inside." },
    ],
  },
  "map-size": { tokens: [{ name: "map-paper-radius", value: "6px" }] },
  "border-width": { tokens: [{ name: "border-width-1", value: "1px" }] },
  opacity: {
    tokens: [
      { name: "opacity-disabled", value: "0.4" },
      { name: "map-dim-alpha", value: 0.25 },
    ],
  },
  number: { tokens: [{ name: "map-swell-scale", value: "1.2" }] },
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

describe("the committed export", () => {
  it("generates without errors, and the committed theme.gen.ts is up to date", () => {
    expect(ok(committed)).toBe(theme("theme.gen.ts"));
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
    // A real page save: sitting 3's spacing and radius are empty.
    expect(sitting3.spacing.tokens).toEqual([]);
    ok(sitting3);
  });

  it("treats notes as optional: none, empty or written gives the same output", () => {
    const withNotes = (note: string | undefined) => {
      const copy: Record<string, unknown> = structuredClone(allFamilies);
      for (const family of Object.values(copy) as Record<string, unknown>[]) {
        if (typeof family !== "object" || !("tokens" in family || "groups" in family)) continue;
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
    expect(ok(reversedKeys(committed))).toBe(ok(committed));
    expect(ok(reversedKeys(allFamilies))).toBe(ok(allFamilies));
    expect(ok(reversedKeys(sitting3))).toBe(ok(sitting3));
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

      import font0 from "../assets/fonts/SourceSans3-VF.woff2?url";
      import font1 from "../assets/fonts/SourceSerif4-Italic-VF.woff2?url";

      export const themeIds = ["light", "dark"] as const;

      export const css = \`:root {
        --space-4: 16px;
        --radius-m: 6px;
        --font-sans: 'Source Sans 3', sans-serif;
        --font-serif: 'Source Serif 4', serif;
        --type-body-family: var(--font-sans);
        --type-body-size: 14px;
        --type-body-line-height: 20px;
        --type-body-weight: 400;
        --type-quote-family: var(--font-serif);
        --type-quote-size: 16px;
        --type-quote-line-height: 26px;
        --type-quote-weight: 400;
        --type-quote-tracking: 0.2px;
        --size-control: 32px;
        --map-link-supports-width: 1.4px;
        --map-paper-radius: 6px;
        --border-width-1: 1px;
        --opacity-disabled: 0.4;
        --map-dim-alpha: 0.25;
        --map-swell-scale: 1.2;
        --z-toast: 50;
        --duration-panel: 200ms;
        --map-duration-fill: 600ms;
        --easing-standard: cubic-bezier(0.2, 0, 0, 1);
        --map-easing-camera: cubic-bezier(0.3, 0, 0, 1);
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
          /** The short title. */
          "map-label-title": { family: "'Source Sans 3', sans-serif", size: 12, weight: 400, lineHeight: 16 },
          "map-label-category": { family: "'Source Sans 3', sans-serif", size: 11, weight: 600, lineHeight: 14, letterSpacing: 0.66 },
          /**
           * Line 1.
           * Line 2 with *\\/ inside.
           */
          "map-link-supports-width": 1.4,
          "map-paper-radius": 6,
          "map-dim-alpha": 0.25,
          "map-swell-scale": 1.2,
          "map-duration-fill": 600,
          "map-easing-camera": [0.3, 0, 0, 1],
        },
        "dark": {
          /** The paper dot. */
          "map-paper": "#9db1e6",
          "map-paper-muted-fill": "#9db1e659",
          "map-legend-paper": "#9db1e6",
          /** The short title. */
          "map-label-title": { family: "'Source Sans 3', sans-serif", size: 12, weight: 400, lineHeight: 16 },
          "map-label-category": { family: "'Source Sans 3', sans-serif", size: 11, weight: 600, lineHeight: 14, letterSpacing: 0.66 },
          /**
           * Line 1.
           * Line 2 with *\\/ inside.
           */
          "map-link-supports-width": 1.4,
          "map-paper-radius": 6,
          "map-dim-alpha": 0.25,
          "map-swell-scale": 1.2,
          "map-duration-fill": 600,
          "map-easing-camera": [0.3, 0, 0, 1],
        },
      } as const;

      export const fonts = [
        { family: "Source Sans 3", url: font0, weight: "200 900", style: "normal" },
        { family: "Source Serif 4", url: font1, weight: "200 900", style: "italic" },
      ] as const;
      "
    `);
  });
});

describe("type and fonts (spec §6, D118)", () => {
  it("generates the sitting 3 file: stacks, styles, map labels and font files", () => {
    const code = ok(sitting3);
    // Colours are covered above; these are the lines type adds, plus the first opacity tokens.
    const typeLines = code
      .split("\n")
      .filter((line) =>
        /^import |--(font|type)-|"map-(label-(title|category)|dimmed-alpha|lead-resolved-alpha)"|^export const fonts|^ {2}\{ family|^\] as const/.test(
          line,
        ),
      );
    expect(typeLines.join("\n")).toMatchInlineSnapshot(`
      "import font0 from "../assets/fonts/SourceSans3-VF.woff2?url";
      import font1 from "../assets/fonts/SourceSans3-Italic-VF.woff2?url";
      import font2 from "../assets/fonts/SourceSerif4-VF.woff2?url";
      import font3 from "../assets/fonts/SourceSerif4-Italic-VF.woff2?url";
      import font4 from "../assets/fonts/SourceCodePro-VF.woff2?url";
      import font5 from "../assets/fonts/SourceCodePro-Italic-VF.woff2?url";
        --font-mono: 'Source Code Pro', 'Source Sans 3', monospace;
        --font-sans: 'Source Sans 3', sans-serif;
        --font-serif: 'Source Serif 4', 'Source Sans 3', serif;
        --type-panel-title-family: var(--font-sans);
        --type-panel-title-size: 20px;
        --type-panel-title-line-height: 26px;
        --type-panel-title-weight: 600;
        --type-section-header-family: var(--font-sans);
        --type-section-header-size: 12px;
        --type-section-header-line-height: 16px;
        --type-section-header-weight: 600;
        --type-section-header-tracking: 0.72px;
        --type-body-family: var(--font-sans);
        --type-body-size: 14px;
        --type-body-line-height: 20px;
        --type-body-weight: 400;
        --type-metadata-family: var(--font-sans);
        --type-metadata-size: 13px;
        --type-metadata-line-height: 18px;
        --type-metadata-weight: 400;
        --type-caption-family: var(--font-sans);
        --type-caption-size: 12px;
        --type-caption-line-height: 16px;
        --type-caption-weight: 400;
        --type-button-family: var(--font-sans);
        --type-button-size: 14px;
        --type-button-line-height: 20px;
        --type-button-weight: 600;
        --type-input-family: var(--font-sans);
        --type-input-size: 14px;
        --type-input-line-height: 20px;
        --type-input-weight: 400;
        --type-keycap-family: var(--font-sans);
        --type-keycap-size: 12px;
        --type-keycap-line-height: 16px;
        --type-keycap-weight: 600;
        --type-badge-family: var(--font-sans);
        --type-badge-size: 11px;
        --type-badge-line-height: 14px;
        --type-badge-weight: 600;
        --type-badge-tracking: 0.44px;
        --type-paper-title-row-family: var(--font-serif);
        --type-paper-title-row-size: 16px;
        --type-paper-title-row-line-height: 22px;
        --type-paper-title-row-weight: 500;
        --type-paper-title-panel-family: var(--font-serif);
        --type-paper-title-panel-size: 24px;
        --type-paper-title-panel-line-height: 30px;
        --type-paper-title-panel-weight: 600;
        --type-abstract-family: var(--font-serif);
        --type-abstract-size: 16px;
        --type-abstract-line-height: 26px;
        --type-abstract-weight: 400;
        --type-identifier-family: var(--font-mono);
        --type-identifier-size: 13px;
        --type-identifier-line-height: 18px;
        --type-identifier-weight: 400;
          "map-label-title": { family: "'Source Sans 3', sans-serif", size: 12, weight: 400, lineHeight: 16 },
          "map-label-category": { family: "'Source Sans 3', sans-serif", size: 11, weight: 600, lineHeight: 14, letterSpacing: 0.66 },
          "map-dimmed-alpha": 0.25,
          "map-lead-resolved-alpha": 0.4,
      export const fonts = [
        { family: "Source Sans 3", url: font0, weight: "200 900", style: "normal" },
        { family: "Source Sans 3", url: font1, weight: "200 900", style: "italic" },
        { family: "Source Serif 4", url: font2, weight: "200 900", style: "normal" },
        { family: "Source Serif 4", url: font3, weight: "200 900", style: "italic" },
        { family: "Source Code Pro", url: font4, weight: "200 900", style: "normal" },
        { family: "Source Code Pro", url: font5, weight: "200 900", style: "italic" },
      ] as const;"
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
          { name: "map-label-title", value: { light: "#55504a", dark: "#c0b9ad" } },
          { name: "font-sans", value: { light: "#000000", dark: "#000000" } },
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
      type: {
        themes: [],
        fonts: [
          {
            family: "Source Sans 3",
            file: "SourceSans3-VF.woff2",
            weight: "200 900",
            style: "normal",
          },
          {
            family: "Source Sans 3",
            file: "SourceSans3-VF.woff2",
            weight: "200 900",
            style: "normal",
          },
          { family: "Manrope", file: "fonts/Manrope.ttf", weight: "900 200", style: "oblique" },
        ],
        families: {
          Sans: "Manrope, sans-serif",
          sans: "'Source Sans 3', sans-serif",
          serif: "Lora; serif",
        },
        groups: [
          {
            name: "Interface",
            family: "sans",
            styles: [
              { name: "body", fontSize: "14", lineHeight: "20px", fontWeight: "400" },
              {
                name: "body",
                fontSize: "14px",
                lineHeight: "20px",
                fontWeight: 400,
                letterSpacing: "-0.2px",
                textCase: "upper",
              },
              {
                name: "map-label-title",
                family: "mono",
                fontSize: "12px",
                lineHeight: "16px",
                fontWeight: 400,
              },
            ],
          },
          {
            name: "Reading",
            styles: [{ name: "abstract", fontSize: "16px", lineHeight: "26px", fontWeight: 400 }],
          },
        ],
      },
    };
    const { code, errors } = generate(bad);
    expect(code).toBe("");
    expect(errors).toMatchInlineSnapshot(`
      [
        "unknown family "colour"",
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
        "type: unexpected key "themes"",
        "type.fonts[1]: duplicate file "SourceSans3-VF.woff2"",
        "type.fonts[2]: file "fonts/Manrope.ttf" isn't a bare .woff2 file name",
        "type.fonts[2]: weight "900 200" isn't a weight from 1 to 1000 or a range ("200 900")",
        "type.fonts[2]: style "oblique" isn't normal or italic",
        "type.families "Sans": keys use only a–z, 0–9 and -",
        "type.families "serif": "Lora; serif" isn't a font stack",
        "type.groups[0].styles[0] "body".fontSize: "14" isn't <n>px",
        "type.groups[0].styles[0] "body".fontWeight: "400" isn't a number from 1 to 1000",
        "type.groups[0].styles[1] "body": unexpected key "textCase"",
        "type.groups[0].styles[1] "body": duplicate type style",
        "type.groups[0].styles[1] "body".letterSpacing: "-0.2px" isn't <n>px",
        "type.groups[0].styles[2] "map-label-title": a map- token has this name too, and both would land in the map object",
        "type.groups[0].styles[2] "map-label-title": family "mono" isn't a key of type.families",
        "type.groups[1].styles[0] "abstract": no family, on the style or its group",
        "type "font-sans": --font-sans is also a token's name",
        "color "focus-ring" (light): {acent} doesn't exist",
        "color "focus-ring" (dark): refers to itself",
        "color "loop-a" (light): reference loop loop-a → loop-b → loop-a",
        "color "loop-b" (light): reference loop loop-b → loop-a → loop-b",
        "color "to-space" (light): {space-4} isn't a colour",
      ]
    `);
  });
});
