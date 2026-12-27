import { expect, test } from "vitest";
import { grouped, plain } from "./notices-text.ts";

test("a table becomes one entry a row, and the marks of Markdown go", () => {
  const markdown = `## Included components

Since **Spike 0** ([10](docs/10.md#x)).

| Component | Version | License |
|---|---|---|
| Tauri (\`tauri\`) | 2.13.0 | MIT |
| **SPECTER2** | — | **Apache-2.0**: ship *it* |

\`\`\`text
MIT License | kept_as_is **so**
\`\`\`
`;
  expect(plain(markdown)).toBe(`INCLUDED COMPONENTS

Since Spike 0 (10).

Tauri (tauri)
  Version: 2.13.0
  License: MIT

SPECTER2
  License: Apache-2.0: ship *it*

MIT License | kept_as_is **so**
`);
});

test("one text that several packages share is written once, under all their names", () => {
  const rule = "-".repeat(80);
  expect(
    grouped([
      { name: "b 1", text: "MIT\n\nCopyright B" },
      { name: "a 2", text: "Apache" },
      { name: "a 1", text: "MIT\r\n  \r\nCopyright   B\n" },
    ]),
  ).toBe(`${rule}\na 1, b 1\n\nMIT\n\nCopyright B\n\n${rule}\na 2\n\nApache\n`);
});
