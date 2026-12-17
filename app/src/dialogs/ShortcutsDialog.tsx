// The keyboard shortcuts (D178): every one the app has, on `?` or the keyboard button beside the
// gear, until Settings take the list over (S11, step 1.8). A dialog that only informs: Close.

import { Dialog } from "../components/overlays";

const shortcuts: { keys: string[]; does: string }[] = [
  { keys: ["/"], does: "Go to the search box" },
  { keys: ["↑", "↓"], does: "Move through a list; the paper view follows" },
  { keys: ["Home", "End"], does: "The first or last paper in a list" },
  { keys: ["Page Up", "Page Down"], does: "A screen up or down a list" },
  { keys: ["Enter"], does: "Open the selected paper, and go to it" },
  { keys: ["Esc"], does: "Close a menu, then the paper view; clear the search box" },
  { keys: ["F6"], does: "The next area: sidebar, page, paper view (Shift F6 goes back)" },
  { keys: ["←", "→"], does: "On the paper view's edge: wider or narrower" },
  { keys: ["Ctrl", "Z"], does: "Undo, while its message shows" },
  { keys: ["Ctrl", "Enter"], does: "In a finding: add a note after this block" },
  { keys: ["Alt", "↑", "↓"], does: "In a finding: move the block up or down" },
  { keys: ["Alt", "→", "←"], does: "In a finding: make a note a subnote, and back" },
  { keys: ["F2"], does: "In Categories: rename the category" },
  { keys: ["Del"], does: "In Categories: move the category to Trash" },
  { keys: ["?"], does: "This list" },
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      title="Keyboard shortcuts"
      wide
      onCancel={onClose}
      footer={
        // A dialog that only informs: Close alone, secondary, and focus starts there (Dialog).
        <button type="button" className="button secondary" onClick={onClose}>
          Close
        </button>
      }
    >
      <dl className="shortcuts">
        {shortcuts.map((s) => (
          <div key={s.does} className="shortcut">
            <dt>
              {s.keys.map((k) => (
                <kbd key={k} className="keycap">
                  {k}
                </kbd>
              ))}
            </dt>
            <dd>{s.does}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
