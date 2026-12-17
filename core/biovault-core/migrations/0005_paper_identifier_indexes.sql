-- Schema version 5 (P1 step 1.4): a paper is looked up by its identifiers for every search result
-- ("in vault", D146) and before every save, so each of the four has an index.
CREATE INDEX paper_doi ON paper (doi);
CREATE INDEX paper_pmid ON paper (pmid);
CREATE INDEX paper_pmcid ON paper (pmcid);
CREATE INDEX paper_openalex ON paper (openalex_id);
