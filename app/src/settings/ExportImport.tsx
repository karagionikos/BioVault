// Settings › Export and import (S13, D242, D243, D245): a button for each format, and the way back in,
// only into an empty vault. Windows' own dialogs ask where, or which file; the core opens them.

import { useCallback, useRef, useState, useEffect, type ReactNode } from "react";
import { commands, type ExportFormat, type Holdings } from "../bindings.gen";
import { Icon, Spinner } from "../components/Icon";
import { APP } from "../lib/app";
import { count, day } from "../lib/format";
import { useShell, useVault } from "../state";
import {
  alreadyMissing,
  cancelImport,
  chooseImport,
  contentsWords,
  failedWords,
  holdingWords,
  missingWords,
  runImport,
  startExport,
  useExporting,
} from "../exporting";
import { useSlow } from "./useSlow";

const formats: { format: ExportFormat; name: string; line: string; label: string }[] = [
  {
    format: "Vault",
    name: "Your whole vault",
    line: `One zip with everything: papers, your words, links, leads, images, Trash, and the text of what was deleted for good. The only one ${APP} can import again.`,
    label: "Export your whole vault",
  },
  {
    format: "Markdown",
    name: "Markdown",
    line: "A folder of notes for Obsidian: one for each paper, linked to each other.",
    label: "Export as Markdown",
  },
  {
    format: "BibTex",
    name: "BibTeX",
    line: "Your papers, for LaTeX.",
    label: "Export as BibTeX",
  },
  {
    format: "Ris",
    name: "RIS",
    line: "Your papers, for Zotero and other reference managers.",
    label: "Export as RIS",
  },
];

const mega = (bytes: number) => count(Math.max(bytes > 0 ? 1 : 0, Math.round(bytes / 1e6)));

export function ExportImport() {
  const shell = useShell();
  const now = useExporting();
  const [holds, setHolds] = useState<Holdings | null>(null);
  const load = useCallback(() => void commands.holdings().then(setHolds, () => {}), []);
  useVault(load);
  // "Last exported" isn't the vault's: it moves when an export ends.
  const ended = now.ended.Vault;
  useEffect(load, [load, ended]);
  const empty = !!holds && !holds.papers && !holds.leads && !holds.categories;
  const working = !!now.exporting || now.choosing || !!now.importing;
  const running = useSlow(!!now.progress);
  const importing = useSlow(!!now.importing);

  // The zip is checked: the focus is on Import (D243).
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (now.checked) go.current?.focus();
  }, [now.checked]);

  const soFar = (format: ExportFormat, { done, total }: { done: number; total: number }) => {
    if (!total) return "Exporting…"; // started, its size not worked out yet
    return format === "Vault"
      ? `Exporting… ${mega(done)} of ${mega(total)} MB`
      : `Exporting… ${count(done)} of ${count(total)} papers`;
  };

  const exportLine = (format: ExportFormat): ReactNode => {
    const end = now.ended[format];
    if (now.exporting === format && now.progress)
      return running && <State>{soFar(format, now.progress)}</State>;
    if (end?.kind === "Failed") return <State tone="error">{failedWords[end.why]}</State>;
    if (end)
      return (
        <State tone="ok">
          Saved as {end.name}. {missingWords(end.missing)}{" "}
          <button
            type="button"
            className="plain-link"
            onClick={() =>
              void commands
                .showExport(format)
                .catch(() =>
                  shell.toast({ text: "Couldn't show it. It may have been moved.", icon: "error" }),
                )
            }
          >
            Show in folder
          </button>
        </State>
      );
    if (format === "Vault" && holds?.last_exported)
      return <span className="settings-note">Last exported {day(holds.last_exported)}.</span>;
    return null;
  };

  // Said once at the start and once at the end, not at each step; a failure is an alert of its own.
  const saved = Object.values(now.ended).some((end) => end?.kind === "Saved");
  const said = now.importing
    ? now.importing.step === "Checking"
      ? "Checking the file"
      : "Importing"
    : now.progress
      ? "Exporting"
      : now.imported?.kind === "Done"
        ? "The import is done"
        : saved
          ? "The export is done"
          : "";

  return (
    <div className="export-import">
      <p className="sr-only" role="status">
        {said}
      </p>
      <h3 className="settings-group">Export</h3>
      {formats.map(({ format, name, line, label }) => (
        <div key={format} className="export-row">
          <div className="export-words">
            <h4>{name}</h4>
            <p>{line}</p>
            {exportLine(format)}
          </div>
          {now.exporting === format && now.progress ? (
            <button
              type="button"
              className="button quiet"
              onClick={() => void commands.cancelExport()}
            >
              Cancel
            </button>
          ) : (
            <OffButton
              label={label}
              off={empty || working}
              why={empty ? "export-note" : undefined}
              onClick={() => void startExport(format, shell)}
            >
              Export…
            </OffButton>
          )}
        </div>
      ))}
      <p className="settings-note under" id="export-note">
        {empty ? "Nothing to export yet." : "Your API keys are never in an export."}
      </p>
      <h3 className="settings-group">Import</h3>
      <div className="export-row">
        <div className="export-words">
          <h4>Import a vault</h4>
          <p id="import-line">
            Brings back a whole vault you exported from {APP}.
            {holds &&
              !empty &&
              now.imported?.kind !== "Done" &&
              ` Only into an empty vault. Yours has ${holdingWords(holds)}.`}
          </p>
          {importing && (
            <State>
              {now.importing?.step === "Checking"
                ? "Checking the file…"
                : `Importing… ${now.importing?.percent ?? 0}%`}
            </State>
          )}
          {now.imported?.kind === "Refused" && <State tone="error">{now.imported.why}</State>}
          {now.imported?.kind === "Done" && (
            <State tone="ok">
              Imported {contentsWords(now.imported.contents)}.
              {alreadyMissing(now.imported.contents.missing)}
            </State>
          )}
        </div>
        {now.importing ? (
          <button type="button" className="button quiet" onClick={cancelImport}>
            Cancel
          </button>
        ) : (
          !now.checked && (
            <OffButton
              label="Import a vault"
              off={!empty || working}
              why="import-line"
              onClick={() => void chooseImport()}
            >
              Import…
            </OffButton>
          )
        )}
        {now.checked && (
          <div className="import-check" role="group" aria-label={now.checked.name}>
            <h4>{now.checked.name}</h4>
            <p id="import-holds">
              Exported {day(now.checked.exported_at)}: {contentsWords(now.checked.contents)}.
              {alreadyMissing(now.checked.contents.missing)}
            </p>
            <div className="popover-footer">
              <button type="button" className="button quiet" onClick={cancelImport}>
                Cancel
              </button>
              <button
                ref={go}
                type="button"
                className="button primary"
                aria-describedby="import-holds"
                onClick={() => void runImport()}
              >
                Import
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** How a row's work goes. */
function State({ tone, children }: { tone?: "ok" | "error"; children: ReactNode }) {
  return (
    <p
      className={`export-state${tone ? ` ${tone}` : ""}`}
      role={tone === "error" ? "alert" : undefined}
    >
      {tone ? <Icon name={tone === "ok" ? "check" : "error"} /> : <Spinner />}
      <span>{children}</span>
    </p>
  );
}

/** Off, it keeps its place in the Tab order, and the line that says why describes it. */
function OffButton({
  label,
  off,
  why,
  onClick,
  children,
}: {
  label: string;
  off: boolean;
  why?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="button secondary"
      aria-label={label}
      aria-disabled={off || undefined}
      aria-describedby={why}
      onClick={() => !off && onClick()}
    >
      {children}
    </button>
  );
}
