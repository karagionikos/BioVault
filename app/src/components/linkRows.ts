// Deleting a link (D200), from its row's More and its Del.

import { commands } from "../bindings.gen";
import type { Shell } from "../state";

/** To Trash, "Moved the link to Trash · Undo" (D200). */
export function deleteLink(shell: Shell, id: string) {
  void commands.deleteLink(id).then(
    () =>
      shell.toast({
        text: "Moved the link to Trash",
        action: { label: "Undo", undo: true, run: () => void commands.restoreLink(id) },
      }),
    () => shell.toast({ text: "Couldn't delete the link. Nothing changed.", icon: "error" }),
  );
}
