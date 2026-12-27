// Before the installer is built (`npm run installer`): THIRD_PARTY_NOTICES.txt, which it installs
// beside the app and Settings → About opens (D239). It's THIRD_PARTY_NOTICES.md's components, fonts
// and icons, then the licence files of every crate and package the app is built from, so one that
// joins or changes can't be forgotten.
import { execFileSync, execSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { grouped, plain } from "./notices-text.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (...path: string[]) => readFileSync(join(...path), "utf8");
const big = { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 } as const;

type Crate = {
  id: string;
  name: string;
  version: string;
  license: string | null;
  authors: string[];
  manifest_path: string;
  source: string | null;
};
type Node = { id: string; deps: { pkg: string; dep_kinds: { kind: string | null }[] }[] };
const target = ["--filter-platform", "x86_64-pc-windows-msvc"];
const cargo = JSON.parse(
  execFileSync("cargo", ["metadata", "--format-version", "1", "--locked", ...target], big),
) as { packages: Crate[]; resolve: { nodes: Node[] } };
const crates = new Map(cargo.packages.map((crate) => [crate.id, crate]));
const nodes = new Map(cargo.resolve.nodes.map((node) => [node.id, node]));

// What the app is built from: no build scripts' or tests' own dependencies.
const shipped = new Set<string>();
const visit = (id: string) => {
  if (shipped.has(id)) return;
  shipped.add(id);
  for (const { pkg, dep_kinds } of nodes.get(id)!.deps)
    if (dep_kinds.some(({ kind }) => kind === null)) visit(pkg);
};
visit(cargo.packages.find(({ name }) => name === "biovault")!.id);

type Package = { name: string; version: string; license?: string; private?: boolean; path: string };
const npm = JSON.parse(
  execSync("npm query .prod", { ...big, cwd: join(root, "app") }),
) as Package[];
const all = [
  ...[...shipped]
    .map((id) => crates.get(id)!)
    .filter(({ source }) => source) // BioVault's own have none
    .map((c) => ({ ...c, folder: dirname(c.manifest_path), by: c.authors.join(", ") })),
  ...npm.filter((p) => !p.private).map((p) => ({ ...p, folder: p.path, by: "" })),
];

const parts = [
  { name: "ONNX Runtime", text: read(root, "app", "scripts", "onnxruntime-notices.txt") },
  { name: "SPECTER2", text: read(root, "models", "LICENSE-SPECTER2.txt") },
];
const bare: string[] = [];
for (const { name, version, license, folder, by } of all) {
  const files = readdirSync(folder, { withFileTypes: true }).filter(
    (file) =>
      file.isFile() && /^(un)?licen[cs]e|^copying|^copyright|^notice|^third/i.test(file.name),
  );
  if (!files.length) bare.push(`${name} ${version}: ${license}${by && `, ${by}`}`);
  for (const file of files)
    parts.push({ name: `${name} ${version}`, text: read(folder, file.name) });
}

const own = read(root, "THIRD_PARTY_NOTICES.md");
const components = own.slice(own.indexOf("| Component | Version |"), own.indexOf("## Test data"));
writeFileSync(
  join(root, "app", "src-tauri", "THIRD_PARTY_NOTICES.txt"),
  `BioVault includes the software, fonts and icons below. Each keeps its own license.

${plain(components)}
THE LICENSE TEXTS

${grouped(parts)}
${"-".repeat(80)}
These name their license, and bring no text of their own. The texts are above.

${bare.sort().join("\n")}
`,
);
console.log(`${all.length} packages' notices written, ${bare.length} of them without a text`);
