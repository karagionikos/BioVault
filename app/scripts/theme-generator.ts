// The theme generator's logic (D91, D101, D110–D114), run by `npm run theme` (scripts/theme.ts):
// tokens.json, exported unchanged from the BioVault Design System → the text of theme.gen.ts.
// The contract is F2's token spec. It is strict: every problem is an error, and one run lists them all.

type Raw = Record<string, unknown>;
type Token = { family: string; name: string; usage: string; values: string[] };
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

// Spec §3, in output order. `type` sits between radius and size; it is read by checkType below.
const FAMILIES: Record<string, Family> = {
  color: {
    themed: true,
    form: "#rrggbb, #rrggbbaa (lower case) or {name}",
    valid: (v) => HEX.test(v) || REF.test(v),
    toMap: (v) => v,
  },
  // No ; { } ` or \, so a shadow can neither end its CSS rule nor break the generated template string.
  shadow: {
    themed: true,
    form: "a box-shadow",
    valid: (v) => /^[^;{}`\\]+$/.test(v),
    toMap: (v) => v,
  },
  spacing: px,
  radius: px,
  size: px,
  "border-width": px,
  opacity: {
    form: "a number from 0 to 1",
    valid: (v) => /^\d*\.?\d+$/.test(v) && Number(v) <= 1,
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
  checkType(input.type, errors);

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

  const resolved = resolveColors(tokens, themes, names, errors);
  return errors.length > 0
    ? { code: "", errors }
    : { code: render(themes, tokens, resolved), errors };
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

// shortcut: fonts and type styles must be empty until a real export carries them; the type part is
// written against that export (spec §6), so this fails loudly instead of guessing their shape.
function checkType(type: unknown, errors: string[]) {
  if (type === undefined) return;
  if (!isObject(type)) return void errors.push("type: expected an object");
  unexpected(type, ["fonts", "families", "groups", "note", "themes"], "type", errors);
  const empty = (v: unknown) =>
    v === undefined ||
    (Array.isArray(v) ? v.length === 0 : isObject(v) && Object.keys(v).length === 0);
  if (![type.fonts, type.families, type.groups].every(empty)) {
    errors.push(
      "type: fonts and type styles aren't read yet; write the type part against this export (spec §6)",
    );
  }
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

function render(themes: string[], tokens: Token[], resolved: Map<string, string[]>): string {
  const root: string[] = [];
  const themed: string[][] = themes.map(() => []);
  const maps: string[][] = themes.map(() => []);
  for (const t of tokens) {
    const spec = FAMILIES[t.family];
    const toMap = t.name.startsWith("map-");
    // A map- colour is also a CSS variable, so screen marks that mirror the map share it (D110).
    if (!toMap || t.family === "color") {
      if (!spec.themed) root.push(`  --${t.name}: ${t.values[0]};`);
      else
        t.values.forEach((v, i) =>
          themed[i].push(`  --${t.name}: ${v.replace(REF, "var(--$1)")};`),
        );
    }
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
  return [
    "// Generated by `npm run theme` from tokens.json, exported from the BioVault Design System.",
    "// Never edit it by hand: change the Design System, export again and rerun (D91, D110).",
    "",
    `export const themeIds = [${themes.map((id) => JSON.stringify(id)).join(", ")}] as const;`,
    "",
    `export const css = \`${blocks.map((b) => `${b}\n`).join("")}\`;`,
    "",
    "export const map = {",
    ...mapBody,
    "} as const;",
    "",
    "export const fonts = [] as const;",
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
