// Home (S1, D102, D145): one centred search box under a heading, before step 1.7 on the plain
// dotted ground with no map behind it (D111). The + menu adds by DOI or PMID, or by a link, which
// can also start a lead (D209). The scope switch (My vault · Find papers) waits for vault search in step 1.6.

import { useEffect, useRef, useState } from "react";
import { manualFrom } from "../adder";
import { AddPopover, SearchBox } from "../adding";
import type { Counts } from "../bindings.gen";
import { Icon } from "../components/Icon";
import { MenuButton } from "../components/overlays";
import { count, day } from "../lib/format";
import { useShell } from "../state";

const prompts = [
  "What are you reading today?",
  "What would you like to find?",
  "Which paper is on your mind?",
];
const prompt = prompts[Math.floor(Math.random() * prompts.length)];

export function Home({
  counts,
  active,
  shown,
  focusKey,
}: {
  counts: Counts | null;
  active: boolean;
  /** Home stays under the list pane (S8, D186): shown, but focus stays in the pane. */
  shown?: boolean;
  focusKey: number;
}) {
  const shell = useShell();
  const [query, setQuery] = useState("");
  const [popover, setPopover] = useState<"doi" | "link" | null>(null);
  const plus = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (active) input.current?.focus();
  }, [active, focusKey]);
  const stats =
    !counts || counts.papers === 0
      ? "Your vault is empty. Find papers, or paste a DOI with +."
      : [
          `${count(counts.papers)} ${counts.papers === 1 ? "paper" : "papers"}`,
          `${count(counts.inbox)} in the Inbox`,
          counts.last_saved ? `last saved ${day(counts.last_saved)}` : null,
        ]
          .filter(Boolean)
          .join(" · ");
  return (
    <main className="home" data-region="main" hidden={!(shown ?? active)}>
      <div className="home-column">
        <h1 className="greeting">{prompt}</h1>
        <SearchBox
          className="search-box home-box"
          inputRef={input}
          value={query}
          onChange={setQuery}
          placeholder="Search PubMed, Europe PMC and OpenAlex"
          onSearch={(q) => {
            setQuery("");
            shell.go("find", { query: q });
          }}
          onByHand={(id) => shell.go("inbox", { manual: manualFrom(id) })}
        >
          <MenuButton
            label="Add a paper"
            icon="add"
            className="button secondary icon-only"
            buttonRef={plus}
            align="start"
            items={[
              { label: "Add by DOI or PMID", icon: "paste-doi", onSelect: () => setPopover("doi") },
              { label: "Add link", icon: "add-link", onSelect: () => setPopover("link") },
              // The manual form without a failed lookup first (D178).
              {
                label: "Add by hand",
                icon: "edit",
                onSelect: () => shell.go("inbox", { manual: {} }),
              },
            ]}
          />
          {query && (
            <button type="submit" className="button primary icon-only send" aria-label="Search">
              <Icon name="send" />
            </button>
          )}
        </SearchBox>
        {popover && (
          <AddPopover
            anchor={plus}
            link={popover === "link"}
            onClose={() => setPopover(null)}
            onByHand={(id) => shell.go("inbox", { manual: manualFrom(id) })}
          />
        )}
        <p className="stats-line">{stats}</p>
      </div>
    </main>
  );
}
