// The two ways to add an attachment (D202), asked for from its section's menu or from a finding's More.

import type { MenuItem } from "./overlays";

/** What's asked of a list of attachments from outside it: its header's menu, or a finding's More. */
export type AddRequest = { what: "link" | "image"; n: number } | null;

/** "+ Attachment"'s two ways (D202), for the section's menu and a finding's More. */
export const addItems = (add: (what: "link" | "image") => void): MenuItem[] => [
  { label: "Add a link", icon: "attachment", onSelect: () => add("link") },
  { label: "Choose an image…", icon: "image", onSelect: () => add("image") },
];
