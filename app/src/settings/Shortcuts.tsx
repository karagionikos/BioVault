// Settings › Keyboard shortcuts (D178, D237): every shortcut the app has, in four groups. `?` and the
// keyboard button beside the gear open it here.

import { Fragment } from "react";

/** Between or beside keycaps, and no key itself. */
const DRAG = "drag";
const words = ["–", DRAG];

const groups: { name: string; keys: { keys: string[]; does: string }[] }[] = [
  {
    name: "Everywhere",
    keys: [
      { keys: ["/"], does: "Go to the search box" },
      { keys: ["Ctrl", "F"], does: "Search the open Vault or category" },
      {
        keys: ["Esc"],
        does: "Close a menu, then the paper view, then the list; clear the search box",
      },
      { keys: ["F6"], does: "The next area: sidebar, page, paper view (Shift F6 goes back)" },
      { keys: ["Shift", "F10"], does: "Open a row's More, or a dot's menu" },
      { keys: ["Ctrl", "Z"], does: "Undo the last thing that offered Undo" },
      { keys: ["?"], does: "This list" },
    ],
  },
  {
    name: "In a list",
    keys: [
      { keys: ["↑", "↓"], does: "Move through a list; the paper view follows" },
      { keys: ["Home", "End"], does: "The first or last paper" },
      { keys: ["Page Up", "Page Down"], does: "A screen up or down" },
      { keys: ["Enter"], does: "Open the selected paper, and go to it" },
      { keys: ["Backspace"], does: "In a category: back to the one above, or to Categories" },
      { keys: ["P"], does: "Process the open Inbox paper" },
      { keys: ["F2"], does: "Rename a category; edit a lead's claim, a link's note or a caption" },
      {
        keys: ["Del"],
        does: "Move a paper, a lead, a link or a category to Trash; remove an attachment",
      },
    ],
  },
  {
    name: "In a paper",
    keys: [
      { keys: ["←", "→"], does: "On the paper view's edge: wider or narrower" },
      { keys: ["Ctrl", "Enter"], does: "In a finding: add a note after this block" },
      { keys: ["Alt", "↑", "↓"], does: "In a finding: move the block up or down" },
      { keys: ["Alt", "→", "←"], does: "In a finding: make a note a subnote, and back" },
      { keys: ["1", "–", "5"], does: "Linking: choose the link's type" },
      { keys: ["Alt", "←"], does: "After following a link: back to where you were" },
    ],
  },
  {
    name: "On the map",
    keys: [
      { keys: ["↑", "↓", "←", "→"], does: "Go from paper to paper" },
      { keys: ["Shift", "↑", "↓", "←", "→"], does: "Move the map" },
      { keys: ["+", "−"], does: "Zoom in and out" },
      { keys: ["F"], does: "Frame all" },
      { keys: ["T"], does: "Tidy up" },
      { keys: ["Shift", DRAG], does: "Draw a link from one dot to another" },
    ],
  },
];

export function Shortcuts() {
  return (
    <div className="shortcut-groups">
      {groups.map((group) => (
        <section key={group.name} aria-labelledby={`keys-${group.name}`}>
          <h3 id={`keys-${group.name}`} className="settings-group">
            {group.name}
          </h3>
          <dl className="shortcuts">
            {group.keys.map((s) => (
              <Fragment key={s.does}>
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
              </Fragment>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
