// The theme generator (D91, D101, D110): `npm run theme` reads src/theme/tokens.json, exported
// unchanged from the BioVault Design System, and writes src/theme/theme.gen.ts. CI reruns it and
// fails on any difference. On an error it lists every problem and leaves theme.gen.ts as it was.
import { readFileSync, writeFileSync } from "node:fs";
import { generate } from "./theme-generator.ts";

const dir = new URL("../src/theme/", import.meta.url);
const { code, errors } = generate(JSON.parse(readFileSync(new URL("tokens.json", dir), "utf8")));
if (errors.length > 0) {
  for (const error of errors) console.error(error);
  console.error(
    `${errors.length} problems in tokens.json: fix them in the Design System and export again`,
  );
  process.exitCode = 1;
} else {
  writeFileSync(new URL("theme.gen.ts", dir), code);
  console.log("src/theme/theme.gen.ts written");
}
