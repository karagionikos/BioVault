# 06 · Sources & search

## The sources (D23, D24, D26, D29)

| Source | Used for | Access | Etiquette / limits |
|---|---|---|---|
| **PubMed** (NCBI E-utilities) | Search with PubMed's own behavior (ranking, MeSH queries); records with publication types and MeSH | Free; API key optional | Send `tool` + `email`; ≤3 requests/s without a key, ≤10/s with one |
| **Europe PMC** (REST API) | Life-science search incl. **preprints**; open-access full text links; withdrawn-preprint flags | Free | Be polite; cache |
| **OpenAlex** | All-fields search (beyond biomedicine), **topics** hierarchy, **references** (citations), DOI lookups | Free API key (since Feb 2026), optional in BioVault: without one, searches share a small daily budget (D178); daily free usage allowance; single-record lookups by DOI/ID free | Cache aggressively; lookups preferred over searches (see risk R-08) |
| **Crossref** | DOI metadata fallback; **retraction/correction status** (includes Retraction Watch data) | Free | Use the "polite pool" with a `mailto` |
| **Unpaywall** | Best legal free copy for a DOI (`Read` button) | Free | `email` parameter |
| Google Scholar | **Not an in-app source** — no official API, terms forbid automated access | — | "Open in Google Scholar" button only (D29) |
| ClinicalTrials.gov | Link-out from trial numbers on papers (P1); searchable source parked (P4). Numbers from other registries open their own registry (ISRCTN, the EU register, DRKS), else WHO ICTRP ([trial numbers](#trial-numbers-d160-d164), D160, D164) | — | — |
| OpenFDA | Not searchable; save pages as user-added links (D23) | — | — |

All clients live in the core's `sources` module: rate-limited per source, retried with backoff, and cached in `api_cache` (my call: search results 1 h, as one search stores about 1.2 MB and SQLite never shrinks its file; record lookups 30 days, Unpaywall 7 days; D90).

### Trial numbers (D160, D164)

The core keeps every registry number PubMed's `DataBankList` names for a paper (20 registries, each number with its registry's name: ANZCTR, ChiCTR, CRiS, ClinicalTrials.gov, CTRI, DRKS, EudraCT, IRCT, ISRCTN, JapicCTI, JMACCT, JPRN, NTR, PACTR, ReBec, REPEC, RPCEC, SLCTR, TCTR, UMIN CTR), and finds in abstracts, beside NCT, the numbers with a prefix of their own: ISRCTN and 8 digits, ACTRN and 14, DRKS and 8, ChiCTR. An EudraCT number ("2004-000123-45") counts in an abstract only after the word "EudraCT", since its bare form is ambiguous. `trial_ids` stays a list of strings, and a chip reads its registry from the number's form:

| Registry | The chip opens | Its accessible description (a tooltip until D178) |
|---|---|---|
| NCT | `https://clinicaltrials.gov/study/<id>` | Open on ClinicalTrials.gov |
| ISRCTN | `https://www.isrctn.com/<id>` | Open on ISRCTN |
| EudraCT | `https://www.clinicaltrialsregister.eu/ctr-search/search?query=<id>` (the register's trial pages need a country code the number doesn't carry) | Search the EU Clinical Trials Register |
| DRKS | `https://drks.de/search/en/trial/<id>` | Open on DRKS |
| Any other | `https://trialsearch.who.int/Trial2.aspx?TrialID=<id>` | Open on the WHO trial registry platform |

## Search flow (F-01)

```mermaid
flowchart LR
  Q[Query] --> P[PubMed esearch+efetch]
  Q --> E[Europe PMC search]
  Q --> O[OpenAlex works search]
  P & E & O --> N[Normalize records]
  N --> M[Identity merge]
  M --> L[Derive evidence labels]
  L --> V[Mark in-vault items]
  V --> R[Stream results to UI]
```

- Fan-out in parallel; stream each source's results as they arrive; merge incrementally. First 25 per source, then "Load more", which asks each source for its next 25 (D146), until the list holds 200 papers: "That's the 200 best matches. Narrow your search to see others." (D178; the interface's cap, since the sources rank their best first).
- **Nothing moves under the pointer or the focus (D146).** The list keeps the order rows arrived in: the first source to answer fills it in its own ranking, and later sources' new papers join the end. A later source's copy of a listed paper (`identity::same` says Yes) merges into that row in place; a row on screen waits to grow until it's out of view or the pointer leaves it. Focus, the selection and an open preview stay put. This replaces D90's agreement ranking, which re-sorted the list on every answer.
- **Each source has 15 s, retries included** (D146; the coding side's call, where the design drew 10 s): past it, the source counts as failed and a late answer is dropped; its chip turns to the warning, and a failed source can be retried alone. Under reduced motion new rows enter at once.
- On save, the full record is fetched from every source that has it, so the paper's details and labels are as complete as possible; a "Refresh details" action repeats this on demand. The paper view names the sources still answering and drops each as it answers (D150), so the lookup reports each answer as it comes, as search does. The sources it asks can grow by one round: a lookup by DOI asks PubMed only once another source has returned the PMID, and a lookup by PMID asks Crossref and Unpaywall only once the DOI turns up (`Sources::details`): a source joins the line when its lookup starts and leaves when it answers (D153). A refresh where some sources fail keeps what arrived and names the failed ones; Retry asks only those (D150). Each answer writes only the fields it changed, all of them or none, so an edit you make while a lookup runs stays (D190).
- **Read's address** (D150, D153): Unpaywall's free copy, else the publisher's page from the DOI. With no DOI but a PMCID, the free copy is the paper on PubMed Central, read from the PMCID. Read appears once Unpaywall has answered, or when the lookup ends if Unpaywall failed or couldn't be asked; failing on the first save, it reads "Read at publisher", and a notice names Unpaywall with Retry.
- **A structured abstract keeps its parts** (D150): each part with its label, as PubMed (`Label`), Europe PMC (`<h4>`) and Crossref (JATS section titles) give them, beside the whole text that search and trial numbers read ([03](03-data-model.md#paper)).
- **Unpaywall's last answer is dated** (D150): the paper records when Unpaywall last answered for it, found or not, for "No free copy found · Unpaywall, checked <date>": `oa_checked_at` (D153). Without a DOI or a contact email Unpaywall isn't asked, and the date stays as it was; a paper without a DOI shows no line ([03](03-data-model.md#paper)).
- Papers already in the vault are marked, not hidden, and offer Open instead of Save (D146).
- **Recent searches** (D146): the last 8 queries, newest first, each with how many results it found and when. Kept on this device only, never in the op log or synced; remove one, or clear them all (Settings' "Clear search history" does it at once, with Undo in the toast, D236). Choosing one runs it again with the filters cleared.
- **Offline** (D145): searching waits for the internet; a waiting search runs again by itself when the connection returns. **Offline is checked, not assumed (D178):** Windows says "online" whenever the network is up, internet or not, so the `online` command (`Sources::online`) asks OpenAlex for one work's id at launch, when the window comes back to the front, and every 60 s. Any answer counts, an error status too; only no connection, or none within 5 s, is offline. Looking up one work is free, so the check costs none of OpenAlex's budget, and it's never cached. An older check never overrules a newer one.
- Source chips: All · PubMed · Europe PMC · OpenAlex. Each chip carries its source's state (D141): a spinner while it searches, its count when it answers, a warning mark when it fails or is out of reach. A polite live region says how many sources have answered ("2 of 3 sources answered"); there is no separate progress line. When they have all answered it says the merged count, the one the All chip shows ("67 papers from 3 sources"), and a line above the results explains the overlap ("67 papers · 8 found by more than one source", D178); the source chips keep their own counts (D160). Every count uses English grouping ("1,284"). Until the first source answers, three to five still skeleton rows hold the list.
- A source that fails gets a notice in place that names it and the sources whose results are shown, then the way out: "Couldn't reach Europe PMC. Results from PubMed and OpenAlex are below. Retry" (D141; "Couldn't reach <source>" and "Retry" everywhere, D159). The notice stays while it's true, with no ×.
- **Failures are told apart** (D159): a source that didn't answer (no connection, a timeout, a server error) is "Couldn't reach <source>"; a source that needs you to act gets a notice naming the fix: "OpenAlex didn't accept your key · Sources and keys", and the same for OpenAlex's spent daily budget (R-08) and a rejected Unpaywall email. The core keeps each failure's kind for this (D164). A rejected key, a spent budget and a rejected email need more than the status code (OpenAlex may answer a spent budget and its per-second limit alike), so each shows as "Couldn't reach <source>" until one real answer of each is recorded.
- **The contact email's form** is checked before it's saved, by the form and the core alike (`local::valid_email`, D178): one @, a name that doesn't start or end with a dot, a domain of dot-separated parts that ends in two or more letters, no spaces and no "..". Whether the address exists, no app can tell.
- Filters: year range, study type, species, peer-reviewed only, hide retracted. They apply to everything loaded (D146).

## Identity merge (D71)

Every record is normalized to one identity before display:

1. **DOI** (lowercased, `https://doi.org/` stripped)
2. else **PubMed ID**
3. else **PMC ID**
4. else **OpenAlex ID**
5. else **fuzzy match**: normalized title (lowercase, punctuation stripped) + year (±1) + first author surname, and no identifier of the same kind that differs (D90)

Records sharing any of 1–4 are the same paper; their fields are combined (prefer PubMed for MeSH/pub types, OpenAlex for topics/references, Europe PMC for preprint status, Crossref for retraction status). Records whose identifiers of one kind differ are different papers, whatever their titles: a preprint and its published version, a reprint in another journal. A lookup that answers with such a record (OpenAlex answers a preprint's DOI with the published version) is set aside, not merged (D90). A fuzzy match (5) is merged only in results display, never automatically inside the vault — on save, a likely duplicate prompts "Is this the same as …?", in a dialog that shows the two records side by side and marks what really differs: Cancel saves nothing, "Different: save it" saves the result as its own paper, "Same paper: join" joins the records (D142). That holds inside one result too: the results list shows a look-alike as the same paper but keeps its identifiers and fields apart, and saving that result asks first; only a yes joins them (D90).

`identity::same` gives a verdict only, never a reason or per-field results (D144). "Likely" always means the same title once case and punctuation are set aside, the same first author's surname, years at most one apart, and no identifier on both records, so the look-alike line's reason is always that one. The comparison dialog appears only for "likely": a shared identifier joins without asking.

The same identity rules dedupe **add by identifier** (F-03) against the vault.

## Evidence labels (D24, D25, F11)

Derived in the core's `labels` module; anything uncertain shows **unknown**, never a guess.

| Label | Derived from |
|---|---|
| Study type | PubMed publication types (e.g. Randomized Controlled Trial, Meta-Analysis, Systematic Review, Clinical Trial, Observational Study, Case Reports, Review); OpenAlex/Europe PMC type as fallback |
| Species | MeSH check tags *Humans* / *Animals* (both → mixed); *In Vitro Techniques* and related MeSH → in vitro when neither check tag is there (the check tags win, so a human cell-line study reads human; D90); otherwise unknown |
| Peer review | Preprint if from a preprint server (Europe PMC preprint source / OpenAlex type); peer-reviewed if published in a journal; else unknown |
| Year | Publication date |
| Retraction / correction | Crossref update relations (retraction, correction, expression of concern); PubMed "Retracted Publication" and its retraction / expression-of-concern / erratum links; Europe PMC's own links of those kinds, and withdrawn preprints (no field for them: their servers retitle them "WITHDRAWN", D90); OpenAlex's `is_retracted`, when it's true (finding 5.7, D178). "None" only when PubMed, Europe PMC or Crossref has the paper: OpenAlex's `false` can also mean it hasn't heard |
| Sample size | **n/a** unless the bring-your-own-model connector is enabled (P3); then extracted from the abstract and marked "extracted by model" |

Feed defaults (P3) are stricter (peer-reviewed only) than search (everything, labeled) (D24).

**What a paper keeps (D144):** the four labels as the sources give them, computed again on every Refresh details, and beside each your own value, if you set one, with when you set it. The label shown is yours when there is one; Refresh never touches it, and "Back to the sources' value" clears it. **A source that doesn't answer never clears a label (D190):** a lookup starts from the saved ones, and a retraction or correction goes only once every source that had the paper has described it again without one. Of retractions, a paper keeps only `label_retraction`, the strongest notice, with no date, link or source. The banner links to the publisher's page from the DOI; without a DOI, the paper's PubMed page, else its Europe PMC page; with none of those, no link. Keeping each notice (kind, date, link, source) waits for the retraction alerts below. The core doesn't record which source set a label, so one fixed line per kind of label explains it, at the top of the label's menu (D178; its hover until then). Choosing the sources' own value in that menu clears yours, like "Back to the sources' value" (D178).

**Retraction alerts (P3, F-32):** a background check, at most weekly per paper (my call), re-queries Crossref (DOI lookup) and PubMed for saved papers; a status change shows a banner on the paper and a note in the Inbox.

## Category suggestions (D31)

For a paper being processed:
1. Collect candidate signals: its OpenAlex topics (`suggest_categories` returns each with its subfield and field, D175), its MeSH major headings. Only papers OpenAlex found have topics.
2. If a **learned mapping** exists (topic or MeSH term → your category), suggest that category first, ranked by how often you've used the mapping. The picker shows up to 5 suggestions, learned ones first, then topics, best first, then MeSH headings; "Show N more" opens the rest (D175).
3. Otherwise show the raw topic/term names as new categories. A topic's is placed under your category named exactly (in any case) like its OpenAlex subfield, else its field; otherwise at the top level. MeSH headings start at the top level, since they come without a place in a tree. The form can change the placement (D175). If you already have a category of that name there, the suggestion adds that one, and a topic's name over 60 characters is cut to fit (D188).
4. Your choice updates the mapping table, which is counted from the choices themselves (D188). Nothing is assigned without your action.
5. An ignored suggestion is kept on the paper and not offered again there, unless you choose "Show 1 ignored"; adding it un-ignores it (D176, [03](03-data-model.md#ignored-suggestion-d176)).

## Vault search (F-10)

Your own papers, findings and leads, by your words and by meaning, in one list (D211, D223, D225):
- **By words:** an item matches when it has every word of the query. A paper's fields are its title, abstract, authors and year, and its findings' key results, takeaways and notes; a lead's is its claim. The words can be in different fields. SQLite's FTS5 matches them by their English stem ("sleeping" finds "sleeps", but not "slept"), without case or accents ("cafe" finds "Café", "υπνος" finds "ύπνος", D227). A word that matches nothing whole matches by its start (D227), since the search runs as you type ("insom"), even a start longer than the word's stem ("sorenes" of "soreness", stem "sore", D226).
- **By meaning:** the query, read by SPECTER2's ad-hoc query variant, against the fingerprints of papers, findings and leads ([08](08-ml.md)). A cosine of at least 0.76, the closest 20.
- **Order:** what has your words, then what only means the same. In the first group, the ranking by words (bm25) and by meaning are combined by their places (reciprocal rank fusion).
- **What a row says:** the first field with any of your words, in this order: title, takeaway, key result, note, abstract, authors, year; else "Similar meaning".
- In a category, only its papers (and its sub-categories'); leads stay out. Trash is never searched.

## Add by identifier (F-03)

Recognized inputs: bare DOI (`10.…`), `doi.org/…`, PMID (digits), `PMC…`, PubMed/Europe PMC/OpenAlex/publisher URLs containing a DOI. The full stop or comma a DOI was copied with is dropped, and so is what a publisher's link adds after it: `/full`, `.pdf`, and on bioRxiv and medRxiv the version and the view (`v1.full.pdf`) (D274). **Bare digits (D149):** in the Add by DOI or PMID popover they are a PMID; in the search box they search, and count as a PMID only after "PMID" ("PMID 23691095", "PMID:23691095") or inside a PubMed or Europe PMC link. For 5 to 8 bare digits (a PMID's length; a year has 4) the search box offers "Add PMID … instead". The lookup is `Sources::details`, as for a save: every source that can take the identifier at once, in rounds, so a PMID found by one source brings in PubMed and a DOI brings in Crossref and Unpaywall (D167; it replaces a fixed order that began with OpenAlex). No identifier → manual form, `details_verified = false`.

**Where identifiers are recognised (D147):** in the **Add by DOI or PMID** popover under Home's +, and in the search box in either scope, where a hint says "Looks like a DOI · Enter adds it to the Inbox" and Enter adds instead of searching. The outcomes:
- **found:** the paper goes to the Inbox, and the Inbox page opens with it at the top, selected ("Saved to the Inbox · Undo"; Undo moves it to Trash, D149);
- **already in your vault** (`same` says Yes): that paper opens where you are ("Already in your vault");
- **likely the same** as a paper you have: the comparison dialog (D142);
- **not found:** no source has it and none failed. The line names what was pasted ("No source has PMID 4123456. Check it, or add the paper by hand."; "this DOI" for a DOI, D178), **Add by hand** is the primary button, and editing the field and pressing Enter tries again (D159);
- **couldn't look it up:** no source found it and at least one failed (a timeout, a server error), so the identifier may be fine, since the failed one might have had it. All failed: "Couldn't reach the sources. Your DOI may be fine."; some failed and the rest found nothing: the failed ones are named, "Couldn't reach Europe PMC, and the other sources don't have this DOI. It may still be fine." (D164). Retry is the primary button, Add by hand beside it (D159);
- **a save that fails:** the row says "Couldn't save · Retry" (D159);
- **offline:** adding waits for the connection, and only the last one you asked for; typing something else gives it up (D190). Adding by hand still works.
- **new text while a lookup runs:** its answer leaves the box and the page as they are. A paper it saved is still said, with Undo (D274);
- **found, but a source failed:** the paper is saved, and its view names the source, with Retry, as after a save from the results (D153, D274).
- **a link that isn't a paper's** (Add link, since step 1.5): the popover says it holds no DOI or PMID and offers **New lead**, which keeps the link as the lead's first attachment. Nothing is fetched from its page (D202, D209).

**Adding by hand (D147):** the paper view in an edit mode on the Inbox page, reached from a failed lookup or from Home's + (D178). Its fields are Title (required), Authors, Journal, Year (four digits, from 1800 to next year, D178), DOI, URL and Abstract. A DOI no source found is filled in; a PMID or PMCID no source has is kept as the paper's identifier. On Save the paper is "Details unverified" (`details_verified = false`) with unknown labels, until a lookup confirms it. **A paper you have by its identifier isn't added twice (D274):** it opens instead ("Already in your vault"), or comes back from Trash; and an identifier another paper has can't be added to this one, in Edit details or in "Add a DOI or PMID" ("Another paper in your vault has this identifier."), which takes no OpenAlex ID. The URL goes to the paper's `url`, and typed authors ("Ferracioli-Oda E") are stored in the sources' order ("E Ferracioli-Oda"), so the first-author match reads the surname (D149). A lookup needs an identifier: a paper with a DOI or PMID is confirmed by "Look it up again"; one with neither, by adding one ("Add a DOI or PMID") or by joining it with a source's record when a search finds it (D149, D150). A lookup that finds the paper joins the records (D144).

## Privacy note (F23)
Search queries and paper lookups are sent to NCBI, EBI, OpenAlex, Crossref and Unpaywall. They see what you search, never your vault, findings or takeaways. While the app is open, the offline check asks OpenAlex for the same one work every minute (D178): it shows that BioVault is running, and nothing of yours. No other network traffic except LAN sync.

## Sources consulted for this blueprint
- Europe PMC overview (NAR 2024): https://academic.oup.com/nar/article/52/D1/D1668/7442539
- OpenAlex API keys & usage-based pricing (Feb 2026): https://groups.google.com/g/openalex-users/c/6kwRTtqUcnU · https://www.casrai.org/guides/openalex-api
- OpenAlex topics hierarchy: https://help.openalex.org/hc/en-us/articles/24736129405719-Topics
- NCBI E-utilities usage guidelines: https://www.ncbi.nlm.nih.gov/books/NBK25497/
- Crossref & Retraction Watch: https://crossref.org/documentation/retrieve-metadata/retraction-watch/
- Google Scholar API status: https://www.casrai.org/dictionary/term/google-scholar-api
