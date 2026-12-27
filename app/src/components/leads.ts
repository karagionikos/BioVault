// What a lead's row and its paper view share (D207, D208): its More, deleting it and re-opening it.

import { commands, type Lead } from "../bindings.gen";
import type { Shell } from "../state";
import type { MenuItem } from "./overlays";
import { kept } from "../lib/kept";

/** To Trash with its links: "Moved the lead to Trash · Undo". */
export function deleteLead(shell: Shell, id: string, restored?: () => void) {
  void commands.deleteLead(id).then(
    () =>
      shell.toast({
        text: "Moved the lead to Trash",
        action: {
          label: "Undo",
          undo: true,
          run: () => void kept(() => commands.restoreLead(id)).then(() => restored?.()),
        },
      }),
    () => shell.toast({ text: "Couldn't delete the lead. Nothing changed.", icon: "error" }),
  );
}

/** "Re-opened · Undo" (D208). */
export function reopen(shell: Shell, id: string) {
  void kept(() => commands.reopenLead(id)).then(() =>
    shell.toast({
      text: "Re-opened",
      action: { label: "Undo", undo: true, run: () => void kept(() => commands.undoReopen(id)) },
    }),
  );
}

/** A lead's More (LeadCard): in its row and in the paper view. */
export function leadMenu(
  lead: Lead,
  on: { link: () => void; edit: () => void; reopen: () => void; delete: () => void },
): MenuItem[] {
  const items: MenuItem[] = [
    { label: "Link to…", icon: "add-link", onSelect: on.link },
    { label: "Edit claim", icon: "edit", keys: "F2", onSelect: on.edit },
  ];
  if (lead.state === "Resolved")
    items.push({ label: "Re-open", icon: "restore", onSelect: on.reopen });
  items.push({
    label: "Delete",
    icon: "delete",
    keys: "Del",
    danger: true,
    separatorBefore: true,
    onSelect: on.delete,
  });
  return items;
}

/** What a row's More asks of the open lead. */
export type LeadAsk = { what: "link" | "edit"; n: number } | null;
