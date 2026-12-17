//! Evidence labels (docs/06 § Evidence labels, D24, D25), derived from a merged record.
//! Anything uncertain is `unknown`, never a guess. The year label is the record's year; sample
//! size stays "n/a" until the bring-your-own-model connector (P3).

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::sources::{Notice, Record, Source};

/// `label!(Name { Variant = "column value", … })`: a label, its text as the `paper.label_*`
/// columns store it (docs/03) and as the interface receives it, and `Unknown` as the default.
/// Variants are listed in order of precedence: when several apply, the first one listed wins.
macro_rules! label {
    ($name:ident { $($variant:ident = $text:literal),* $(,)? }) => {
        #[derive(
            Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, Type,
        )]
        pub enum $name {
            $(#[serde(rename = $text)] $variant,)*
            #[default]
            #[serde(rename = "unknown")]
            Unknown,
        }

        impl $name {
            pub const ALL: &[$name] = &[$(Self::$variant,)* Self::Unknown];

            pub fn as_str(self) -> &'static str {
                match self {
                    $(Self::$variant => $text,)*
                    Self::Unknown => "unknown",
                }
            }

            /// The label a `paper.label_*` column holds; an unknown text reads as `Unknown`.
            pub fn from_column(text: &str) -> Self {
                Self::ALL.iter().copied().find(|l| l.as_str() == text).unwrap_or_default()
            }
        }
    };
}

label!(StudyType {
    MetaAnalysis = "meta_analysis",
    SystematicReview = "systematic_review",
    Rct = "rct",
    ClinicalTrial = "clinical_trial",
    Observational = "observational",
    CaseReport = "case_report",
    Review = "review",
    Other = "other",
    PreprintOther = "preprint_other",
});
label!(Species {
    Mixed = "mixed",
    InVitro = "in_vitro",
    Human = "human",
    Animal = "animal",
});
label!(PeerReview {
    PeerReviewed = "peer_reviewed",
    Preprint = "preprint",
});
label!(Retraction {
    Retracted = "retracted",
    WithdrawnPreprint = "withdrawn_preprint",
    ExpressionOfConcern = "expression_of_concern",
    Correction = "correction",
    Clear = "none",
});

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct Labels {
    pub study_type: StudyType,
    pub species: Species,
    pub peer_review: PeerReview,
    pub retraction: Retraction,
}

impl Labels {
    /// What these labels were derived from that a saved paper doesn't keep: whether it's a
    /// preprint, and its strongest notice. A lookup starts from them, so a source that doesn't
    /// answer never clears a label.
    pub fn evidence(self) -> (Option<bool>, Vec<Notice>) {
        let preprint = match self.peer_review {
            PeerReview::Preprint => Some(true),
            PeerReview::PeerReviewed => Some(false),
            PeerReview::Unknown => None,
        };
        let notice = match self.retraction {
            Retraction::Retracted => Some(Notice::Retracted),
            Retraction::WithdrawnPreprint => Some(Notice::Withdrawn),
            Retraction::ExpressionOfConcern => Some(Notice::ExpressionOfConcern),
            Retraction::Correction => Some(Notice::Corrected),
            Retraction::Clear | Retraction::Unknown => None,
        };
        (preprint, notice.into_iter().collect())
    }
}

pub fn derive(r: &Record) -> Labels {
    let peer_review = match r.preprint {
        Some(true) => PeerReview::Preprint,
        Some(false) => PeerReview::PeerReviewed,
        None => PeerReview::Unknown,
    };
    let study_type = match r.pub_types.iter().map(|t| study_type(t)).min() {
        None | Some(StudyType::Unknown) if peer_review == PeerReview::Preprint => {
            StudyType::PreprintOther
        }
        found => found.unwrap_or_default(),
    };
    Labels {
        study_type,
        species: species(r),
        peer_review,
        retraction: retraction(r, peer_review),
    }
}

/// One publication type: PubMed's names, Europe PMC's added JATS article types
/// (`systematic-review`, `review-article`) and OpenAlex's types (`review`, `letter`, …).
/// Generic types ("Journal Article", `research-article`, `article`) say nothing: unknown.
fn study_type(raw: &str) -> StudyType {
    use StudyType::*;
    let lower = raw.to_lowercase().replace('-', " ");
    let name = lower.strip_suffix(", veterinary").unwrap_or(&lower);
    match name {
        "meta analysis" | "network meta analysis" => MetaAnalysis,
        "systematic review" => SystematicReview,
        "randomized controlled trial" => Rct,
        "clinical trial"
        | "controlled clinical trial"
        | "pragmatic clinical trial"
        | "adaptive clinical trial" => ClinicalTrial,
        _ if name.starts_with("clinical trial, phase") => ClinicalTrial,
        "observational study" => Observational,
        "case reports" | "case report" => CaseReport,
        "review" | "review article" | "scoping review" => Review,
        "editorial"
        | "letter"
        | "comment"
        | "news"
        | "published erratum"
        | "erratum"
        | "correction"
        | "retraction of publication"
        | "retraction"
        | "guideline"
        | "practice guideline"
        | "clinical trial protocol"
        | "paratext" => Other,
        _ => Unknown,
    }
}

/// MeSH terms for work on cells or tissue outside an organism.
const IN_VITRO: [&str; 8] = [
    "In Vitro Techniques",
    "Cells, Cultured",
    "Cell Line",
    "Cell Line, Tumor",
    "Cell Culture Techniques",
    "Primary Cell Culture",
    "Organ Culture Techniques",
    "Organoids",
];

/// From MeSH check tags, which win: in vitro only when neither *Humans* nor *Animals* is tagged,
/// so a study on a human cell line reads human (Nikos's call, D90).
fn species(r: &Record) -> Species {
    let has = |name: &str| r.mesh_terms.iter().any(|m| m.name == name);
    match (
        has("Humans"),
        has("Animals"),
        IN_VITRO.iter().any(|t| has(t)),
    ) {
        (true, true, _) => Species::Mixed,
        (true, false, _) => Species::Human,
        (false, true, _) => Species::Animal,
        (false, false, true) => Species::InVitro,
        (false, false, false) => Species::Unknown,
    }
}

/// From the notices the sources report. "None" only when a source that reports them (PubMed,
/// Europe PMC, Crossref) has the paper; OpenAlex alone can say "retracted", never "none".
fn retraction(r: &Record, peer_review: PeerReview) -> Retraction {
    let found = r.notices.iter().map(|notice| match notice {
        Notice::Retracted => Retraction::Retracted,
        // A journal's "withdrawn" article is a retraction under another name.
        Notice::Withdrawn if peer_review == PeerReview::Preprint => Retraction::WithdrawnPreprint,
        Notice::Withdrawn => Retraction::Retracted,
        Notice::ExpressionOfConcern => Retraction::ExpressionOfConcern,
        Notice::Corrected => Retraction::Correction,
    });
    let checked = r
        .sources
        .iter()
        .any(|s| matches!(s, Source::PubMed | Source::EuropePmc | Source::Crossref));
    match found.min() {
        Some(label) => label,
        None if checked => Retraction::Clear,
        None => Retraction::Unknown,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sources::Mesh;

    fn types(pub_types: &[&str], preprint: Option<bool>) -> StudyType {
        let r = Record {
            pub_types: pub_types.iter().map(|t| t.to_string()).collect(),
            preprint,
            ..Record::default()
        };
        derive(&r).study_type
    }

    #[test]
    fn study_type_takes_the_strongest_design_listed() {
        use StudyType::*;
        let meta = [
            "Journal Article",
            "Review",
            "Systematic Review",
            "Meta-Analysis",
        ];
        assert_eq!(types(&meta, None), MetaAnalysis);
        assert_eq!(
            types(&["Clinical Trial", "Randomized Controlled Trial"], None),
            Rct
        );
        assert_eq!(types(&["Clinical Trial, Phase II"], None), ClinicalTrial);
        assert_eq!(
            types(&["systematic-review", "review-article"], None),
            SystematicReview
        );
        assert_eq!(
            types(&["Observational Study, Veterinary"], None),
            Observational
        );
        assert_eq!(types(&["review"], None), Review); // OpenAlex
        assert_eq!(types(&["Journal Article", "Scoping Review"], None), Review);
        assert_eq!(
            types(&["Clinical Trial Protocol", "Journal Article"], None),
            Other
        );
        assert_eq!(types(&["Journal Article"], Some(false)), Unknown);
        assert_eq!(types(&[], None), Unknown);
        assert_eq!(types(&["Preprint"], Some(true)), PreprintOther);
        assert_eq!(types(&["Review", "Preprint"], Some(true)), Review);
    }

    #[test]
    fn species_comes_from_check_tags() {
        let species = |terms: &[&str]| {
            let r = Record {
                mesh_terms: terms
                    .iter()
                    .map(|name| Mesh {
                        name: name.to_string(),
                        major: false,
                    })
                    .collect(),
                ..Record::default()
            };
            derive(&r).species
        };
        assert_eq!(species(&["Humans", "Melatonin"]), Species::Human);
        assert_eq!(species(&["Animals", "Mice"]), Species::Animal);
        assert_eq!(species(&["Humans", "Animals"]), Species::Mixed);
        assert_eq!(species(&["Humans", "Cell Line, Tumor"]), Species::Human);
        assert_eq!(species(&["Animals", "Cells, Cultured"]), Species::Animal);
        assert_eq!(species(&["Cells, Cultured", "Melatonin"]), Species::InVitro);
        assert_eq!(species(&["Melatonin"]), Species::Unknown);
    }

    #[test]
    fn retraction_says_none_only_when_a_source_could_know() {
        let label = |sources: Vec<Source>, notices: Vec<Notice>, preprint| {
            let r = Record {
                sources,
                notices,
                preprint,
                ..Record::default()
            };
            derive(&r).retraction
        };
        use Notice::*;
        let crossref = || vec![Source::Crossref];
        assert_eq!(
            label(crossref(), vec![Corrected, Retracted], None),
            Retraction::Retracted
        );
        assert_eq!(
            label(crossref(), vec![Corrected], None),
            Retraction::Correction
        );
        assert_eq!(
            label(crossref(), vec![Corrected, ExpressionOfConcern], None),
            Retraction::ExpressionOfConcern
        );
        assert_eq!(
            label(crossref(), vec![Withdrawn], Some(true)),
            Retraction::WithdrawnPreprint
        );
        assert_eq!(
            label(crossref(), vec![Withdrawn], Some(false)),
            Retraction::Retracted
        );
        assert_eq!(label(crossref(), vec![], None), Retraction::Clear);
        assert_eq!(
            label(vec![Source::OpenAlex], vec![], None),
            Retraction::Unknown
        );
        assert_eq!(
            label(vec![Source::OpenAlex], vec![Retracted], None),
            Retraction::Retracted
        );
        assert_eq!(label(vec![], vec![], None), Retraction::Unknown);
    }

    #[test]
    fn peer_review_follows_the_preprint_signal() {
        let label = |preprint| {
            derive(&Record {
                preprint,
                ..Record::default()
            })
            .peer_review
        };
        assert_eq!(label(Some(true)), PeerReview::Preprint);
        assert_eq!(label(Some(false)), PeerReview::PeerReviewed);
        assert_eq!(label(None), PeerReview::Unknown);
        assert_eq!(PeerReview::PeerReviewed.as_str(), "peer_reviewed");
        assert_eq!(Retraction::Clear.as_str(), "none");
    }
}
