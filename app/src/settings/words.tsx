// What BioVault says about itself: the same words in the first run and in Settings, About (D235).

import { APP } from "../lib/app";

export function Promises() {
  return (
    <>
      <div className="said">
        <h3>Research only</h3>
        <p>
          {APP} is for reading and organizing research. It gives no medical advice, and nothing in
          it is a recommendation.
        </p>
      </div>
      <div className="said">
        <h3>Privacy</h3>
        <p>
          No account and no tracking. Searches and lookups go to NCBI, Europe PMC, OpenAlex,
          Crossref and Unpaywall. Your vault stays on your devices.
        </p>
      </div>
    </>
  );
}

export const emailHelp = "Sent only to NCBI, Crossref and Unpaywall, which ask for it.";
export const nameHelp = "Optional. For Home's greeting and the sidebar.";
export const ncbiHelp = "Optional. Raises PubMed's limit from 3 to 10 requests a second.";
/** A name is at most this long. */
export const NAME = 40;
