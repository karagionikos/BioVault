// The words of THIRD_PARTY_NOTICES.txt (scripts/notices.ts).

const inline = (text: string) =>
  text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");

const cells = (row: string) =>
  row
    .split("|")
    .slice(1, -1)
    .map((cell) => inline(cell.trim()));

/** Markdown for a text editor: a table's rows as entries, no marks. A fenced text stays as it is. */
export function plain(markdown: string): string {
  const out: string[] = [];
  let fenced = false;
  let columns: string[] | null = null;
  for (const line of markdown.split("\n")) {
    if (line.startsWith("```")) fenced = !fenced;
    else if (fenced) out.push(line);
    else if (!line.startsWith("|")) {
      columns = null;
      const [, marks, heading] = /^(#+) (.*)/.exec(line) ?? [];
      out.push(marks === "##" ? inline(heading!).toUpperCase() : inline(heading ?? line));
    } else if (!columns) columns = cells(line);
    else if (!line.startsWith("|--")) {
      const [name, ...rest] = cells(line);
      const facts = rest.map((cell, i) =>
        /^—?$/.test(cell) ? "" : `  ${columns![i + 1]}: ${cell}\n`,
      );
      out.push(`${name}\n${facts.join("")}`);
    }
  }
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\n*$/, "\n");
}

/** Each licence text once, under the names of everything that came with it. */
export function grouped(parts: { name: string; text: string }[]): string {
  const same = new Map<string, { names: string[]; text: string }>();
  for (const { name, text } of parts) {
    const words = text.replace(/\s+/g, " ").trim();
    const known = same.get(words);
    if (known) known.names.push(name);
    else same.set(words, { names: [name], text: text.replace(/\r\n?/g, "\n").trim() });
  }
  return [...same.values()]
    .map(({ names, text }) => ({ names: names.sort().join(", "), text }))
    .sort((a, b) => (a.names < b.names ? -1 : 1))
    .map(({ names, text }) => `${"-".repeat(80)}\n${names}\n\n${text}\n`)
    .join("\n");
}
