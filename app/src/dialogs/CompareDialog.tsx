// "Is this the same paper?" (D142, D144): only for the core's "likely". The two records side by
// side; what matches once case, punctuation, initials and date precision are set aside is ticked,
// what differs is marked, an identifier only one record has shows "—".

import type { ReactNode } from "react";
import type { SourceRecord } from "../bindings.gen";
import { Icon } from "../components/Icon";
import { Dialog } from "../components/overlays";
import { rowAuthors } from "../lib/format";

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export function CompareDialog({
  left,
  right,
  leftLabel,
  rightLabel,
  onCancel,
  onDifferent,
  onSame,
}: {
  left: SourceRecord;
  right: SourceRecord;
  leftLabel: string;
  rightLabel: string;
  onCancel: () => void;
  onDifferent: () => void;
  onSame: () => void;
}) {
  const rows: { field: string; get: (r: SourceRecord) => string; loose?: (s: string) => string }[] =
    [
      { field: "Title", get: (r) => r.title, loose: plain },
      {
        field: "Authors",
        get: (r) => rowAuthors(r.authors.map((a) => a.name)),
        loose: (s) => plain(s.split(",")[0].replace(/\s+\S+$/, "")),
      },
      { field: "Journal", get: (r) => r.journal ?? "", loose: plain },
      { field: "Year", get: (r) => r.year?.toString() ?? "" },
      { field: "DOI", get: (r) => r.doi ?? "" },
      { field: "PMID", get: (r) => r.pmid ?? "" },
      { field: "PMCID", get: (r) => r.pmcid ?? "" },
      { field: "OpenAlex", get: (r) => r.openalex_id ?? "" },
    ];
  return (
    <Dialog
      title="Is this the same paper?"
      wide
      onCancel={onCancel}
      initial=".dialog-footer .cancel"
      footer={
        <>
          <button type="button" className="button quiet cancel" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="button secondary" onClick={onDifferent}>
            Different: save it
          </button>
          <button type="button" className="button primary" onClick={onSame}>
            Same paper: join
          </button>
        </>
      }
    >
      <p className="dialog-text">
        Same title, first author and year, and no identifier to tell them apart.
      </p>
      <table className="compare">
        <thead>
          <tr>
            <th />
            <th scope="col">{leftLabel}</th>
            <th scope="col">{rightLabel}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map(({ field, get, loose }) => {
            const [a, b] = [get(left), get(right)];
            const same = a && b && (loose ? loose(a) === loose(b) : a === b);
            return (
              <tr key={field} className={!a || !b ? "" : same ? "same" : "differs"}>
                <th scope="row">{field}</th>
                <td>{a || "—"}</td>
                <td>{b || "—"}</td>
                <td>
                  {a &&
                    b &&
                    (same ? (
                      <Icon name="check" label="Matches" />
                    ) : (
                      <Icon name="warning" label="Differs" />
                    ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Dialog>
  );
}

/** "Discard this paper?" when you leave the manual form with anything typed (D142, D147). */
export function DiscardDialog({
  title = "Discard this paper?",
  keep = "Keep editing",
  children = "What you typed isn't saved anywhere else.",
  onCancel,
  onDiscard,
}: {
  title?: string;
  /** The safe way out's words. */
  keep?: string;
  children?: ReactNode;
  onCancel: () => void;
  onDiscard: () => void;
}) {
  return (
    <Dialog
      title={title}
      onCancel={onCancel}
      initial=".dialog-footer .cancel"
      footer={
        <>
          <button type="button" className="button quiet cancel" onClick={onCancel}>
            {keep}
          </button>
          <button type="button" className="button destructive" onClick={onDiscard}>
            <Icon name="delete" />
            Discard
          </button>
        </>
      }
    >
      <p className="dialog-text">{children}</p>
    </Dialog>
  );
}
