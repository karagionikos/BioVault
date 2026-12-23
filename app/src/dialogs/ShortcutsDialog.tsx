// The keyboard shortcuts (D178): every one the app has, on `?` or the keyboard button beside the
// gear, until Settings take the list over (S11, step 1.8). A dialog that only informs: Close.

import { Dialog } from "../components/overlays";

/** Between or beside keycaps, and no key itself. */
const DRAG = "drag";
const words = ["–", DRAG];

const shortcuts: { keys: string[]; does: string }[] = [
  { keys: ["/"], does: "Go to the search box" },
  { keys: ["Ctrl", "F"], does: "Search the open Vault or category" },
  { keys: ["↑", "↓"], does: "Move through a list; the paper view follows" },
  { keys: ["Home", "End"], does: "The first or last paper in a list" },
  { keys: ["Page Up", "Page Down"], does: "A screen up or down a list" },
  { keys: ["Enter"], does: "Open the selected paper, and go to it" },
  { keys: ["P"], does: "Process the open Inbox paper" },
  { keys: ["Esc"], does: "Close a menu, then the paper view; clear the search box" },
  { keys: ["F6"], does: "The next area: sidebar, page, paper view (Shift F6 goes back)" },
  { keys: ["←", "→"], does: "On the paper view's edge: wider or narrower" },
  { keys: ["Ctrl", "Z"], does: "Undo, while its message shows" },
  { keys: ["Ctrl", "Enter"], does: "In a finding: add a note after this block" },
  { keys: ["Alt", "↑", "↓"], does: "In a finding: move the block up or down" },
  { keys: ["Alt", "→", "←"], does: "In a finding: make a note a subnote, and back" },
  { keys: ["1", "–", "5"], does: "Linking: choose the link's type" },
  { keys: ["Alt", "←"], does: "After following a link: back to where you were" },
  { keys: ["Shift", "F10"], does: "Open a row's More, or a dot's menu" },
  { keys: ["F2"], does: "Rename a category; edit a lead's claim, a link's note or a caption" },
  { keys: ["Del"], does: "Move a category, a lead or a link to Trash; remove an attachment" },
  { keys: ["↑", "↓", "←", "→"], does: "On the map: go from paper to paper" },
  { keys: ["Shift", "↑", "↓", "←", "→"], does: "On the map: move the map" },
  { keys: ["+", "−"], does: "On the map: zoom in and out" },
  { keys: ["F"], does: "On the map: Frame all" },
  { keys: ["T"], does: "On the map: Tidy up" },
  { keys: ["Shift", DRAG], does: "On the map: draw a link from one dot to another" },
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
              {s.keys.map((k) =>
                words.includes(k) ? (
                  <span key={k}>{k}</span>
                ) : (
                  <kbd key={k} className="keycap">
                    {k}
                  </kbd>
                ),
              )}
            </dt>
            <dd>{s.does}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
