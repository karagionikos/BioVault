// npm license check (D63): every production dependency must carry a license from the policy.
// Run with `npm run licenses`. It replaced license-checker-rseidelsohn in step 1.1: that tool's own
// dependencies brought 19 npm audit advisories, and npm itself can list what we ship.
import { execSync } from "node:child_process";

const POLICY = new Set([
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "Zlib",
  "MPL-2.0",
]);

/**
 * Passes one allowed SPDX id, an OR of ids with at least one allowed, or an AND of allowed ids.
 * Anything else (no license, nesting, AND mixed with OR) fails: decide it by hand (D63).
 */
export function allowed(license: unknown): boolean {
  if (typeof license !== "string") return false;
  const expression = license.replace(/^\((.*)\)$/, "$1");
  if (/[()]/.test(expression)) return false;
  const anyOf = expression.split(" OR ");
  const allOf = expression.split(" AND ");
  if (anyOf.length > 1 && allOf.length > 1) return false;
  return anyOf.length > 1
    ? anyOf.some((id) => POLICY.has(id))
    : allOf.every((id) => POLICY.has(id));
}

type Package = { name: string; version: string; license?: unknown; private?: boolean };

if (import.meta.main) {
  // `.prod`: everything installed that isn't a dev dependency, i.e. what can end up in the app.
  const shipped: Package[] = JSON.parse(execSync("npm query .prod", { encoding: "utf8" }));
  // Private packages are BioVault's own, unlicensed on purpose.
  const refused = shipped.filter((p) => !p.private && !allowed(p.license));
  for (const p of refused) console.error(`${p.name}@${p.version}: ${JSON.stringify(p.license)}`);
  console.log(`${shipped.length} packages checked, ${refused.length} outside the license policy`);
  process.exitCode = refused.length > 0 ? 1 : 0;
}
