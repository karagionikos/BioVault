// Deleting a link: from its row, and from its line on the map.

import { commands } from "../bindings.gen";
import { refused } from "../lib/kept";
import type { Shell } from "../state";

/** To Trash, "Moved the link to Trash · Undo" (D200). */
export function deleteLink(shell: Shell, id: string) {
  void commands.deleteLink(id).then(
    () =>
      shell.toast({
        text: "Moved the link to Trash",
        action: {
          label: "Undo",
          undo: true,
          // Refused when the two share a link of that type again: the core says so.
          run: () =>
            void commands
              .restoreLink(id)
              .catch((why: unknown) => shell.toast({ text: refused(why), icon: "error" })),
        },
      }),
    () => shell.toast({ text: "Couldn't delete the link. Nothing changed.", icon: "error" }),
  );
}
