// The manual form (S3, D147, D149): the paper view in an edit mode, beside a "New paper" draft row
// on the Inbox page. Validation on Save, by the core's rules: an error under each field, a danger
// notice above the form saying how many need a look, focus to the first. Errors clear as you type.
// Leaving with anything typed asks "Discard this paper?" (D142).

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  commands,
  type FieldError,
  type ManualField,
  type ManualPaper_Deserialize,
} from "../bindings.gen";
import { Notice } from "../components/feedback";
import { FormRow } from "../components/forms";
import { Icon } from "../components/Icon";
import { Tip } from "../components/overlays";
import { DiscardDialog } from "../dialogs/CompareDialog";
import { kept } from "../lib/kept";
import { useLeaving } from "../lib/leaving";
import { useEsc } from "../lib/useEsc";
import { leaving } from "../state";

const empty: ManualPaper_Deserialize = {
  title: "",
  authors: "",
  journal: "",
  year: "",
  doi: "",
  url: "",
  abstract: "",
  pmid: null,
  pmcid: null,
};

const order: ManualField[] = ["Title", "Year", "Doi", "Url"];

export function ManualForm({
  start,
  editing,
  onSaved,
  onCancel,
}: {
  start: Partial<ManualPaper_Deserialize>;
  /** Edit details of a hand-entered paper: its id. */
  editing?: string;
  /** `existing`: you had that paper already (F-03). */
  onSaved: (id: string, existing: boolean) => void;
  onCancel: () => void;
}) {
  const [paper, setPaper] = useState<ManualPaper_Deserialize>({ ...empty, ...start });
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [discarding, setDiscarding] = useState<((go: boolean) => void) | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const typed = Object.entries(paper).some(
    ([k, v]) => v && v !== (start as Record<string, unknown>)[k],
  );

  useLayoutEffect(() => first.current?.focus(), []);

  // Leaving the page or the form with anything typed asks first.
  const ask = () =>
    typed ? new Promise<boolean>((resolve) => setDiscarding(() => resolve)) : Promise.resolve(true);
  useEffect(() => {
    leaving.guard = ask;
    return () => {
      if (leaving.guard === ask) leaving.guard = null;
    };
  });

  const cancel = () => void ask().then((go) => go && onCancel());
  const set = (field: keyof ManualPaper_Deserialize, error?: ManualField) => (value: string) => {
    setPaper({ ...paper, [field]: value });
    if (error) setErrors(errors.filter((e) => e.field !== error));
  };
  const errorOf = (field: ManualField) => errors.find((e) => e.field === field)?.message ?? null;
  const saving = useRef(false);
  const write = async () => {
    saving.current = true;
    try {
      return await (editing ? commands.editManual(editing, paper) : commands.addManual(paper));
    } finally {
      saving.current = false;
    }
  };
  const save = async () => {
    // A double click saves once.
    if (saving.current) return;
    // What you typed stays in the form if it can't be kept.
    const saved = await kept(
      write,
      editing ? "Couldn't save the details." : "Couldn't save the paper.",
    );
    if (saved.id) {
      leaving.guard = null;
      onSaved(saved.id, saved.existing);
      return;
    }
    setErrors(saved.errors);
    const firstBad = order.find((f) => saved.errors.some((e) => e.field === f));
    document.getElementById(`manual-${firstBad}`)?.focus();
  };

  const keptId = paper.pmid ? `PMID ${paper.pmid}` : paper.pmcid ? paper.pmcid : null;
  const root = useRef<HTMLElement>(null);
  useLeaving(root, "base-exit", "right");
  // Left untouched on a page that's hidden now, it leaves the key to the page that shows.
  useEsc(true, () => (root.current?.closest("[hidden]") ? false : cancel()));
  return (
    <aside
      ref={root}
      className="paper-panel"
      aria-label={editing ? "Edit details" : "New paper"}
      data-region="panel"
    >
      <div className="paper-header">
        <div className="paper-verbs">
          <button type="submit" form="manual-form" className="button primary">
            {editing ? "Save" : "Save to Inbox"}
          </button>
          <button type="button" className="button quiet" onClick={cancel}>
            Cancel
          </button>
        </div>
        <Tip text="Close the paper view" keys={["Esc"]}>
          <button
            type="button"
            className="button quiet icon-only"
            aria-label="Close the paper view"
            onClick={cancel}
          >
            <Icon name="close" />
          </button>
        </Tip>
      </div>
      <div className="paper-body">
        <form
          id="manual-form"
          className="paper-content manual-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {!editing && <p className="state-line">New paper · details unverified</p>}
          <h2 className="form-title">{editing ? "Edit details" : "Add a paper by hand"}</h2>
          {errors.length > 0 && (
            <Notice tone="danger">
              {errors.length === 1
                ? "1 field needs a look."
                : `${errors.length} fields need a look.`}
            </Notice>
          )}
          {keptId && <p className="caption-line">{keptId} is kept as the paper's identifier.</p>}
          <FormRow label="Title" required id="manual-Title" error={errorOf("Title")}>
            {(field) => (
              <input
                {...field}
                ref={first}
                className="text-field"
                value={paper.title}
                onChange={(e) => set("title", "Title")(e.target.value)}
              />
            )}
          </FormRow>
          <FormRow label="Authors" help="Surname and initials, separated by commas">
            {(field) => (
              <input
                {...field}
                className="text-field"
                placeholder="e.g. Ferracioli-Oda E, Qawasmi A, Bloch MH"
                value={paper.authors}
                onChange={(e) => set("authors")(e.target.value)}
              />
            )}
          </FormRow>
          {/* Journal and Year side by side, Year 120 wide (NewPaperForm, D178). */}
          <div className="form-pair">
            <FormRow label="Journal">
              {(field) => (
                <input
                  {...field}
                  className="text-field"
                  placeholder="e.g. PLoS One"
                  value={paper.journal}
                  onChange={(e) => set("journal")(e.target.value)}
                />
              )}
            </FormRow>
            <FormRow label="Year" id="manual-Year" error={errorOf("Year")}>
              {(field) => (
                <input
                  {...field}
                  className="text-field year"
                  inputMode="numeric"
                  placeholder="e.g. 2013"
                  value={paper.year}
                  onChange={(e) => set("year", "Year")(e.target.value)}
                />
              )}
            </FormRow>
          </div>
          <FormRow label="DOI" id="manual-Doi" error={errorOf("Doi")}>
            {(field) => (
              <input
                {...field}
                className="text-field identifier-field"
                value={paper.doi}
                onChange={(e) => set("doi", "Doi")(e.target.value)}
              />
            )}
          </FormRow>
          <FormRow label="URL" id="manual-Url" error={errorOf("Url")}>
            {(field) => (
              <input
                {...field}
                className="text-field"
                inputMode="url"
                placeholder="https://"
                value={paper.url}
                onChange={(e) => set("url", "Url")(e.target.value)}
              />
            )}
          </FormRow>
          <FormRow label="Abstract">
            {(field) => (
              <textarea
                {...field}
                className="text-field"
                rows={6}
                placeholder="Paste the abstract, if there is one"
                value={paper.abstract}
                onChange={(e) => set("abstract")(e.target.value)}
              />
            )}
          </FormRow>
        </form>
      </div>
      {discarding && (
        <DiscardDialog
          onCancel={() => {
            discarding(false);
            setDiscarding(null);
          }}
          onDiscard={() => {
            leaving.guard = null;
            discarding(true);
            setDiscarding(null);
          }}
        />
      )}
    </aside>
  );
}
