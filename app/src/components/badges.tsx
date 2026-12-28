// Evidence labels (C4, D137, D144, D158) and status and meta tags (C5, D138).

import type { LabelKind, Labels, OwnLabels, Status } from "../bindings.gen";
import {
  day,
  labelOrigin,
  peerReviewWords,
  retractionWords,
  speciesWords,
  studyTypeWords,
} from "../lib/format";
import { Icon } from "./Icon";
import { MenuButton, type MenuItem } from "./overlays";

type Key = keyof Labels;

const words: { [K in Key]: Record<Labels[K], string> } = {
  study_type: studyTypeWords,
  species: speciesWords,
  peer_review: peerReviewWords,
  retraction: retractionWords,
};

const kinds: Record<Key, LabelKind> = {
  study_type: "StudyType",
  species: "Species",
  peer_review: "PeerReview",
  retraction: "Retraction",
};

/** The retraction tiers differ by form, not hue alone (D137). */
function tier(value: Labels["retraction"]): { className: string; icon?: string } {
  if (value === "retracted" || value === "withdrawn_preprint")
    return { className: "tier-danger", icon: "error" };
  if (value === "expression_of_concern") return { className: "tier-caution", icon: "warning" };
  if (value === "correction") return { className: "tier-notice", icon: "info" };
  return { className: "" };
}

function Badge<K extends Key>({
  label,
  value,
  large,
}: {
  label: K;
  value: Labels[K];
  large?: boolean;
}) {
  const t = label === "retraction" ? tier(value as Labels["retraction"]) : { className: "" };
  const unknown = value === "unknown";
  return (
    <span className={`badge${large ? " large" : ""}${unknown ? " unknown" : ""} ${t.className}`}>
      {t.icon && <Icon name={t.icon} />}
      {(words[label] as Record<string, string>)[value as string]}
    </span>
  );
}

/** The retraction tier, wherever a paper shows without its other labels; none and unknown aren't shown. */
export function RetractionBadge({ value }: { value: Labels["retraction"] | undefined }) {
  return !value || ["none", "unknown"].includes(value) ? null : (
    <Badge label="retraction" value={value} />
  );
}

/** A row's labels, the retraction tier first. */
export function RowLabels({ labels }: { labels: Labels }) {
  return (
    <span className="labels">
      <RetractionBadge value={labels.retraction} />
      <Badge label="study_type" value={labels.study_type} />
      <Badge label="species" value={labels.species} />
      <Badge label="peer_review" value={labels.peer_review} />
    </span>
  );
}

/**
 * The paper view's labels, full size (D137, D144). With `onSet` each is a menu of its values: your
 * choice is kept beside the sources' value, and "Back to the sources' value" ends an edited one's
 * menu. Hovering says where that kind of label comes from, or, once you changed it, when and what
 * the sources say.
 */
export function PanelLabels({
  shown,
  sources,
  own,
  onSet,
}: {
  shown: Labels;
  sources: Labels;
  own?: OwnLabels;
  onSet?: (label: LabelKind, value: string | null) => void;
}) {
  // What kind of study first; a retraction, a concern or a correction before everything (D261).
  const warns = !["none", "unknown"].includes(shown.retraction);
  const kindsOf: Key[] = ["study_type", "species", "peer_review"];
  const keys: Key[] = warns ? ["retraction", ...kindsOf] : [...kindsOf, "retraction"];
  return (
    <div className="labels large">
      {keys.map((key) => {
        const edited = own?.[key];
        const value = shown[key];
        const tip = edited
          ? `You changed this on ${day(edited.at)}. The sources say ${(words[key] as Record<string, string>)[sources[key] as string]}.`
          : labelOrigin[key];
        if (!onSet) return <Badge key={key} label={key} value={value} large />;
        // Picking the sources' own value is the same as going back to it (D178): no correction.
        const items: MenuItem[] = Object.entries(words[key]).map(([v, text]) => ({
          label: text,
          checked: v === value,
          onSelect: () => onSet(kinds[key], v === sources[key] ? null : v),
        }));
        if (edited) {
          items.push({
            label: "Back to the sources' value",
            separatorBefore: true,
            onSelect: () => onSet(kinds[key], null),
          });
        }
        const text = (words[key] as Record<string, string>)[value as string];
        return (
          <span key={key} className="badge-edit">
            <MenuButton
              label={text}
              text={text}
              note={tip}
              align="start"
              className={`badge large editable${value === "unknown" ? " unknown" : ""} ${key === "retraction" ? tier(value as Labels["retraction"]).className : ""}`}
              items={items}
            />
            {edited && <Icon name="edit" label="Edited by you" />}
          </span>
        );
      })}
      <span className="badge large unknown">Sample size n/a</span>
    </div>
  );
}

/** The Inbox / processed mark: the map's dot at 10 (D138), with the faint ring when retracted. */
export function StatusDot({ status, retracted }: { status: Status; retracted?: boolean }) {
  return (
    <span
      className={`status-dot ${status === "Processed" ? "processed" : "inbox"}${retracted ? " retracted" : ""}`}
      role="img"
      aria-label={status === "Processed" ? "Processed" : "Inbox"}
    />
  );
}

/** "In vault · processed / inbox" on a result you already have (D138). */
export function InVault({ status }: { status: Status }) {
  return (
    <span className="tag">
      <span className={`tag-dot ${status === "Processed" ? "processed" : "inbox"}`} />
      In vault · {status === "Processed" ? "processed" : "inbox"}
    </span>
  );
}

/** On a paper entered by hand until a lookup confirms it (D138, D147). */
export function Unverified() {
  return (
    <span className="tag">
      <Icon name="info" />
      Details unverified
    </span>
  );
}
