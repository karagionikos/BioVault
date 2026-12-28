// Settings › General (S11, D235, D236, D238): your name, the two widths, the search history.

import { useCallback, useEffect, useState } from "react";
import { commands, type RecentSearch, type SettingsForm } from "../bindings.gen";
import { FormRow } from "../components/forms";
import { kept, undone } from "../lib/kept";
import { chooseWidth, widthOf, type Pane, type Width } from "../lib/widths";
import { searchesChanged, useShell } from "../state";
import { useKept } from "./useKept";
import { NAME, nameHelp } from "./words";

const widths: { width: Width; label: string }[] = [
  { width: "narrow", label: "Narrow" },
  { width: "default", label: "Default" },
  { width: "wide", label: "Wide" },
];

export function General({ form }: { form: SettingsForm }) {
  const name = useKept("Name", form.name ?? "");
  return (
    <div className="settings-rows">
      <FormRow label="Your name" help={nameHelp} error={name.error} saved={name.saved}>
        {(field) => (
          <input
            {...field}
            className="text-field"
            autoComplete="off"
            maxLength={NAME}
            value={name.value}
            onChange={(e) => name.change(e.target.value)}
            onBlur={() => void name.keep()}
            onKeyDown={(e) => e.key === "Enter" && void name.keep()}
          />
        )}
      </FormRow>
      <WidthRow
        pane="panel"
        label="Paper view's width"
        help="Or drag its edge. A small window gives it what fits."
      />
      <WidthRow pane="list" label="List's width" help="Or drag its edge." />
      <History />
    </div>
  );
}

function WidthRow({ pane, label, help }: { pane: Pane; label: string; help: string }) {
  const [at, setAt] = useState(() => widthOf(pane));
  const choose = (width: Width) => {
    chooseWidth(pane, width);
    setAt(width);
  };
  return (
    <div className="form-row">
      <span className="form-label" id={`${pane}-width`}>
        {label}
      </span>
      <div
        className="segmented"
        role="radiogroup"
        aria-labelledby={`${pane}-width`}
        aria-describedby={`${pane}-width-help`}
        onKeyDown={(e) => {
          const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (!by) return;
          e.preventDefault();
          const now = widths.findIndex((w) => w.width === (at ?? "default"));
          const next = (now + by + widths.length) % widths.length;
          choose(widths[next].width);
          e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")[next].focus();
        }}
      >
        {widths.map(({ width, label: word }) => (
          <button
            key={width}
            type="button"
            role="radio"
            aria-checked={at === width}
            // After a drag none is on: Tab stops at Default.
            tabIndex={width === (at ?? "default") ? 0 : -1}
            className="segment"
            onClick={() => choose(width)}
          >
            {word}
          </button>
        ))}
      </div>
      <p className="form-note" id={`${pane}-width-help`}>
        {at ? help : "You set it by dragging its edge."}
      </p>
    </div>
  );
}

/** Clears at once, with Undo (D236). */
function History() {
  const shell = useShell();
  const [searches, setSearches] = useState<RecentSearch[] | null>(null);
  const load = useCallback(() => void commands.recentSearches().then(setSearches, () => {}), []);
  useEffect(load, [load]);
  const changed = () => {
    load();
    searchesChanged.forEach((tell) => tell());
  };
  const none = searches?.length === 0;
  const clear = () => {
    if (!searches || none) return;
    void kept(() => commands.clearSearches(), "Couldn't clear your search history.").then(() => {
      changed();
      shell.toast({
        text: "Search history cleared",
        action: {
          label: "Undo",
          undo: true,
          run: () => undone(() => commands.restoreSearches(searches)).then(changed),
        },
      });
    });
  };
  return (
    <div className="form-row">
      <span className="form-label">Search history</span>
      <div>
        <button
          type="button"
          className="button secondary"
          aria-disabled={none || undefined}
          aria-describedby="history-help"
          onClick={clear}
        >
          Clear search history
        </button>
      </div>
      <p className="form-note" id="history-help">
        {none
          ? "No searches yet. Your last 8 are kept, on this device only."
          : "Your last 8 searches, kept on this device only."}
      </p>
    </div>
  );
}
