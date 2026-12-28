import { commands } from "../bindings.gen";
import { opened } from "../lib/kept";

export function OpenAlexHelp() {
  return (
    <>
      Optional. Free from openalex.org (
      <button
        type="button"
        className="plain-link"
        onClick={() => void opened(commands.openLink("https://openalex.org/settings/api"))}
      >
        Get a key
      </button>
      ). Without it, OpenAlex shares a small daily budget, so its results may stop for the day.
    </>
  );
}
