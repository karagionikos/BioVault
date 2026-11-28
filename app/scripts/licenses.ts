// npm license check (D63): every production dependency must carry a license from the policy.
// Run with `npm run licenses`. It replaced license-checker-rseidelsohn in step 1.1: that tool's own
// dependencies brought 19 npm audit advisories, and npm itself can list what we ship.
import { execSync } from "node:child_process";
import { allowed } from "./license-policy.ts";

type Package = { name: string; version: string; license?: unknown; private?: boolean };

// `.prod`: everything installed that isn't a dev dependency, i.e. what can end up in the app.
const shipped: Package[] = JSON.parse(execSync("npm query .prod", { encoding: "utf8" }));
// Private packages are BioVault's own, unlicensed on purpose.
const refused = shipped.filter((p) => !p.private && !allowed(p.license));
for (const p of refused) console.error(`${p.name}@${p.version}: ${JSON.stringify(p.license)}`);
console.log(`${shipped.length} packages checked, ${refused.length} outside the license policy`);
process.exitCode = refused.length > 0 ? 1 : 0;
