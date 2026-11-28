import { expect, it } from "vitest";
import { allowed } from "./license-policy.ts";

it("passes the policy's licenses and refuses GPL, AGPL and anything unclear", () => {
  for (const ok of ["MIT", "Apache-2.0 OR MIT", "(MIT OR GPL-3.0)", "MIT AND BSD-3-Clause"]) {
    expect(allowed(ok), ok).toBe(true);
  }
  for (const no of [
    "GPL-3.0",
    "AGPL-3.0-only",
    "MIT AND GPL-2.0",
    "(MIT OR GPL-3.0) AND (GPL-2.0 OR BUSL-1.1)",
    "UNLICENSED",
    undefined,
    { type: "MIT" },
  ]) {
    expect(allowed(no), JSON.stringify(no)).toBe(false);
  }
});
