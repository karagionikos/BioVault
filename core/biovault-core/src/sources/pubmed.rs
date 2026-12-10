//! PubMed through NCBI's E-utilities: `esearch` finds the PMIDs in PubMed's own ranking, `efetch`
//! returns the records (XML only), with MeSH headings, publication types and correction notices.

use roxmltree::{Document, Node, ParsingOptions};
use serde_json::Value;

use super::{AbstractPart, Author, Mesh, Notice, PAGE, Record, Source, encode, orcid, trial_ids};
use crate::{Result, identity};

const BASE: &str = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";

/// The trial registries PubMed names in `DataBankList` (NLM's list): their numbers are kept, the
/// other data banks' (GenBank, GEO, …) aren't (D164).
const REGISTRIES: [&str; 20] = [
    "ANZCTR",
    "ChiCTR",
    "CRiS",
    "ClinicalTrials.gov",
    "CTRI",
    "DRKS",
    "EudraCT",
    "IRCT",
    "ISRCTN",
    "JapicCTI",
    "JMACCT",
    "JPRN",
    "NTR",
    "PACTR",
    "ReBec",
    "REPEC",
    "RPCEC",
    "SLCTR",
    "TCTR",
    "UMIN CTR",
];

/// A page of PubMed's ranking: the first from 0, then `start` = 25, 50, … (Load more).
pub(super) fn search_url(query: &str, start: usize) -> String {
    let from = if start > 0 {
        format!("&retstart={start}")
    } else {
        String::new()
    };
    format!(
        "{BASE}esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax={PAGE}{from}&term={}",
        encode(query)
    )
}

/// The PMIDs an `esearch` answer lists, in rank order, and how many papers match. NCBI reports
/// some failures inside a normal answer (`"ERROR": "Search Backend failed"`, HTTP 200): those are
/// errors here.
pub(super) fn ids(body: &str) -> Result<(Vec<String>, Option<u32>)> {
    let answer: Value = serde_json::from_str(body)?;
    let result = &answer["esearchresult"];
    if let Some(error) = result["ERROR"].as_str() {
        return Err(error.into());
    }
    let list = result["idlist"].as_array().ok_or("no id list")?;
    let ids = list
        .iter()
        .filter_map(|id| id.as_str().and_then(identity::pmid))
        .collect();
    Ok((ids, result["count"].as_str().and_then(|c| c.parse().ok())))
}

pub(super) fn fetch_url(pmids: &[String]) -> String {
    format!(
        "{BASE}efetch.fcgi?db=pubmed&retmode=xml&id={}",
        pmids.join(",")
    )
}

/// The articles of an `efetch` answer, in its order (the order of the PMIDs asked for). A failure
/// comes back as an `<eFetchResult><ERROR>` document, sometimes with HTTP 200.
pub(super) fn parse(xml: &str) -> Result<Vec<Record>> {
    // The answer declares PubMed's DTD; nothing in it is expanded.
    let options = ParsingOptions {
        allow_dtd: true,
        ..ParsingOptions::default()
    };
    let doc = Document::parse_with_options(xml, options)?;
    let root = doc.root_element();
    if !root.has_tag_name("PubmedArticleSet") {
        return Err(text(root).into());
    }
    Ok(root
        .children()
        .filter(|n| n.has_tag_name("PubmedArticle"))
        .map(article)
        .collect())
}

fn article(node: Node) -> Record {
    let citation = at(node, "MedlineCitation");
    let article = citation.and_then(|c| at(c, "Article"));
    let ids: Vec<Node> = each(at(node, "PubmedData/ArticleIdList"), "ArticleId").collect();
    let id = |kind: &str| {
        ids.iter()
            .find(|n| n.attribute("IdType") == Some(kind))
            .map(|n| text(*n))
    };
    let field = |path: &str| article.and_then(|a| at(a, path)).map(text);
    let list = |path: &str, name: &'static str| each(article.and_then(|a| at(a, path)), name);

    let pub_types: Vec<String> = list("PublicationTypeList", "PublicationType")
        .map(text)
        .collect();
    let mut notices: Vec<Notice> = each(
        citation.and_then(|c| at(c, "CommentsCorrectionsList")),
        "CommentsCorrections",
    )
    .filter_map(|c| match c.attribute("RefType")? {
        "RetractionIn" | "PartialRetractionIn" => Some(Notice::Retracted),
        "ExpressionOfConcernIn" => Some(Notice::ExpressionOfConcern),
        "ErratumIn" => Some(Notice::Corrected),
        _ => None,
    })
    .collect();
    if pub_types.iter().any(|t| t == "Retracted Publication") {
        notices.push(Notice::Retracted);
    }

    let parts: Vec<AbstractPart> = list("Abstract", "AbstractText")
        .map(|part| AbstractPart {
            label: part.attribute("Label").map(str::to_owned),
            text: text(part),
        })
        .collect();
    let r#abstract = parts
        .iter()
        .map(|part| match &part.label {
            Some(label) => format!("{label}: {}", part.text),
            None => part.text.clone(),
        })
        .collect::<Vec<_>>()
        .join("\n");
    // An unlabelled part stays unlabelled, whatever it starts with; with no label at all, the
    // abstract isn't structured.
    let abstract_parts = if parts.iter().any(|p| p.label.is_some()) {
        parts
    } else {
        Vec::new()
    };
    let mut trials = trial_ids(&r#abstract);
    for bank in list("DataBankList", "DataBank") {
        let name = at(bank, "DataBankName").map(text).unwrap_or_default();
        if REGISTRIES.contains(&name.as_str()) {
            trials.extend(each(at(bank, "AccessionNumberList"), "AccessionNumber").map(text));
        }
    }

    let authors = list("AuthorList", "Author")
        .map(|a| {
            let part = |name: &str| at(a, name).map(text).unwrap_or_default();
            let name = match at(a, "CollectiveName") {
                Some(group) => text(group),
                None => format!("{} {}", part("ForeName"), part("LastName")),
            };
            let orcid = each(Some(a), "Identifier")
                .find(|i| i.attribute("Source") == Some("ORCID"))
                .and_then(|i| orcid(&text(i)));
            Author {
                name: name.trim().to_owned(),
                orcid,
            }
        })
        .collect();

    let mesh_terms = each(
        citation.and_then(|c| at(c, "MeshHeadingList")),
        "MeshHeading",
    )
    .filter_map(|heading| {
        let descriptor = at(heading, "DescriptorName")?;
        let major = heading
            .children()
            .any(|n| n.is_element() && n.attribute("MajorTopicYN") == Some("Y"));
        Some(Mesh {
            name: text(descriptor),
            major,
        })
    })
    .collect();

    let pub_date = || {
        let date = article.and_then(|a| at(a, "ArticleDate"))?;
        let part = |name: &str| at(date, name).map(text);
        Some(format!(
            "{}-{}-{}",
            part("Year")?,
            part("Month")?,
            part("Day")?
        ))
    };
    // A year, or a free-text MedlineDate such as "1998 Winter" that starts with one.
    let year = field("Journal/JournalIssue/PubDate/Year")
        .or_else(|| field("Journal/JournalIssue/PubDate/MedlineDate"))
        .and_then(|y| y.get(..4)?.parse().ok());

    Record {
        sources: vec![Source::PubMed],
        doi: id("doi").and_then(|d| identity::doi(&d)),
        pmid: citation
            .and_then(|c| at(c, "PMID"))
            .and_then(|p| identity::pmid(&text(p))),
        pmcid: id("pmc").and_then(|p| identity::pmcid(&p)),
        title: field("ArticleTitle").unwrap_or_default(),
        r#abstract,
        abstract_parts,
        authors,
        journal: field("Journal/Title"),
        year,
        pub_date: pub_date(),
        preprint: Some(pub_types.iter().any(|t| t == "Preprint")),
        pub_types,
        mesh_terms,
        trial_ids: trials,
        notices,
        ..Record::default()
    }
}

/// The element at `path` (child names separated by `/`) below `node`.
fn at<'a, 'i>(node: Node<'a, 'i>, path: &str) -> Option<Node<'a, 'i>> {
    path.split('/')
        .try_fold(node, |n, name| n.children().find(|c| c.has_tag_name(name)))
}

/// The children of `parent` named `name`.
fn each<'a, 'i>(
    parent: Option<Node<'a, 'i>>,
    name: &'static str,
) -> impl Iterator<Item = Node<'a, 'i>> {
    parent
        .into_iter()
        .flat_map(move |p| p.children().filter(move |c| c.has_tag_name(name)))
}

/// All the text inside `node`, markup such as `<i>` dropped.
fn text(node: Node) -> String {
    let text: String = node
        .descendants()
        .filter(|n| n.is_text())
        .filter_map(|n| n.text())
        .collect();
    text.trim().to_owned()
}
