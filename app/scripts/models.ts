// Before the installer is built (`npm run installer`): the model files it takes along are the ones
// the app accepts, or it would install without search by meaning and say so only there (D226).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const models = new URL("../../models/", import.meta.url);
const sums = readFileSync(new URL("SHA256SUMS", models), "utf8").trim().split("\n");
for (const line of sums) {
  const [sum, name] = line.trim().split("  ");
  const file = readFileSync(new URL(name, models));
  if (createHash("sha256").update(file).digest("hex") !== sum)
    throw new Error(`models/${name} isn't the file SHA256SUMS lists. See models/README.md.`);
}
console.log(`${sums.length} model files checked`);
