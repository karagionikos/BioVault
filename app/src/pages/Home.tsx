// Home (S1, D102, D145): one centred search box under a heading, over your map, blurred. The map stays
// whichever scope the box has (D228); a click on it, outside the box, opens it. The + menu adds by DOI or PMID, or by a link, which
// can also start a lead (D209). The scope switch says where the box searches (D99): My vault opens the
// list pane with your words (D211), Find papers searches the sources.

import { useEffect, useRef, useState } from "react";
import { manualFrom } from "../adder";
import { AddPopover, SearchBox } from "../adding";
import type { Counts } from "../bindings.gen";
import { Icon } from "../components/Icon";
import { MenuButton } from "../components/overlays";
import { count, day, greeting } from "../lib/format";
import { lastScope, rememberScope, useShell, type Scope } from "../state";

const prompts = [
  "What are you reading today?",
  "What would you like to find?",
  "Which paper is on your mind?",
];
const prompt = prompts[Math.floor(Math.random() * prompts.length)];
/** By name about one time in three (D102): chosen once, as the app starts. */
const byName = Math.random() < 1 / 3;

const scopes: { scope: Scope; label: string; placeholder: string }[] = [
  { scope: "vault", label: "My vault", placeholder: "Search your vault" },
  { scope: "find", label: "Find papers", placeholder: "Search PubMed, Europe PMC and OpenAlex" },
];

export function Home({
  counts,
  active,
  moving = null,
  focusKey,
  name = null,
  named = false,
}: {
  counts: Counts | null;
  active: boolean;
  /** On its way to the map or back (D145): the box is the docked bar's for the length of it. */
  moving?: "to-map" | "to-home" | null;
  focusKey: number;
  /** Your one name (D235). */
  name?: string | null;
  /** The first run has just ended: by name, this once for sure. */
  named?: boolean;
}) {
  const shell = useShell();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState(lastScope);
  const choose = (to: Scope) => {
    setScope(to);
    rememberScope(to);
  };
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
    <main
      className={`home${moving ? ` ${moving}` : ""}`}
      data-region="main"
      hidden={!active && !moving}
      inert={!active}
      onClick={(e) => {
        // The keyboard's way is the Map row (D145). An empty vault has no map to open.
        if (!counts?.papers || (e.target as HTMLElement).closest(".search-area, .popover")) return;
        shell.go("map", scope === "vault" && query.trim() ? { search: query } : undefined);
        setQuery("");
      }}
    >
      <div className="home-column">
        <h1 className="greeting">{name && (named || byName) ? greeting(name) : prompt}</h1>
        <SearchBox
          className="search-box home-box"
          inputRef={input}
          value={query}
          onChange={setQuery}
          placeholder={scopes.find((s) => s.scope === scope)!.placeholder}
          onSearch={(q) => {
            setQuery("");
            if (scope === "vault") shell.go("vault", { search: q });
            else shell.go("find", { query: q });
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
          <div
            className="segmented"
            role="radiogroup"
            aria-label="Search in"
            onKeyDown={(e) => {
              if (!/^Arrow/.test(e.key)) return;
              e.preventDefault();
              choose(scope === "vault" ? "find" : "vault");
              const other = '[role=radio][aria-checked="false"]';
              e.currentTarget.querySelector<HTMLElement>(other)?.focus();
            }}
          >
            {scopes.map((s) => (
              <button
                key={s.scope}
                type="button"
                role="radio"
                aria-checked={scope === s.scope}
                tabIndex={scope === s.scope ? 0 : -1}
                className={`segment${scope === s.scope ? " checked" : ""}`}
                onClick={() => choose(s.scope)}
              >
                {s.label}
              </button>
            ))}
          </div>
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
