// The map's key (MapLegend, D195), drawn from the map's own variables at zoom 1, so it always matches.

import type { ReactNode } from "react";

const dot = (children: ReactNode) => (
  <svg className="legend-dot" viewBox="0 0 24 24" aria-hidden="true">
    {children}
  </svg>
);
const line = (children: ReactNode) => (
  <svg className="legend-line" viewBox="0 0 34 24" aria-hidden="true">
    {children}
  </svg>
);
const diamond = <path className="legend-lead" d="M12 5.6L18.4 12L12 18.4L5.6 12z" />;

const groups: { title: string; rows: [ReactNode, string][] }[] = [
  {
    title: "Papers",
    rows: [
      [dot(<circle className="legend-paper" cx="12" cy="12" r="6" />), "Processed paper"],
      [dot(<circle className="legend-inbox" cx="12" cy="12" r="5.4" />), "Inbox paper"],
      [
        dot(
          <>
            <circle className="legend-halo" cx="12" cy="12" r="11" />
            <circle className="legend-paper" cx="12" cy="12" r="6" />
          </>,
        ),
        "Selected",
      ],
      [
        dot(
          <>
            <circle className="legend-paper" cx="12" cy="12" r="5" />
            <circle className="legend-ring" cx="12" cy="12" r="8.9" />
          </>,
        ),
        "Retracted or withdrawn",
      ],
      [
        dot(
          <>
            <circle className="legend-paper" cx="9" cy="14" r="5" />
            <g className="legend-pin" transform="translate(13 1) scale(.4583)">
              <path d="M15 4.5l-4 4l-4 1.5l-1.5 1.5l7 7l1.5 -1.5l1.5 -4l4 -4M9 15l-4.5 4.5M14.5 4l5.5 5.5" />
            </g>
          </>,
        ),
        "Pinned (on hover)",
      ],
    ],
  },
  {
    title: "Your additions",
    rows: [
      [dot(<circle className="legend-finding" cx="12" cy="12" r="3" />), "Finding"],
      [dot(<circle className="legend-note" cx="12" cy="12" r="2.25" />), "Note"],
      [dot(diamond), "Lead"],
      [dot(<g className="legend-resolved">{diamond}</g>), "Lead, resolved"],
    ],
  },
  {
    title: "Links",
    rows: [
      [
        line(
          <>
            <path className="legend-link" d="M2 12H25" />
            <path className="legend-arrow" d="M32 12L25 8.5V15.5z" />
          </>,
        ),
        "Supports",
      ],
      [
        line(
          <>
            <path className="legend-link" d="M2 12H32" />
            <path className="legend-chevron" d="M13.5 7.5L18 12L13.5 16.5" />
          </>,
        ),
        "Extends",
      ],
      [line(<path className="legend-double" d="M2 10.2H32M2 13.8H32" />), "Contradicts"],
      [line(<path className="legend-heavy" d="M3 12H31" />), "Same mechanism"],
      [line(<path className="legend-thin" d="M2 12H32" />), "Related"],
      [
        line(<path className="legend-tether" d="M2 12H32" />),
        "Ties a finding or note to its paper",
      ],
    ],
  },
];

export function Legend() {
  return groups.map((group) => (
    <section key={group.title} className="legend-group" aria-label={group.title}>
      <h3 className="legend-title">{group.title}</h3>
      <ul>
        {group.rows.map(([glyph, label]) => (
          <li key={label} className="legend-row">
            {glyph}
            {label}
          </li>
        ))}
      </ul>
    </section>
  ));
}
