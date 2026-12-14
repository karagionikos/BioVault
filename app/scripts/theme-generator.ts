// The theme generator's logic (D91, D101, D110–D114, D118), run by `npm run theme` (scripts/theme.ts):
// tokens.json, exported unchanged from the BioVault Design System → the text of theme.gen.ts.
// The contract is F2's token spec. It is strict: every problem is an error, and one run lists them all.

type Raw = Record<string, unknown>;
type Token = {
  family: string;
  name: string;
  usage: string;
  values: string[];
  // The type family's entries come out ready: their CSS lines and, for map-label- styles, a map literal.
  css?: string[];
  map?: string;
};
type Font = { family: string; file: string; weight: string; style: string };
type Family = {
  themed?: boolean;
  form: string;
  valid: (value: string) => boolean;
  toMap: (value: string) => string | number | number[];
};

const NAME = /^[a-z0-9-]+$/;
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/;
const REF = /^\{([^{}]*)\}$/;
const NUM = String.raw`(-?\d*\.?\d+)`;
const BEZIER = new RegExp(
  String.raw`^cubic-bezier\(\s*${NUM}\s*,\s*${NUM}\s*,\s*${NUM}\s*,\s*${NUM}\s*\)$`,
);
const unit = (u: string): Family => ({
  form: `<n>${u}`,
  valid: (v) => new RegExp(String.raw`^\d+(\.\d+)?${u}$`).test(v),
  toMap: parseFloat,
});
const px = unit("px");
// No ; { } ` or \, so the text can neither end its CSS rule nor break the generated template string.
const CSS_TEXT = /^[^;{}`\\]+$/;
const FONT_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.woff2$/;

// Spec §3, in output order. `type` sits between radius and size; it is read by readType below.
const FAMILIES: Record<string, Family> = {
  color: {
    themed: true,
    form: "#rrggbb, #rrggbbaa (lower case) or {name}",
    valid: (v) => HEX.test(v) || REF.test(v),
    toMap: (v) => v,
  },
  shadow: { themed: true, form: "a box-shadow", valid: (v) => CSS_TEXT.test(v), toMap: (v) => v },
  spacing: px,
  radius: px,
  size: px,
  "map-size": px,
  "border-width": px,
  opacity: {
    form: "a number from 0 to 1",
    valid: (v) => /^\d*\.?\d+$/.test(v) && Number(v) <= 1,
    toMap: Number,
  },
  number: {
    form: "a number above 0",
    valid: (v) => /^\d*\.?\d+$/.test(v) && Number(v) > 0,
    toMap: Number,
  },
  "z-index": { form: "an integer", valid: (v) => /^-?\d+$/.test(v), toMap: Number },
  duration: unit("ms"),
  easing: {
    form: "cubic-bezier(x1, y1, x2, y2) with x1 and x2 from 0 to 1",
    valid: (v) => {
      const m = BEZIER.exec(v);
      return !!m && [m[1], m[3]].every((x) => Number(x) >= 0 && Number(x) <= 1);
    },
    toMap: (v) => BEZIER.exec(v)!.slice(1).map(Number),
  },
};
// The Design System's own keys (spec §8): ignored, apart from a token's usage.
const TOP_KEYS = ["name", "version", "meta"];
const FAMILY_KEYS = ["tokens", "note", "themes"];
const TOKEN_KEYS = ["name", "value", "usage", "sample"];
// The type family's own shape (spec §6, D118).
const TYPE_KEYS = ["fonts", "families", "groups", "note"];
const FONT_KEYS = ["family", "file", "weight", "style"];
const GROUP_KEYS = ["name", "family", "styles"];
const STYLE_KEYS = [
  "name",
  "fontSize",
  "lineHeight",
  "fontWeight",
  "letterSpacing",
  "family",
  "usage",
  "sample",
];

const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);

export function generate(input: unknown): { code: string; errors: string[] } {
  const errors: string[] = [];
  if (!isObject(input))
    return { code: "", errors: ["expected an object at the top of tokens.json"] };
  for (const key of Object.keys(input).sort()) {
    if (!Object.hasOwn(FAMILIES, key) && key !== "type" && !TOP_KEYS.includes(key)) {
      errors.push(`unknown family "${key}"`);
    }
  }
  const themes = readThemes(input.color, errors);

  const names = new Set<string>();
  const tokens: Token[] = [];
  for (const [family, spec] of Object.entries(FAMILIES)) {
    const raw = input[family];
    if (raw === undefined) continue;
    if (!isObject(raw)) {
      errors.push(`${family}: expected an object`);
      continue;
    }
    unexpected(raw, FAMILY_KEYS, family, errors);
    if (raw.note !== undefined && typeof raw.note !== "string")
      errors.push(`${family}.note: expected text`);
    const list = raw.tokens ?? [];
    if (!Array.isArray(list)) {
      errors.push(`${family}.tokens: expected a list`);
      continue;
    }
    list.forEach((item, i) => {
      const token = readToken(family, spec, item, `${family}.tokens[${i}]`, themes, names, errors);
      if (token) tokens.push(token);
    });
  }

  const fonts = readType(input.type, names, tokens, errors);
  const resolved = resolveColors(tokens, themes, names, errors);
  return errors.length > 0
    ? { code: "", errors }
    : { code: render(themes, tokens, resolved, fonts), errors };
}

function unexpected(obj: Raw, known: string[], at: string, errors: string[]) {
  for (const key of Object.keys(obj).sort()) {
    if (!known.includes(key)) errors.push(`${at}: unexpected key "${key}"`);
  }
}

// Theme ids and their order come from the colour family; shadows use the same list.
function readThemes(color: unknown, errors: string[]): string[] {
  if (!isObject(color) || color.themes === undefined) return [];
  if (!Array.isArray(color.themes)) {
    errors.push("color.themes: expected a list");
    return [];
  }
  const ids: string[] = [];
  color.themes.forEach((theme, i) => {
    const at = `color.themes[${i}]`;
    if (!isObject(theme) || typeof theme.id !== "string") return void errors.push(`${at}: no id`);
    unexpected(theme, ["id", "name"], at, errors);
    if (!NAME.test(theme.id)) errors.push(`${at} "${theme.id}": ids use only a–z, 0–9 and -`);
    else if (ids.includes(theme.id)) errors.push(`${at} "${theme.id}": duplicate theme id`);
    else ids.push(theme.id);
  });
  return ids;
}

// The type family (spec §6, D118): font files, font stacks and type styles. Stacks give --font-<key>
// and each style --type-<style>-…; map-label- styles go to the map object instead. Its entries join
// `tokens` (render puts them in family order); the font files come back for the `fonts` export.
function readType(type: unknown, names: Set<string>, tokens: Token[], errors: string[]): Font[] {
  const fonts: Font[] = [];
  if (type === undefined) return fonts;
  if (!isObject(type)) {
    errors.push("type: expected an object");
    return fonts;
  }
  unexpected(type, TYPE_KEYS, "type", errors);
  if (type.note !== undefined && typeof type.note !== "string")
    errors.push("type.note: expected text");
  const list = (v: unknown, at: string): unknown[] => {
    if (v === undefined || Array.isArray(v)) return v ?? [];
    errors.push(`${at}: expected a list`);
    return [];
  };
  const text = (v: unknown) => JSON.stringify(v);

  list(type.fonts, "type.fonts").forEach((font, i) => {
    const at = `type.fonts[${i}]`;
    if (!isObject(font)) return void errors.push(`${at}: expected an object`);
    const before = errors.length;
    unexpected(font, FONT_KEYS, at, errors);
    const { family, file, weight, style } = font;
    if (typeof family !== "string" || family.trim() === "") errors.push(`${at}: no family`);
    if (typeof file !== "string" || !FONT_FILE.test(file))
      errors.push(`${at}: file ${text(file)} isn't a bare .woff2 file name`);
    else if (fonts.some((f) => f.file === file)) errors.push(`${at}: duplicate file "${file}"`);
    const range = typeof weight === "string" && /^\d+( \d+)?$/.test(weight) && weight.split(" ");
    if (!range || range.some((w) => +w < 1 || +w > 1000) || +range[0] > +(range[1] ?? 1000))
      errors.push(
        `${at}: weight ${text(weight)} isn't a weight from 1 to 1000 or a range ("200 900")`,
      );
    if (style !== "normal" && style !== "italic")
      errors.push(`${at}: style ${text(style)} isn't normal or italic`);
    if (errors.length === before) fonts.push(font as Font);
  });

  // Object keys: sorted, so the output never depends on key order.
  const stacks = new Map<string, string>();
  if (type.families !== undefined && !isObject(type.families))
    errors.push("type.families: expected an object");
  const families = isObject(type.families) ? type.families : {};
  for (const key of Object.keys(families).sort()) {
    const stack = families[key];
    const at = `type.families "${key}"`;
    if (!NAME.test(key)) errors.push(`${at}: keys use only a–z, 0–9 and -`);
    if (typeof stack !== "string" || !CSS_TEXT.test(stack))
      errors.push(`${at}: ${text(stack)} isn't a font stack`);
    stacks.set(key, String(stack));
    tokens.push({
      family: "type",
      name: `font-${key}`,
      usage: "",
      values: [],
      css: [`--font-${key}: ${stack};`],
    });
  }
  const isFamily = (v: unknown) => typeof v === "string" && stacks.has(v);

  const styles = new Set<string>();
  list(type.groups, "type.groups").forEach((group, g) => {
    const gat = `type.groups[${g}]`;
    if (!isObject(group)) return void errors.push(`${gat}: expected an object`);
    unexpected(group, GROUP_KEYS, gat, errors);
    if (group.name !== undefined && typeof group.name !== "string")
      errors.push(`${gat}.name: expected text`);
    if (group.family !== undefined && !isFamily(group.family))
      errors.push(`${gat}: family ${text(group.family)} isn't a key of type.families`);
    list(group.styles, `${gat}.styles`).forEach((style, s) => {
      const at = `${gat}.styles[${s}]`;
      if (!isObject(style) || typeof style.name !== "string")
        return void errors.push(`${at}: no name`);
      const { name, fontSize, lineHeight, fontWeight, letterSpacing, usage } = style;
      const where = `${at} "${name}"`;
      unexpected(style, STYLE_KEYS, where, errors);
      if (!NAME.test(name)) errors.push(`${where}: names use only a–z, 0–9 and -`);
      if (styles.has(name)) errors.push(`${where}: duplicate type style`);
      styles.add(name);
      if (name.startsWith("map-") && names.has(name))
        errors.push(
          `${where}: a map- token has this name too, and both would land in the map object`,
        );
      const lengths = {
        fontSize,
        lineHeight,
        ...(letterSpacing !== undefined && { letterSpacing }),
      };
      for (const [key, v] of Object.entries(lengths)) {
        if (typeof v !== "string" || !px.valid(v))
          errors.push(`${where}.${key}: ${text(v)} isn't <n>px`);
      }
      if (typeof fontWeight !== "number" || fontWeight < 1 || fontWeight > 1000)
        errors.push(`${where}.fontWeight: ${text(fontWeight)} isn't a number from 1 to 1000`);
      if (style.family !== undefined && !isFamily(style.family))
        errors.push(`${where}: family ${text(style.family)} isn't a key of type.families`);
      else if (style.family === undefined && group.family === undefined)
        errors.push(`${where}: no family, on the style or its group`);
      if (usage !== undefined && typeof usage !== "string")
        errors.push(`${where}.usage: expected text`);

      const key = String(style.family ?? group.family);
      const token: Token = {
        family: "type",
        name,
        usage: typeof usage === "string" ? usage : "",
        values: [],
      };
      if (name.startsWith("map-label-")) {
        const label = {
          family: stacks.get(key),
          size: parseFloat(String(fontSize)),
          weight: fontWeight,
          lineHeight: parseFloat(String(lineHeight)),
          ...(letterSpacing !== undefined && { letterSpacing: parseFloat(String(letterSpacing)) }),
        };
        token.map = `{ ${Object.entries(label)
          .map(([k, v]) => `${k}: ${text(v)}`)
          .join(", ")} }`;
      } else {
        token.css = [
          `--type-${name}-family: var(--font-${key});`,
          `--type-${name}-size: ${fontSize};`,
          `--type-${name}-line-height: ${lineHeight};`,
          `--type-${name}-weight: ${fontWeight};`,
          ...(letterSpacing !== undefined ? [`--type-${name}-tracking: ${letterSpacing};`] : []),
        ];
      }
      tokens.push(token);
    });
  });

  // A type variable that equals a token's name would set the same CSS variable twice.
  for (const t of tokens.filter((t) => t.family === "type")) {
    for (const line of t.css ?? []) {
      const variable = line.slice(2, line.indexOf(":"));
      if (names.has(variable))
        errors.push(`type "${t.name}": --${variable} is also a token's name`);
    }
  }
  return fonts;
}

function readToken(
  family: string,
  spec: Family,
  item: unknown,
  at: string,
  themes: string[],
  names: Set<string>,
  errors: string[],
): Token | undefined {
  if (!isObject(item) || typeof item.name !== "string") return void errors.push(`${at}: no name`);
  const { name, value, usage } = item;
  const where = `${at} "${name}"`;
  const before = errors.length;
  unexpected(item, TOKEN_KEYS, where, errors);
  if (!NAME.test(name)) errors.push(`${where}: names use only a–z, 0–9 and -`);
  if (names.has(name)) errors.push(`${where}: duplicate name`);
  names.add(name);
  if (usage !== undefined && typeof usage !== "string")
    errors.push(`${where}.usage: expected text`);

  const text = (v: unknown) => (typeof v === "number" ? String(v) : v);
  let values: unknown[];
  if (!spec.themed) values = [text(value)];
  else if (themes.length === 0) return void errors.push(`${where}: color.themes lists no theme`);
  else if (isObject(value)) {
    unexpected(value, themes, where, errors);
    values = themes.map((id) => value[id]);
  } else values = themes.map((_, i) => (i === 0 ? value : undefined)); // a plain value: the first theme's only

  values.forEach((v, i) => {
    const label = spec.themed ? ` (${themes[i]})` : "";
    if (v === undefined) errors.push(`${where}: no value for theme "${themes[i]}"`);
    else if (typeof v !== "string" || !spec.valid(v)) {
      errors.push(`${where}${label}: ${JSON.stringify(v)} isn't ${spec.form}`);
    }
  });
  if (errors.length > before) return undefined;
  return {
    family,
    name,
    usage: typeof usage === "string" ? usage : "",
    values: values as string[],
  };
}

// References (colours only) stay var(--x) in the CSS; the map gets their final value, per theme.
function resolveColors(tokens: Token[], themes: string[], names: Set<string>, errors: string[]) {
  const byName = new Map(tokens.map((t) => [t.name, t]));
  const resolved = new Map<string, string[]>();
  for (const start of tokens.filter((t) => t.family === "color")) {
    const final = themes.map((theme, i) => {
      const path = [start.name];
      let value = start.values[i];
      for (let m = REF.exec(value); m; m = REF.exec(value)) {
        const target = m[1];
        const at = `color "${start.name}" (${theme})`;
        if (path.includes(target)) {
          const loop =
            path.length === 1
              ? "refers to itself"
              : `reference loop ${[...path, target].join(" → ")}`;
          return void errors.push(`${at}: ${loop}`);
        }
        const next = byName.get(target);
        // A name that failed its own checks is already reported.
        if (!next)
          return void (names.has(target) || errors.push(`${at}: {${target}} doesn't exist`));
        if (next.family !== "color") return void errors.push(`${at}: {${target}} isn't a colour`);
        path.push(target);
        value = next.values[i];
      }
      return value;
    });
    resolved.set(start.name, final as string[]);
  }
  return resolved;
}

function render(
  themes: string[],
  tokens: Token[],
  resolved: Map<string, string[]>,
  fonts: Font[],
): string {
  const root: string[] = [];
  const themed: string[][] = themes.map(() => []);
  const maps: string[][] = themes.map(() => []);
  const order = Object.keys(FAMILIES);
  order.splice(order.indexOf("size"), 0, "type");
  // A stable sort: families in spec order, each family's entries in their file order.
  for (const t of tokens.toSorted((a, b) => order.indexOf(a.family) - order.indexOf(b.family))) {
    if (t.family === "type") {
      root.push(...(t.css ?? []).map((line) => `  ${line}`));
      if (t.map)
        maps.forEach((m) => m.push(`${doc(t.usage)}    ${JSON.stringify(t.name)}: ${t.map},`));
      continue;
    }
    const spec = FAMILIES[t.family];
    const toMap = t.name.startsWith("map-");
    // Every token is a CSS variable; a map- token is also in the map object, so screen marks that
    // mirror the map share its values (D110; every family since sitting 10).
    if (!spec.themed) root.push(`  --${t.name}: ${t.values[0]};`);
    else
      t.values.forEach((v, i) => themed[i].push(`  --${t.name}: ${v.replace(REF, "var(--$1)")};`));
    if (toMap) {
      themes.forEach((_, i) => {
        const raw = t.family === "color" ? resolved.get(t.name)![i] : t.values[spec.themed ? i : 0];
        maps[i].push(`${doc(t.usage)}    ${JSON.stringify(t.name)}: ${literal(spec.toMap(raw))},`);
      });
    }
  }

  const blocks = root.length > 0 ? [`:root {\n${root.join("\n")}\n}`] : [];
  themes.forEach((id, i) => {
    const selector = `${i === 0 ? ":root, " : ""}[data-theme="${id}"]`;
    if (themed[i].length > 0) blocks.push(`${selector} {\n${themed[i].join("\n")}\n}`);
  });
  const mapBody = themes.map((id, i) => {
    const key = JSON.stringify(id);
    return maps[i].length > 0 ? `  ${key}: {\n${maps[i].join("\n")}\n  },` : `  ${key}: {},`;
  });
  // Font files are imported with Vite's ?url; step 1.3 registers them with the FontFace API (D110).
  const imports = fonts.map(
    (f, i) => `import font${i} from ${JSON.stringify(`../assets/fonts/${f.file}?url`)};`,
  );
  const fontList = fonts.map(
    (f, i) =>
      `  { family: ${JSON.stringify(f.family)}, url: font${i}, weight: ${JSON.stringify(f.weight)}, style: ${JSON.stringify(f.style)} },`,
  );
  return [
    "// Generated by `npm run theme` from tokens.json, exported from the BioVault Design System.",
    "// Never edit it by hand: change the Design System, export again and rerun (D91, D110).",
    "",
    ...(imports.length > 0 ? [...imports, ""] : []),
    `export const themeIds = [${themes.map((id) => JSON.stringify(id)).join(", ")}] as const;`,
    "",
    `export const css = \`${blocks.map((b) => `${b}\n`).join("")}\`;`,
    "",
    "export const map = {",
    ...mapBody,
    "} as const;",
    "",
    ...(fontList.length > 0
      ? ["export const fonts = [", ...fontList, "] as const;"]
      : ["export const fonts = [] as const;"]),
    "",
  ].join("\n");
}

function literal(value: string | number | number[]): string {
  return Array.isArray(value) ? `[${value.join(", ")}]` : JSON.stringify(value);
}

// A token's usage note becomes TSDoc above its key; `*/` would end the comment early.
function doc(usage: string): string {
  if (usage.trim() === "") return "";
  const lines = usage.replaceAll("*/", "*\\/").split(/\r?\n/);
  if (lines.length === 1) return `    /** ${lines[0]} */\n`;
  return `    /**\n${lines.map((l) => `     * ${l}`.trimEnd()).join("\n")}\n     */\n`;
}
