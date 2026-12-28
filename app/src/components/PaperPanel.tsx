// The paper view as the pages use it. A hand-entered paper's notice: Edit details turns it into the
// manual form, and Add a DOI or PMID opens the popover (D149, D150). Following a link (D200) opens its
// other end here, a paper, a finding on its paper or a lead, and keeps the way back: Back, or Alt ←.

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { manualFrom } from "../adder";
import { AddPopover } from "../adding";
import {
  commands,
  type End,
  type Identifier,
  type ManualPaper_Deserialize,
  type Paper,
} from "../bindings.gen";
import { typedName } from "../lib/format";
import { ManualForm } from "../pages/ManualForm";
import { startLookup, useShell, type Shell } from "../state";
import { deleteLead, type LeadAsk } from "./leads";
import { LeadView } from "./LeadView";
import { PaperView, type ViewTarget } from "./PaperView";
import { useTrail, type Stop } from "./trail";
import { kept } from "../lib/kept";

/** What a page has open: a paper, a preview of one, or a lead (`id` `null`: a new one, D206). */
export type PanelTarget =
  ViewTarget | { kind: "lead"; id: string | null; link?: string | null; ask?: LeadAsk };

export function PaperPanel({
  target,
  editing,
  onEditing,
  onLeadCreated,
  onLeadDeleted,
  finding,
  related,
  onShown,
  opening,
  ...view
}: {
  target: PanelTarget;
  /** The hand-entered paper being edited: the form in the paper view's place. */
  editing: Paper | null;
  onEditing: (paper: Paper | null) => void;
  /** A new lead was kept: its claim has text. */
  onLeadCreated?: (id: string) => void;
  /**
   * Changes each time the page opens something, the same paper too: the way back starts over. By default
   * `focusKey`, for a page that always takes the focus with it.
   */
  opening?: number;
  /** What it shows, as you follow links in it: the map goes with it (D33). */
  onShown?: (id: string) => void;
  /** The open lead is deleted: the page closes it, and says so. */
  onLeadDeleted?: (id: string) => void;
} & Omit<
  ComponentProps<typeof PaperView>,
  "target" | "onEdit" | "onAddIdentifier" | "back" | "scrollTo" | "onScroll" | "onOpen"
>) {
  const shell = useShell();
  const root: Pick<Stop, "kind" | "id"> =
    target.kind === "lead"
      ? { kind: "Lead", id: target.id ?? "" }
      : { kind: "Paper", id: target.kind === "paper" ? target.id : "" };
  // Its row's menu can ask something of the lead you followed a link from.
  const asked = target.kind === "lead" ? target.ask?.n : 0;
  const trail = useTrail([root.kind, root.id, opening ?? view.focusKey, asked].join(" "));
  const shownId = trail.at?.finding ?? trail.at?.id ?? (finding || root.id);
  useEffect(() => {
    if (shownId) onShown?.(shownId);
  }, [shownId, onShown]);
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
  const { at } = trail;
  const here = at ?? root;
  /** Followed to: its row isn't what the list has open, so a delete goes back too. */
  const followed = !!at && (at.id !== root.id || at.kind !== root.kind);
  const shared = {
    focusKey: view.focusKey + trail.n,
    back: trail.back,
    scrollTo: at?.scroll ?? 0,
    onScroll: trail.onScroll,
    onOpen: (end: End, from: string) => trail.follow(here, from, end),
    onClose: view.onClose,
  };
  if (here.kind === "Lead")
    return (
      <LeadView
        // One view for the list's leads, so a new lead keeps its field when it's kept.
        key={followed ? here.id : "list"}
        {...shared}
        id={here.id || null}
        link={target.kind === "lead" && !followed ? target.link : null}
        ask={target.kind === "lead" && !followed ? target.ask : null}
        onCreated={(lead) => onLeadCreated?.(lead.id)}
        onDelete={(lead) => {
          if (!followed && onLeadDeleted) return onLeadDeleted(lead.id);
          (trail.back?.go ?? view.onClose)();
          deleteLead(shell, lead.id);
        }}
      />
    );
  return (
    <>
      <PaperView
        {...view}
        {...shared}
        target={target.kind === "preview" ? target : { kind: "paper", id: here.id }}
        // Come Back to what the list opened, it's where you left it: not at its finding or Related.
        finding={at ? at.finding : finding}
        related={at ? 0 : related}
        onDeleted={(id) => {
          if (followed) trail.back?.go();
          view.onDeleted?.(id);
        }}
        onEdit={onEditing}
        onAddIdentifier={(paper) => {
          anchor.current = document.activeElement as HTMLElement | null;
          setIdentifierFor(paper);
        }}
      />
      {identifierFor && (
        <AddPopover
          anchor={anchor}
          forPaper={(id) => addIdentifier(shell, identifierFor, id)}
          onClose={() => setIdentifierFor(null)}
          onByHand={() => setIdentifierFor(null)}
        />
      )}
    </>
  );
}

function addIdentifier(shell: Shell, paper: Paper, id: Identifier) {
  const form = { ...formOf(paper), ...manualFrom(id) };
  void kept(() => commands.editManual(paper.id, form), "Couldn't save the details.").then(
    ({ errors }) => {
      // Another paper has it.
      if (errors.length) return shell.toast({ text: errors[0].message, icon: "error" });
      startLookup(paper.id, false);
      void commands.refreshDetails(paper.id, null);
    },
  );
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
    authors: r.authors.map((a) => typedName(a.name)).join(", "),
    journal: r.journal ?? "",
    year: r.year?.toString() ?? "",
    doi: r.doi ?? "",
    url: r.url ?? "",
    abstract: r.abstract,
    pmid: r.pmid,
    pmcid: r.pmcid,
  };
}
