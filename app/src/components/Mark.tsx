// The mark (D191): Nikos's drawing, as he drew it, beside the name in the first run's first step and in
// Settings, About. Decoration: the words beside it say the name.

import type { ReactNode } from "react";
import mark from "../assets/biovault-mark.svg?raw";

/** The mark, 48 tall, and the words beside it, centred on each other. */
export function Lockup({ children }: { children: ReactNode }) {
  return (
    <div className="lockup">
      {/* Our own file from the Design System's export, not user content. */}
      <span className="mark" aria-hidden="true" dangerouslySetInnerHTML={{ __html: mark }} />
      <div>{children}</div>
    </div>
  );
}
