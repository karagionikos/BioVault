// The filters' popover (VaultFilterBar): the Vault's, a category's list's and the map's (D195). Changes
// apply as you make them.

import type { CategoryNode, Species, StudyType } from "../bindings.gen";
import type { Filters } from "../lib/filters";
import { speciesWords, studyTypeWords } from "../lib/format";
import { buildTree, flatten } from "../lib/processing";
import { yearError } from "../lib/results";
import { Switch, YearRange } from "./forms";
import { Icon } from "./Icon";
import { MenuButton } from "./overlays";

export function FiltersForm({
  filters,
  setFilters,
  nodes,
  inCategory,
}: {
  filters: Filters;
  setFilters: (f: Filters) => void;
  nodes: CategoryNode[];
  /** In a category's list, the list is the category. */
  inCategory?: boolean;
}) {
  const studies = Object.keys(studyTypeWords).filter((k) => k !== "unknown") as StudyType[];
  const species = Object.keys(speciesWords).filter((k) => k !== "unknown") as Species[];
  const tree = flatten(buildTree(nodes));
  const yearProblem = yearError(filters.from, filters.to);
  return (
    <div className="filters-form">
      {/* VaultFilterBar's order: Category with Include sub-categories, Status, Study type,
          Species, Year, Peer-reviewed only. In a category's list the list is the category. */}
      {!inCategory && (
        <div className="form-row">
          <label className="form-label" htmlFor="filter-category">
            Category
          </label>
          <select
            id="filter-category"
            className="select-field"
            value={filters.category ?? ""}
            onChange={(e) => setFilters({ ...filters, category: e.target.value || null })}
          >
            <option value="">Any</option>
            {tree.map((n) => (
              <option key={n.id} value={n.id}>
                {" ".repeat(n.depth)}
                {n.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={filters.sub}
          onChange={(e) => setFilters({ ...filters, sub: e.target.checked })}
        />
        Include sub-categories
      </label>
      <div className="form-row">
        <span className="form-label">Status</span>
        <div className="segmented" role="radiogroup" aria-label="Status">
          {(["all", "inbox", "processed"] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={filters.status === s}
              className={`segment${filters.status === s ? " checked" : ""}`}
              onClick={() => setFilters({ ...filters, status: s })}
            >
              {s === "all" ? "All" : s === "inbox" ? "Inbox" : "Processed"}
            </button>
          ))}
        </div>
      </div>
      <MultiSelect
        label="Study type"
        words={studyTypeWords}
        keys={studies}
        chosen={filters.study}
        onChange={(study) => setFilters({ ...filters, study })}
      />
      <MultiSelect
        label="Species"
        words={speciesWords}
        keys={species}
        chosen={filters.species}
        onChange={(sp) => setFilters({ ...filters, species: sp })}
      />
      <div className="form-row">
        <span className="form-label">Year</span>
        <YearRange
          from={filters.from}
          to={filters.to}
          invalid={!!yearProblem}
          onChange={(years) => setFilters({ ...filters, ...years })}
        />
      </div>
      {yearProblem && (
        <p className="form-note error" role="alert">
          <Icon name="error" />
          {yearProblem}
        </p>
      )}
      <Switch
        label="Peer-reviewed only"
        checked={filters.peer}
        onChange={(peer) => setFilters({ ...filters, peer })}
      />
    </div>
  );
}

function MultiSelect<K extends string>({
  label,
  words,
  keys,
  chosen,
  onChange,
}: {
  label: string;
  words: Record<K, string>;
  keys: K[];
  chosen: K[];
  onChange: (k: K[]) => void;
}) {
  return (
    <div className="form-row">
      <span className="form-label">{label}</span>
      <MenuButton
        label={label}
        text={chosen.length ? chosen.map((k) => words[k]).join(", ") : "Any"}
        trailing="chevron-down"
        className={`button select field-select wide${chosen.length ? " chosen" : ""}`}
        items={keys.map((k) => ({
          label: words[k],
          checked: chosen.includes(k),
          stay: true,
          onSelect: () =>
            onChange(chosen.includes(k) ? chosen.filter((x) => x !== k) : [...chosen, k]),
        }))}
      />
    </div>
  );
}
