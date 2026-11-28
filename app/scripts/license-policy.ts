// The license policy of D63, used by `npm run licenses` (scripts/licenses.ts).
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
