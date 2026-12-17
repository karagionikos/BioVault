// The paper view with what a hand-entered paper's notice offers (D149, D150): Edit details turns it
// into the manual form, and Add a DOI or PMID opens the popover. The Inbox and the list pane use it.

import { useRef, useState, type ComponentProps } from "react";
import { manualFrom } from "../adder";
import { AddPopover } from "../adding";
import {
  commands,
  type Identifier,
  type ManualPaper_Deserialize,
  type Paper,
} from "../bindings.gen";
import { shortName } from "../lib/format";
import { ManualForm } from "../pages/ManualForm";
import { startLookup } from "../state";
import { PaperView } from "./PaperView";

export function PaperPanel({
  editing,
  onEditing,
  ...view
}: {
  /** The hand-entered paper being edited: the form in the paper view's place. */
  editing: Paper | null;
  onEditing: (paper: Paper | null) => void;
} & Omit<ComponentProps<typeof PaperView>, "onEdit" | "onAddIdentifier">) {
  const [identifierFor, setIdentifierFor] = useState<Paper | null>(null);
  // The button that opened the popover gets focus back (C16).
  const anchor = useRef<HTMLElement | null>(null);
  if (editing)
    return (
      <ManualForm
        key={editing.id}
        start={formOf(editing)}
        editing={editing.id}
        onCancel={() => onEditing(null)}
        onSaved={() => onEditing(null)}
      />
    );
  return (
    <>
      <PaperView
        {...view}
        onEdit={onEditing}
        onAddIdentifier={(paper) => {
          anchor.current = document.activeElement as HTMLElement | null;
          setIdentifierFor(paper);
        }}
      />
      {identifierFor && (
        <AddPopover
          anchor={anchor}
          forPaper={(id) => addIdentifier(identifierFor, id)}
          onClose={() => setIdentifierFor(null)}
          onByHand={() => setIdentifierFor(null)}
        />
      )}
    </>
  );
}

function addIdentifier(paper: Paper, id: Identifier) {
  const form = { ...formOf(paper), ...manualFrom(id) };
  void commands.editManual(paper.id, form).then(() => {
    startLookup(paper.id, false);
    void commands.refreshDetails(paper.id, null);
  });
}

/**
 * A hand-entered paper as the manual form's fields, for Edit details and for Add a DOI or PMID:
 * one place, so a new field reaches both. Authors as the form asks for them, "Ferracioli-Oda E, …"
 * (D149).
 */
function formOf(paper: Paper): ManualPaper_Deserialize {
  const r = paper.record;
  return {
    title: r.title,
    authors: r.authors.map((a) => shortName(a.name)).join(", "),
    journal: r.journal ?? "",
    year: r.year?.toString() ?? "",
    doi: r.doi ?? "",
    url: r.url ?? "",
    abstract: r.abstract,
    pmid: r.pmid,
    pmcid: r.pmcid,
  };
}
