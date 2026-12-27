//! Your papers for LaTeX (BibTeX) and for reference managers (RIS): docs/12 §§ 3 and 4.

use std::collections::HashSet;

use crate::{
    find,
    labels::{PeerReview, Retraction},
    papers::Paper,
};

/// A paper, and the names of the categories it's in.
pub(super) type Reference = (Paper, Vec<String>);

pub(super) fn bibtex(papers: &[Reference]) -> String {
    let mut keys = HashSet::new();
    let entries = papers.iter().map(|(paper, categories)| {
        let r = &paper.record;
        let kind = match r.journal {
            Some(_) if paper.labels.peer_review != PeerReview::Preprint => "article",
            _ => "misc",
        };
        let authors: Vec<String> = (r.authors.iter())
            .map(|author| match name(&author.name) {
                // In braces, or an "and" in it would part it in two.
                Name::Group(group) => format!("{{{}}}", escaped(&group)),
                Name::Person { .. } => escaped(&listed(&author.name)),
            })
            .collect();
        let title = match line(&r.title) {
            title if title.is_empty() => title,
            title => format!("{{{}}}", escaped(&title)),
        };
        let text = |text: &Option<String>| text.as_deref().map(line).unwrap_or_default();
        // BibLaTeX and Zotero read these two as they are, so nothing in them is escaped. A brace
        // would end the field.
        let address = |a: &Option<String>| text(a).replace('{', "%7B").replace('}', "%7D");
        let fields = [
            ("title", title),
            ("author", authors.join(" and ")),
            ("journal", escaped(&text(&r.journal))),
            ("year", r.year.map(|y| y.to_string()).unwrap_or_default()),
            ("doi", address(&r.doi)),
            ("url", address(&r.url)),
            ("pmid", text(&r.pmid)),
            ("abstract", escaped(&line(&r.r#abstract))),
            ("keywords", escaped(&categories.join(", "))),
            ("note", retracted(paper).to_owned()),
        ];
        let fields: Vec<String> = (fields.iter())
            .filter(|(_, value)| !value.is_empty())
            .map(|(field, value)| format!("  {field:<7} = {{{value}}}"))
            .collect();
        let key = free_key(&mut keys, &key(paper));
        format!("@{kind}{{{key},\n{}\n}}\n", fields.join(",\n"))
    });
    entries.collect::<Vec<_>>().join("\n")
}

pub(super) fn ris(papers: &[Reference]) -> String {
    let records = papers.iter().map(|(paper, categories)| {
        let r = &paper.record;
        let mut lines = vec![(
            "TY",
            if r.journal.is_some() { "JOUR" } else { "GEN" }.to_owned(),
        )];
        let mut put = |tag, value: Option<String>| {
            let value = value.map(|v| line(&v)).filter(|v| !v.is_empty());
            lines.extend(value.map(|value| (tag, value)));
        };
        put("TI", Some(r.title.clone()));
        r.authors
            .iter()
            .for_each(|a| put("AU", Some(listed(&a.name))));
        put("JO", r.journal.clone());
        put("PY", r.year.map(|year| year.to_string()));
        put("DO", r.doi.clone());
        put("UR", r.url.clone());
        put("AN", r.pmid.clone());
        put("AB", Some(r.r#abstract.clone()));
        categories
            .iter()
            .for_each(|name| put("KW", Some(name.clone())));
        put("N1", Some(retracted(paper).to_owned()));
        lines.push(("ER", String::new()));
        let lines = lines
            .iter()
            .map(|(tag, value)| format!("{tag}  - {value}\r\n"));
        lines.collect::<String>()
    });
    records.collect::<Vec<_>>().join("\r\n")
}

/// A value on one line.
fn line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn retracted(paper: &Paper) -> &'static str {
    match paper.labels.retraction {
        Retraction::Retracted => "Retracted",
        Retraction::WithdrawnPreprint => "Withdrawn preprint",
        _ => "",
    }
}

/// What a title's first word is after, for a key.
const SMALL: [&str; 22] = [
    "a", "an", "the", "of", "in", "on", "for", "to", "from", "with", "without", "by", "at", "as",
    "into", "over", "under", "between", "among", "during", "after", "before",
];

/// "auld2017evidence": the first author's surname, the year and the title's first word that says
/// something, in plain ASCII.
fn key(paper: &Paper) -> String {
    let ascii = |text: &str| -> String {
        let plain = find::plain(text);
        plain.chars().filter(char::is_ascii_alphanumeric).collect()
    };
    let r = &paper.record;
    let surname = r.authors.first().map(|author| surname(&author.name));
    let words = r.title.split(|c: char| !c.is_alphanumeric()).map(ascii);
    let word = words
        .into_iter()
        .find(|w| !w.is_empty() && !SMALL.contains(&w.as_str()));
    let year = r.year.map(|year| year.to_string()).unwrap_or_default();
    let key = format!(
        "{}{year}{}",
        ascii(&surname.unwrap_or_default()),
        word.unwrap_or_default()
    );
    match key.is_empty() {
        true => "paper".into(),
        false => key,
    }
}

/// `key`, or with a letter after it: "auld2017evidenceb".
fn free_key(taken: &mut HashSet<String>, key: &str) -> String {
    let mut free = key.to_owned();
    let mut n = 1;
    while !taken.insert(free.clone()) {
        n += 1;
        free = match char::from_digit(n + 9, 36) {
            Some(letter) => format!("{key}{letter}"),
            None => format!("{key}{n}"),
        };
    }
    free
}

const PARTICLES: [&str; 14] = [
    "van", "von", "der", "den", "de", "da", "di", "du", "le", "la", "dos", "del", "ten", "ter",
];
const GROUP: [&str; 16] = [
    "group",
    "consortium",
    "collaboration",
    "investigators",
    "society",
    "committee",
    "network",
    "team",
    "association",
    "working",
    "study",
    "and",
    "of",
    "for",
    "on",
    "the",
];

/// A person's surname and the rest, as the interface tells them apart (`shortName` in
/// app/src/lib/format.ts), or a group's whole name.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Name<'a> {
    Person {
        surname: String,
        given: Vec<&'a str>,
    },
    Group(String),
}

pub(super) fn name(name: &str) -> Name<'_> {
    let words: Vec<&str> = name.split_whitespace().collect();
    let group = (name.split(|c: char| !c.is_alphanumeric()))
        .any(|word| GROUP.contains(&word.to_lowercase().as_str()));
    if !(2..=5).contains(&words.len()) || group {
        return Name::Group(words.join(" "));
    }
    let mut split = words.len() - 1;
    while split > 0 && PARTICLES.contains(&words[split - 1]) {
        split -= 1;
    }
    // "Franco De Crescenzo", but "Di Wang": a capitalised one needs a given name before it.
    while split > 1 && PARTICLES.contains(&words[split - 1].to_lowercase().as_str()) {
        split -= 1;
    }
    Name::Person {
        surname: words[split..].join(" "),
        given: words[..split].to_vec(),
    }
}

/// A person's surname, or a group's name.
pub(super) fn surname(whole: &str) -> String {
    match name(whole) {
        Name::Person { surname, .. } => surname,
        Name::Group(group) => group,
    }
}

/// "Auld, F.", as both formats write a person: initials apart ("EL": "E. L."), a full name whole.
fn listed(whole: &str) -> String {
    let (surname, given) = match name(whole) {
        Name::Person { surname, given } if !given.is_empty() => (surname, given),
        Name::Person { surname: name, .. } | Name::Group(name) => return name,
    };
    let given = given.iter().map(|word| {
        let bare = word.replace('.', "");
        let parts: Vec<&str> = bare.split('-').collect();
        let initials = |part: &&str| {
            (1..=3).contains(&part.chars().count()) && part.chars().all(char::is_uppercase)
        };
        if !parts.iter().all(initials) {
            return (*word).to_owned();
        }
        let apart = parts.iter().map(|part| {
            let letters = part.chars().map(|letter| format!("{letter}."));
            letters.collect::<Vec<_>>().join(" ")
        });
        apart.collect::<Vec<_>>().join("-")
    });
    format!("{surname}, {}", given.collect::<Vec<_>>().join(" "))
}

/// A BibTeX value.
fn escaped(text: &str) -> String {
    let mut value = String::new();
    for c in text.chars() {
        match c {
            '\\' => value.push_str("\\textbackslash{}"),
            '~' => value.push_str("\\textasciitilde{}"),
            '^' => value.push_str("\\textasciicircum{}"),
            // BibTeX counts a brace even after a backslash: each gets an unseen partner, as Zotero
            // writes it.
            '{' => value.push_str("\\{\\vphantom{\\}}"),
            '}' => value.push_str("\\vphantom{\\{}\\}"),
            '&' | '%' | '$' | '#' | '_' => value.extend(['\\', c]),
            _ => value.push(c),
        }
    }
    value
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use serde_json::json;

    use super::*;
    use crate::{export::tests::paper, vault::Vault};

    fn references(fields: &[serde_json::Value]) -> Vec<Reference> {
        let mut vault = Vault::open(Path::new(":memory:")).unwrap();
        let ids: Vec<_> = (fields.iter())
            .map(|fields| paper(&mut vault, fields.clone()))
            .collect();
        ids.into_iter()
            .map(|id| {
                (
                    vault.paper(id).unwrap(),
                    vec!["Circadian rhythm".into(), "Melatonin".into()],
                )
            })
            .collect()
    }

    fn auld() -> serde_json::Value {
        json!({
            "title": "Evidence for the efficacy of melatonin", "year": 2017,
            "authors": [{"name": "F Auld"}, {"name": "EL Maschauer"}],
            "journal": "Sleep Med Rev", "doi": "10.1016/j.smrv.2016.06.005", "pmid": "28648359",
            "abstract": "One.\nTwo & three.", "label_retraction": "retracted",
            "label_peer_review": "peer_reviewed"
        })
    }

    #[test]
    fn a_bibtex_entry() {
        assert_eq!(
            bibtex(&references(&[auld()])),
            "@article{auld2017evidence,
  title   = {{Evidence for the efficacy of melatonin}},
  author  = {Auld, F. and Maschauer, E. L.},
  journal = {Sleep Med Rev},
  year    = {2017},
  doi     = {10.1016/j.smrv.2016.06.005},
  pmid    = {28648359},
  abstract = {One. Two \\& three.},
  keywords = {Circadian rhythm, Melatonin},
  note    = {Retracted}
}
"
        );
    }

    #[test]
    fn an_entry_without_a_journal_or_not_reviewed_is_misc_and_keys_are_one_of_a_kind() {
        let title = "The effect of 50% {x} on Öder_sleep";
        let bare = json!({"title": title, "authors": [{"name": "Zoë Ångström"}], "year": 2020,
                          "url": "https://a.org/a_b?c=%20{d}"});
        let preprint = json!({"title": title, "authors": [{"name": "Zoë Ångström"}], "year": 2020,
                              "journal": "bioRxiv", "label_peer_review": "preprint",
                              "label_retraction": "withdrawn_preprint"});
        let all = bibtex(&references(&[
            bare,
            preprint.clone(),
            preprint,
            json!({"title": "睡眠"}),
        ]));
        let entries: Vec<&str> = all.split("\n\n").collect();
        assert!(
            entries[0].starts_with("@misc{angstrom2020effect,\n"),
            "{all}"
        );
        assert!(entries[1].starts_with("@misc{angstrom2020effectb,\n"));
        assert!(entries[2].starts_with("@misc{angstrom2020effectc,\n"));
        assert!(entries[3].starts_with("@misc{paper,\n"));
        assert!(entries[0].contains(
            "{{The effect of 50\\% \\{\\vphantom{\\}}x\\vphantom{\\{}\\} on Öder\\_sleep}}"
        ));
        assert!(entries[0].contains("author  = {Ångström, Zoë}"));
        // An address is read as it is, but a brace would end the field.
        assert!(entries[0].contains("url     = {https://a.org/a_b?c=%20%7Bd%7D}"));
        assert!(entries[1].contains("journal = {bioRxiv}"));
        assert!(entries[1].contains("note    = {Withdrawn preprint}"));
        assert_eq!(
            escaped(r"\~^&%$#_"),
            r"\textbackslash{}\textasciitilde{}\textasciicircum{}\&\%\$\#\_"
        );
    }

    /// BibTeX counts a brace even after a backslash: a lone one would swallow the papers after it.
    #[test]
    fn a_lone_brace_ends_with_its_field() {
        for text in ["a { b", "a } b", "} {", "{x}"] {
            let value = escaped(text);
            let mut open = 0;
            for c in value.chars() {
                open += i32::from(c == '{') - i32::from(c == '}');
                assert!(open >= 0, "{value}");
            }
            assert_eq!(open, 0, "{value}");
        }
    }

    #[test]
    fn a_ris_record() {
        let site = json!({"title": "A  page", "url": "https://a.org",
                          "authors": [{"name": "European Sleep Research Society"}]});
        assert_eq!(
            ris(&references(&[auld(), site])),
            "TY  - JOUR
TI  - Evidence for the efficacy of melatonin
AU  - Auld, F.
AU  - Maschauer, E. L.
JO  - Sleep Med Rev
PY  - 2017
DO  - 10.1016/j.smrv.2016.06.005
AN  - 28648359
AB  - One. Two & three.
KW  - Circadian rhythm
KW  - Melatonin
N1  - Retracted
ER  - 

TY  - GEN
TI  - A page
AU  - European Sleep Research Society
UR  - https://a.org
KW  - Circadian rhythm
KW  - Melatonin
ER  - 
"
            .replace('\n', "\r\n")
        );
    }

    /// The same names as `shortName`'s own test (app/src/lib/format.test.ts), and what each becomes.
    #[test]
    fn names_as_the_interface_reads_them() {
        for (whole, expected) in [
            ("Eduardo Ferracioli-Oda", "Ferracioli-Oda, Eduardo"),
            ("E Ferracioli-Oda", "Ferracioli-Oda, E."),
            ("EL Maschauer", "Maschauer, E. L."),
            ("J.-P. Sartre", "Sartre, J.-P."),
            ("H.J. Eysenck", "Eysenck, H. J."),
            ("Eus van Someren", "van Someren, Eus"),
            ("Franco De Crescenzo", "De Crescenzo, Franco"),
            ("Di Wang", "Wang, Di"),
            ("Madonna", "Madonna"),
            (
                "European Sleep Research Society",
                "European Sleep Research Society",
            ),
            ("  Working  Group ", "Working Group"),
        ] {
            assert_eq!(listed(whole), expected, "{whole}");
        }
        assert_eq!(name("Working Group"), Name::Group("Working Group".into()));
        assert!(
            bibtex(&references(&[
                json!({"title": "x", "authors": [{"name": "Sleep and Rhythm Group"}]})
            ]))
            .contains("author  = {{Sleep and Rhythm Group}}")
        );
    }
}
