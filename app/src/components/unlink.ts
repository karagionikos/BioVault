// Deleting a link: from its row, and from its line on the map.

import { commands } from "../bindings.gen";
import { kept, undone } from "../lib/kept";
import type { Shell } from "../state";

/** To Trash, "Moved the link to Trash · Undo" (D200). */
export function deleteLink(shell: Shell, id: string) {
  void kept(() => commands.deleteLink(id), "Couldn't delete the link.").then(() =>
    shell.toast({
      text: "Moved the link to Trash",
      action: {
        label: "Undo",
        undo: true,
        // Refused when the two share a link of that type again: the core says so.
        run: () => undone(() => commands.restoreLink(id)),
      },
    }),
  );
}
