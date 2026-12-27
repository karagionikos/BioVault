//! Your papers and leads as notes for Obsidian (docs/12 § 2): one file each, linked to each other.

use std::{
    collections::{HashMap, HashSet},
    fs,
    path::Path,
};

use rusqlite::Connection;
use uuid::Uuid;

use super::{Job, papers, references};
use crate::{
    Result,
    attachments::{self, Attachment, AttachmentKind},
    categories::{self, CategoryNode},
    db::id_at,
    findings::{self, Block, BlockKind, Finding},
    labels::{PeerReview, Retraction, Species, StudyType},
    leads::{Lead, LeadState},
    links::{self, LinkType},
    papers::{Paper, Status},
    vault::Vault,
};

/// The longest name before its extension, in characters.
const NAME: usize = 80;

/// Every note, ready to write.
pub(super) struct Notes {
    papers: Vec<Note>,
    leads: Vec<Note>,
}

struct Note {
    /// Without ".md".
    name: String,
    text: String,
    /// The images it shows: each one's name here, and its hash and file in the vault.
    images: Vec<Image>,
}

#[derive(Clone)]
struct Image {
    name: String,
    hash: String,
    file: String,
}

pub(super) fn notes(vault: &Vault) -> Result<Notes> {
    let conn = &vault.conn;
    // Every name first, since a note names the ones it links to.
    let mut names = Names::default();
    let mut at = HashMap::new();
    let mut papers_found = Vec::new();
    for paper in papers(conn)? {
        let r = &paper.record;
        let surname = r
            .authors
            .first()
            .map(|author| references::surname(&author.name));
        let year = r.year.map(|year| year.to_string());
        let parts = [surname, year, Some(r.title.clone())];
        let parts: Vec<String> = parts.into_iter().flatten().collect();
        let name = names.free(&parts.join(" "), "");
        let mut findings = Vec::new();
        for (i, (id, _)) in findings::findings_of(conn, paper.id, None)?
            .iter()
            .enumerate()
        {
            at.insert(*id, format!("{name}#Finding {}", i + 1));
            findings.push(findings::finding(conn, *id)?);
        }
        at.insert(paper.id, name.clone());
        papers_found.push((name, paper, findings));
    }
    let mut leads_found = Vec::new();
    let mut stmt = conn.prepare("SELECT id FROM lead WHERE deleted_at IS NULL ORDER BY id")?;
    let ids = stmt.query_map([], |row| id_at(row, 0))?;
    for id in ids
        .collect::<rusqlite::Result<Vec<_>>>()?
        .into_iter()
        .flatten()
    {
        let lead = vault.lead(id)?;
        let name = names.free(&format!("Lead - {}", lead.text), "");
        at.insert(id, name.clone());
        leads_found.push((name, lead));
    }

    let mut links: HashMap<Uuid, Vec<(LinkType, bool, String)>> = HashMap::new();
    for link in links::all(conn)?.iter().rev() {
        // Only between what is here: nothing in Trash.
        let (Some(from), Some(to)) = (at.get(&link.from.id), at.get(&link.to.id)) else {
            continue;
        };
        for (here, there, out) in [(link.from.id, to, true), (link.to.id, from, false)] {
            let line = match link.note.trim() {
                "" => format!("{} [[{there}]]", says(link.kind, out)),
                note => format!("{} [[{there}]]: {}", says(link.kind, out), after(note)),
            };
            links.entry(here).or_default().push((link.kind, out, line));
        }
    }
    for of in links.values_mut() {
        of.sort_by_key(|(kind, out, _)| (*kind as u8, !out));
    }
    let mut writer = Writer {
        conn,
        names,
        links: (links.into_iter())
            .map(|(id, of)| {
                let lines: Vec<String> = of.iter().map(|(_, _, line)| item("", line)).collect();
                (id, lines.join("\n"))
            })
            .collect(),
        tags: tags(vault.categories()?),
        images: HashMap::new(),
    };
    let papers = (papers_found.into_iter())
        .map(|(name, paper, findings)| writer.paper(name, &paper, &findings))
        .collect::<Result<_>>()?;
    let leads = (leads_found.into_iter())
        .map(|(name, lead)| writer.lead(name, &lead))
        .collect::<Result<_>>()?;
    Ok(Notes { papers, leads })
}

/// A link's type from one end, as a sentence goes on.
fn says(kind: LinkType, out: bool) -> &'static str {
    match (kind, out) {
        (LinkType::Supports, false) => "Supported by",
        (LinkType::Extends, false) => "Extended by",
        (LinkType::SameMechanism, _) => "Same mechanism as",
        (LinkType::Related, _) => "Related to",
        (kind, _) => kind.name(),
    }
}

/// What the notes are made of.
struct Writer<'a> {
    conn: &'a Connection,
    names: Names,
    /// Each node's links, as a list.
    links: HashMap<Uuid, String>,
    /// Each category's tag.
    tags: HashMap<Uuid, String>,
    /// The images named so far, by hash.
    images: HashMap<String, Image>,
}

impl Writer<'_> {
    fn paper(&mut self, name: String, paper: &Paper, findings: &[Finding]) -> Result<Note> {
        let r = &paper.record;
        let labels = paper.labels;
        let mut images = Vec::new();
        let mut top = Properties::default();
        top.set("title", Some(&r.title));
        top.list(
            "authors",
            r.authors.iter().map(|author| author.name.as_str()),
        );
        top.set("journal", r.journal.as_ref());
        top.0.extend(r.year.map(|year| format!("year: {year}\n")));
        top.set("doi", r.doi.as_ref());
        top.set("pmid", r.pmid.as_ref());
        top.set("pmcid", r.pmcid.as_ref());
        top.set("openalex", r.openalex_id.as_ref());
        top.set("url", r.url.as_ref());
        let status = match paper.status {
            Status::Inbox => "inbox",
            Status::Processed => "processed",
        };
        top.set("status", Some(status));
        top.set("study_type", Some(study_type(labels.study_type)));
        top.set("species", Some(species(labels.species)));
        let reviewed = match labels.peer_review {
            PeerReview::PeerReviewed => Some("true"),
            PeerReview::Preprint => Some("false"),
            PeerReview::Unknown => None,
        };
        top.0
            .extend(reviewed.map(|yes| format!("peer_reviewed: {yes}\n")));
        let notice = notice(labels.retraction);
        top.set("retraction", notice);
        top.list("trials", r.trial_ids.iter().map(String::as_str));
        let saved = day(self.conn, paper.saved_at)?;
        top.0.push(format!("saved: {saved}\n"));
        let categories = categories::of_paper(self.conn, paper.id)?;
        let tags = categories.iter().filter_map(|id| self.tags.get(id));
        top.list("tags", tags.map(String::as_str));

        let mut parts = Vec::new();
        parts.extend(notice.map(|words| format!("> [!warning] {words}")));
        for (i, finding) in findings.iter().enumerate() {
            let mut inside = blocks(finding);
            let links = self.links.get(&finding.id);
            inside.extend(links.map(|links| format!("Links:\n{links}")));
            inside.extend(self.attachments(finding.id, &mut images)?);
            parts.push(format!("## Finding {}\n{}", i + 1, inside.join("\n\n")));
        }
        self.ends_with(paper.id, &mut parts, &mut images)?;
        let texts: Vec<String> = match r.abstract_parts.is_empty() {
            true => vec![escaped(&r.r#abstract)],
            false => (r.abstract_parts.iter())
                .map(|part| match &part.label {
                    Some(label) => format!("**{}:** {}", sentence_case(label), after(&part.text)),
                    None => escaped(&part.text),
                })
                .collect(),
        };
        if !r.r#abstract.trim().is_empty() {
            parts.push(format!("## Abstract\n{}", texts.join("\n\n")));
        }
        let title = r.title.split_whitespace().collect::<Vec<_>>().join(" ");
        let parts = parts.iter().map(|part| format!("\n{part}\n"));
        let text = format!(
            "---\n{}---\n# {title}\n{}",
            top.0.concat(),
            parts.collect::<String>()
        );
        Ok(Note { name, text, images })
    }

    fn lead(&mut self, name: String, lead: &Lead) -> Result<Note> {
        let mut images = Vec::new();
        let mut top = Properties::default();
        let status = match lead.state {
            LeadState::Open => "open",
            LeadState::Resolved => "resolved",
        };
        top.set("status", Some(status));
        if let Some(at) = lead.resolved_at {
            let resolved = day(self.conn, at)?;
            top.0.push(format!("resolved: {resolved}\n"));
        }
        let mut parts = vec![escaped(&lead.text)];
        self.ends_with(lead.id, &mut parts, &mut images)?;
        let text = format!("---\n{}---\n{}\n", top.0.concat(), parts.join("\n\n"));
        Ok(Note { name, text, images })
    }

    /// A paper's or a lead's own links and attachments.
    fn ends_with(
        &mut self,
        id: Uuid,
        parts: &mut Vec<String>,
        images: &mut Vec<Image>,
    ) -> Result<()> {
        parts.extend((self.links.get(&id)).map(|links| format!("## Links\n{links}")));
        let attached = self.attachments(id, images)?;
        if !attached.is_empty() {
            parts.push(format!("## Attachments\n{}", attached.join("\n\n")));
        }
        Ok(())
    }

    fn attachments(&mut self, node: Uuid, images: &mut Vec<Image>) -> Result<Vec<String>> {
        let mut all = Vec::new();
        for attached in attachments::of(self.conn, node)? {
            let what = match (attached.kind, &attached.url) {
                (AttachmentKind::Image, _) => {
                    let image = self.image(&attached)?;
                    let embed = embed(&image.name);
                    images.push(image);
                    embed
                }
                (AttachmentKind::Link, url) => {
                    let url = url.as_deref().unwrap_or_default();
                    let site = attachments::site(url).unwrap_or_else(|| url.to_owned());
                    let via = if attached.found_via { "Found via " } else { "" };
                    // A bracket would end the link.
                    let url = url.replace('(', "%28").replace(')', "%29");
                    format!("{via}[{site}]({url})")
                }
            };
            all.push(match attached.caption.trim() {
                "" => what,
                caption => format!("{what}\n{}", escaped(caption)),
            });
        }
        Ok(all)
    }

    /// An image by its own name, or "Image"; the same image twice is one file.
    fn image(&mut self, attached: &Attachment) -> Result<Image> {
        let hash = attachments::blob(self.conn, attached.id)?;
        if let Some(image) = self.images.get(&hash) {
            return Ok(image.clone());
        }
        let file = attachments::file_name(&hash, &attached.mime)?;
        let extension = &file[hash.len()..];
        let (stem, own) = match attached.name.rfind('.') {
            Some(dot) => attached.name.split_at(dot),
            None => (attached.name.as_str(), ""),
        };
        let same = own.eq_ignore_ascii_case(extension) || own.eq_ignore_ascii_case(".jpeg");
        let name = match (stem.trim(), same) {
            ("", _) => self.names.free("Image", extension),
            (stem, true) => self.names.free(stem, own),
            (_, false) => self.names.free(&attached.name, extension),
        };
        let image = Image { name, hash, file };
        self.images.insert(image.hash.clone(), image.clone());
        Ok(image)
    }
}

/// A finding's own words: its key result, your takeaway set apart, and its notes as a list.
fn blocks(finding: &Finding) -> Vec<String> {
    let mut all = Vec::new();
    let text = |block: &Block| block.text.trim_matches(['\r', '\n']).to_owned();
    let of = |kind| {
        let blocks = finding.blocks.iter().filter(move |b| b.kind == kind);
        blocks.filter(|b| !b.text.trim().is_empty())
    };
    all.extend(of(BlockKind::KeyResult).map(|b| format!("Key result: {}", after(&text(b)))));
    all.extend(of(BlockKind::Takeaway).map(|block| {
        let quoted = escaped(&text(block));
        let lines = quoted
            .lines()
            .map(|line| format!("> {line}").trim_end().to_owned());
        format!(
            "> [!quote] My takeaway\n{}",
            lines.collect::<Vec<_>>().join("\n")
        )
    }));
    let notes: Vec<String> = of(BlockKind::Note)
        .map(|note| {
            let indent = if note.parent.is_some() { "  " } else { "" };
            item(indent, &escaped(&text(note)))
        })
        .collect();
    if !notes.is_empty() {
        all.push(notes.join("\n"));
    }
    all
}

/// One item of a list, its later lines under its first.
fn item(indent: &str, text: &str) -> String {
    let lines = text.lines().enumerate().map(|(i, line)| match (i, line) {
        (0, line) => format!("{indent}- {line}"),
        (_, "") => String::new(),
        (_, line) => format!("{indent}  {line}"),
    });
    lines.collect::<Vec<_>>().join("\n")
}

fn embed(image: &str) -> String {
    format!("![[{image}]]")
}

/// A note's properties, a line or a list each. An empty one is left out.
#[derive(Default)]
struct Properties(Vec<String>);

impl Properties {
    fn set(&mut self, name: &str, value: Option<impl AsRef<str>>) {
        let value = value.map(|value| yaml(value.as_ref()));
        let value = value.filter(|value| value != "\"\"");
        self.0
            .extend(value.map(|value| format!("{name}: {value}\n")));
    }

    fn list<'a>(&mut self, name: &str, values: impl Iterator<Item = &'a str>) {
        let lines: String = values
            .map(|value| format!("  - {}\n", yaml(value)))
            .collect();
        if !lines.is_empty() {
            self.0.push(format!("{name}:\n{lines}"));
        }
    }
}

/// A date by this computer's clock: "2026-12-23".
fn day(conn: &Connection, ms: f64) -> Result<String> {
    let sql = "SELECT date(?1 / 1000, 'unixepoch', 'localtime')";
    Ok(conn
        .prepare_cached(sql)?
        .query_row([ms], |row| row.get(0))?)
}

// The labels in the interface's words (app/src/lib/format.ts), but for one that isn't known.

fn study_type(label: StudyType) -> &'static str {
    match label {
        StudyType::Rct => "Randomized trial",
        StudyType::MetaAnalysis => "Meta-analysis",
        StudyType::SystematicReview => "Systematic review",
        StudyType::ClinicalTrial => "Clinical trial",
        StudyType::Observational => "Observational study",
        StudyType::CaseReport => "Case report",
        StudyType::Review => "Review",
        StudyType::PreprintOther => "Preprint or other",
        StudyType::Other => "Other study type",
        StudyType::Unknown => "Unknown",
    }
}

fn species(label: Species) -> &'static str {
    match label {
        Species::Human => "Human",
        Species::Animal => "Animal",
        Species::InVitro => "In vitro",
        Species::Mixed => "Human and other",
        Species::Unknown => "Unknown",
    }
}

fn notice(label: Retraction) -> Option<&'static str> {
    match label {
        Retraction::Retracted => Some("Retracted"),
        Retraction::WithdrawnPreprint => Some("Withdrawn preprint"),
        Retraction::ExpressionOfConcern => Some("Expression of concern"),
        Retraction::Correction => Some("Correction issued"),
        Retraction::Clear | Retraction::Unknown => None,
    }
}

/// "STUDY OBJECTIVES": "Study objectives", as the interface has it.
fn sentence_case(label: &str) -> String {
    let label = label.trim().trim_end_matches(':');
    if label != label.to_uppercase() {
        return label.to_owned();
    }
    let mut letters = label.chars();
    let first = letters.next().map(String::from).unwrap_or_default();
    first + &letters.as_str().to_lowercase()
}

impl Notes {
    /// Writes them into the folder `to`, which is new: how many images the vault has lost.
    pub fn write(&self, files: &Path, to: &Path, job: &mut Job) -> Result<usize> {
        let folder = |name: &str| -> Result<_> {
            let folder = to.join(name);
            fs::create_dir(&folder)?;
            Ok(folder)
        };
        let (papers, leads, images) = (folder("Papers")?, folder("Leads")?, folder("Images")?);
        let total = self.papers.len() as f64;
        // Whether each image could be kept.
        let mut kept: HashMap<&str, bool> = HashMap::new();
        let all = self.papers.iter().map(|note| (&papers, note));
        for (i, (folder, note)) in all
            .chain(self.leads.iter().map(|n| (&leads, n)))
            .enumerate()
        {
            job.step((i as f64).min(total), total)?;
            let mut text = note.text.clone();
            for image in &note.images {
                let there = match kept.get(image.name.as_str()) {
                    Some(there) => *there,
                    None => {
                        let data = fs::read(files.join(&image.file)).ok();
                        let data = data.filter(|data| attachments::hash(data) == image.hash);
                        if let Some(data) = &data {
                            fs::write(images.join(&image.name), data)?;
                        }
                        kept.insert(&image.name, data.is_some());
                        data.is_some()
                    }
                };
                if !there {
                    let lost = format!("{} (missing from the vault)", image.name);
                    text = text.replace(&embed(&image.name), &lost);
                }
            }
            fs::write(folder.join(format!("{}.md", note.name)), text)?;
        }
        job.step(total, total)?;
        Ok(kept.values().filter(|there| !**there).count())
    }
}

/// `text` as a file's name (docs/12, File names), at most `most` characters, cut at a word.
fn clean(text: &str, most: usize) -> String {
    let kept = |c: &char| !"\\/:*?\"<>|#^[]".contains(*c) && (!c.is_control() || c.is_whitespace());
    let text = text.chars().filter(kept).collect::<String>();
    let text = text.replace("%%", "");
    let mut name = String::new();
    for word in text.split_whitespace() {
        if name.is_empty() {
            name = word.chars().take(most).collect();
        } else if name.chars().count() + 1 + word.chars().count() <= most {
            name = format!("{name} {word}");
        } else {
            break;
        }
    }
    let name = name.trim_matches(['.', ' ']);
    let (stem, rest) = name.split_at(name.find('.').unwrap_or(name.len()));
    let numbered = |of: &str| {
        let number = stem.get(..3).filter(|start| start.eq_ignore_ascii_case(of));
        number.is_some()
            && matches!(&stem[3..], n if n.len() == 1 && n != "0" && n.parse::<u8>().is_ok())
    };
    let ours = ["con", "prn", "aux", "nul"]
        .iter()
        .any(|name| stem.eq_ignore_ascii_case(name));
    match ours || numbered("com") || numbered("lpt") {
        true => format!("{stem}_{rest}"), // Windows keeps these names for itself
        false => name.to_owned(),
    }
}

/// Each category's tag, nested as it is. Two that come out the same under one parent: "-2" on the
/// second, by name.
fn tags(mut all: Vec<CategoryNode>) -> HashMap<Uuid, String> {
    all.sort_by(|a, b| (&a.name, a.id).cmp(&(&b.name, b.id)));
    let mut tags: HashMap<Uuid, String> = HashMap::new();
    let mut parents = vec![None];
    while let Some(parent) = parents.pop() {
        let mut taken = HashSet::new();
        for category in all.iter().filter(|category| category.parent == parent) {
            let slug = slug(&category.name);
            let mut own = slug.clone();
            let mut n = 1;
            while !taken.insert(own.clone()) {
                n += 1;
                own = format!("{slug}-{n}");
            }
            let tag = match parent {
                Some(parent) => format!("{}/{own}", tags[&parent]),
                None => own,
            };
            tags.insert(category.id, tag);
            parents.push(Some(category.id));
        }
    }
    tags
}

/// A category's own part of its tag.
fn slug(name: &str) -> String {
    let mut slug = String::new();
    for c in name.to_lowercase().chars() {
        if c.is_alphanumeric() || c == '_' {
            slug.push(c);
        } else if (c.is_whitespace() || "-/".contains(c))
            && !slug.is_empty()
            && !slug.ends_with('-')
        {
            slug.push('-');
        }
    }
    let slug = slug.trim_end_matches('-');
    match slug.chars().all(char::is_numeric) {
        true => format!("_{slug}"), // Obsidian refuses a tag of numbers alone
        false => slug.to_owned(),
    }
}

/// A YAML value, quoted when it could be read as something else.
fn yaml(text: &str) -> String {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let words = ["true", "false", "yes", "no", "on", "off", "y", "n", "null"];
    let plain = text.starts_with(char::is_alphanumeric)
        && (text.chars()).all(|c| c.is_alphanumeric() || " -_./,()+&'".contains(c))
        && !words.contains(&text.to_lowercase().as_str())
        // A number or a date; a DOI isn't one.
        && (!text.starts_with(char::is_numeric) || text.contains('/'));
    match plain {
        true => text,
        false => serde_json::Value::from(text).to_string(),
    }
}

/// Your text as you typed it: only a line that would start a heading, a list or a quote by accident
/// is escaped.
fn escaped(text: &str) -> String {
    text.trim_end()
        .lines()
        .map(escaped_line)
        .collect::<Vec<_>>()
        .join("\n")
}

/// The same for a text that goes on from words before it: its first line starts nothing.
fn after(text: &str) -> String {
    match text.split_once('\n') {
        Some((first, rest)) => format!("{}\n{}", first.trim_end(), escaped(rest)),
        None => text.to_owned(),
    }
}

fn escaped_line(line: &str) -> String {
    let (indent, text) = line.split_at(line.len() - line.trim_start().len());
    // A mark starts something only with a space or nothing after it.
    let alone = |rest: &str| rest.is_empty() || rest.starts_with([' ', '\t']);
    let run = |of: fn(char) -> bool| text.len() - text.trim_start_matches(of).len();
    let hashes = run(|c| c == '#');
    let digits = run(|c| c.is_ascii_digit());
    // A line of these alone makes the one above it a heading.
    let under = |c: char| !text.is_empty() && text.trim_end().trim_start_matches(c).is_empty();
    let starts = (1..=6).contains(&hashes) && alone(&text[hashes..])
        || text.starts_with('>')
        || text.starts_with(['-', '*', '+']) && alone(&text[1..])
        || under('-')
        || under('=');
    let numbered = (1..=9).contains(&digits)
        && text[digits..].starts_with(['.', ')'])
        && alone(&text[digits + 1..]);
    match (starts, numbered) {
        (true, _) => format!("{indent}\\{text}"),
        (_, true) => format!("{indent}{}\\{}", &text[..digits], &text[digits..]),
        _ => line.to_owned(),
    }
}

/// The names taken so far, in lower case.
#[derive(Default)]
struct Names(HashSet<String>);

impl Names {
    /// `text` as a file's name that is free, " (2)" and on if it has to be.
    fn free(&mut self, text: &str, extension: &str) -> String {
        let base = match clean(text, NAME) {
            name if name.is_empty() => "Untitled".into(),
            name => name,
        };
        let mut name = format!("{base}{extension}");
        let mut n = 1;
        while !self.0.insert(name.to_lowercase()) {
            n += 1;
            let number = format!(" ({n})");
            let base = clean(&base, NAME - number.len());
            name = format!("{base}{number}{extension}");
        }
        name
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::{
        export::tests::{Dir, PNG, fill, node, paper},
        links::{LinkType, NodeKind},
        oplog::Kind,
        papers::LabelKind,
    };

    fn note<'a>(notes: &'a [Note], start: &str) -> &'a Note {
        let found = notes.iter().find(|note| note.name.starts_with(start));
        found.unwrap_or_else(|| panic!("no note {start}"))
    }

    #[test]
    fn a_papers_note() {
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        fill(&mut vault);
        let notes = notes(&vault).unwrap();
        let names: Vec<&str> = notes.papers.iter().map(|n| n.name.as_str()).collect();
        assert_eq!(
            names,
            [
                "Auld 2017 Evidence for melatonin",
                "Fatemeh 2022 Effect of melatonin"
            ]
        );
        let saved: String = (vault.conn)
            .query_row("SELECT date('now', 'localtime')", [], |row| row.get(0))
            .unwrap();
        let expected = "---
title: Evidence for melatonin
authors:
  - F Auld
  - EL Maschauer
journal: Sleep Med Rev
year: 2017
doi: 10.1016/j.smrv.1
status: processed
study_type: Unknown
species: Human
saved: TODAY
tags:
  - sleep/rhythm
---
# Evidence for melatonin

## Finding 1
Key result: Earlier onset.

> [!quote] My takeaway
> Small.

- a note
  - a subnote

![[dose.png]]

## Links
- Supported by [[Fatemeh 2022 Effect of melatonin]]: same direction
- Related to [[Lead - 0.3 mg beats 3 mg]]

## Abstract
It works.
"
        .replace("TODAY", &saved);
        assert_eq!(note(&notes.papers, "Auld").text, expected);
        let other = &note(&notes.papers, "Fatemeh").text;
        assert!(
            other.contains("- Supports [[Auld 2017 Evidence for melatonin]]: same direction\n")
        );
        assert!(other.contains("tags:\n  - sleep\n"));

        assert_eq!(
            note(&notes.leads, "Lead").text,
            format!(
                "---
status: resolved
resolved: {saved}
---
0.3 mg beats 3 mg

## Links
- Related to [[Auld 2017 Evidence for melatonin]]

## Attachments
[a.org](https://a.org/x)
"
            )
        );
    }

    /// Links between findings, a link's own note in several lines, attachments with captions, a
    /// warning, a structured abstract, and what stays out: Trash, and links to it.
    #[test]
    fn a_note_with_everything_in_it() {
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        let parts =
            json!([{"label": "RESULTS", "text": "It works."}, {"label": null, "text": "So."}]);
        let a = paper(
            &mut vault,
            json!({"title": "A: a title", "abstract": "x", "abstract_parts": parts,
                   "trial_ids": ["NCT00000001"], "pmid": "123", "url": "https://a.org/a"}),
        );
        let b = paper(&mut vault, json!({"title": "B"}));
        let gone = paper(&mut vault, json!({"title": "Gone"}));
        vault
            .set_label(a, LabelKind::Retraction, Some("expression_of_concern"))
            .unwrap();
        vault
            .set_label(a, LabelKind::PeerReview, Some("preprint"))
            .unwrap();
        let mut finding = |paper, after, takeaway: &str| {
            let made = vault.create_finding(paper, after, "", takeaway);
            made.unwrap().id
        };
        let one = finding(a, None, "First.\n\n- not a list");
        let two = finding(a, Some(one), " ");
        let theirs = finding(b, None, "Theirs");
        let on = |id| node(NodeKind::Finding, id);
        let on_a = node(NodeKind::Paper, a);
        for (from, to, kind, words) in [
            (on(theirs), on(one), LinkType::Extends, "two\n# lines"),
            (on(one), on(two), LinkType::SameMechanism, ""),
            (on_a, on(theirs), LinkType::Contradicts, ""),
            (on_a, node(NodeKind::Paper, gone), LinkType::Related, ""),
        ] {
            vault.create_link(from, to, kind, words).unwrap();
        }
        vault.delete(Kind::Paper, gone).unwrap();
        let caption = |vault: &mut Vault, id: Uuid, text: &str| {
            let base = vault.attachment(id).unwrap().caption_version;
            vault.set_caption(id, text, &base).unwrap();
        };
        let via = vault.attach_link(on_a, "https://www.reddit.com/r/x", true);
        caption(&mut vault, via.unwrap().id, "a thread");
        let image = |vault: &mut Vault, owner, name: &str, more: &[u8]| {
            let data = [PNG, more].concat();
            vault.attach_image(owner, name, &data).unwrap().unwrap().id
        };
        let kept = image(&mut vault, on_a, "Fig: 1.png", b"1");
        caption(&mut vault, kept, "the dose");
        image(&mut vault, on(one), "fig 1.PNG", b"2");
        let lost = image(&mut vault, on(one), "", b"3");
        std::fs::remove_file(vault.image(lost).unwrap().0).unwrap();

        let to = dir.0.join("out");
        std::fs::create_dir(&to).unwrap();
        let flag = std::sync::atomic::AtomicBool::new(false);
        let mut job = Job {
            stop: &flag,
            at: &mut |_, _| {},
        };
        let notes = notes(&vault).unwrap();
        assert_eq!(notes.write(&vault.files, &to, &mut job).unwrap(), 1);
        assert_eq!(std::fs::read_dir(to.join("Images")).unwrap().count(), 2);
        assert_eq!(std::fs::read_dir(to.join("Papers")).unwrap().count(), 2);
        let text = std::fs::read_to_string(to.join("Papers").join("A a title.md"));
        let text = text.unwrap();
        let saved = text.split("saved: ").nth(1).unwrap();
        let saved = saved.split('\n').next().unwrap();
        assert_eq!(
            text,
            "---
title: \"A: a title\"
pmid: \"123\"
url: \"https://a.org/a\"
status: inbox
study_type: Unknown
species: Unknown
peer_reviewed: false
retraction: Expression of concern
trials:
  - NCT00000001
saved: TODAY
---
# A: a title

> [!warning] Expression of concern

## Finding 1
> [!quote] My takeaway
> First.
>
> \\- not a list

Links:
- Extended by [[B#Finding 1]]: two
  \\# lines
- Same mechanism as [[A a title#Finding 2]]

Image.png (missing from the vault)

![[fig 1.PNG]]

## Finding 2
Links:
- Same mechanism as [[A a title#Finding 1]]

## Links
- Contradicts [[B#Finding 1]]

## Attachments
Found via [reddit.com](https://www.reddit.com/r/x)
a thread

![[Fig 1 (2).png]]
the dose

## Abstract
**Results:** It works.

So.
"
            .replace("TODAY", saved)
        );
    }

    #[test]
    fn names_of_files() {
        let long = "melatonin ".repeat(12);
        for (text, expected) in [
            (
                "Auld 2017 A/B: \"what\" <is> |x|?*\\",
                "Auld 2017 AB what is x",
            ),
            ("#1 [x]^2 100%% sure", "1 x2 100 sure"),
            ("50% of  it\n here ", "50% of it here"),
            (".hidden. . ", "hidden"),
            ("con", "con_"),
            ("NUL.tar", "NUL_.tar"),
            ("COM1", "COM1_"),
            ("Ύπνος 睡眠", "Ύπνος 睡眠"),
            ("???", ""),
        ] {
            assert_eq!(clean(text, NAME), expected, "{text}");
        }
        assert_eq!(clean(&long, NAME), "melatonin ".repeat(8).trim_end());
        assert_eq!(clean(&"x".repeat(100), NAME).len(), NAME); // one long word
    }

    /// In any case, and across papers, leads and images: a link names only the file.
    #[test]
    fn names_are_one_of_a_kind() {
        let mut names = Names::default();
        let long = "word ".repeat(30);
        assert_eq!(names.free("Sleep", ""), "Sleep");
        assert_eq!(names.free("SLEEP", ""), "SLEEP (2)");
        assert_eq!(names.free("sleep", ""), "sleep (3)");
        assert_eq!(names.free("x", ".png"), "x.png");
        assert_eq!(names.free("X", ".png"), "X (2).png");
        assert_eq!(names.free("?", ""), "Untitled");
        let first = names.free(&long, "");
        let second = names.free(&long, "");
        assert!(first.chars().count() <= NAME && second.chars().count() <= NAME);
        assert!(second.ends_with("word (2)"), "{second}");
    }

    #[test]
    fn tags() {
        for (name, expected) in [
            ("Circadian rhythm", "circadian-rhythm"),
            ("Diet & exercise", "diet-exercise"),
            ("TNF/IL-6 (blood)", "tnf-il-6-blood"),
            ("Ύπνος_1", "ύπνος_1"),
            ("2024", "_2024"),
            ("???", "_"),
        ] {
            assert_eq!(slug(name), expected, "{name}");
        }
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        let a = paper(&mut vault, json!({"title": "A"}));
        let top = vault.create_category("REM sleep", None).unwrap();
        let same = vault.create_category("REM/sleep", None).unwrap();
        let sub = vault.create_category("Dreams", Some(same)).unwrap();
        for category in [top, same, sub] {
            vault.add_to_category(a, category).unwrap();
        }
        let notes = notes(&vault).unwrap();
        let tags = "tags:\n  - rem-sleep\n  - rem-sleep-2\n  - rem-sleep-2/dreams\n---";
        assert!(
            notes.papers[0].text.contains(tags),
            "{}",
            notes.papers[0].text
        );
    }

    #[test]
    fn yaml_values() {
        for plain in [
            "Sleep Med Rev",
            "10.1016/j.smrv.2016.06.005",
            "PMC123",
            "Ύπνος",
        ] {
            assert_eq!(yaml(plain), plain);
        }
        for (text, expected) in [
            ("", "\"\""),
            ("2017", "\"2017\""),
            ("1e5", "\"1e5\""),
            ("2016-01-02", "\"2016-01-02\""),
            ("A: b", "\"A: b\""),
            ("a #b", "\"a #b\""),
            ("Yes", "\"Yes\""),
            ("null", "\"null\""),
            ("- x", "\"- x\""),
            ("[x]", "\"[x]\""),
            ("'x'", "\"'x'\""),
            ("say \"x\"", "\"say \\\"x\\\"\""),
            ("two\n lines", "two lines"),
        ] {
            assert_eq!(yaml(text), expected, "{text}");
        }
    }

    #[test]
    fn only_a_line_that_would_start_something_is_escaped() {
        for (text, expected) in [
            ("# x", "\\# x"),
            ("#tag and a # later", "#tag and a # later"),
            ("  ## x", "  \\## x"),
            ("- x", "\\- x"),
            ("-5 °C", "-5 °C"),
            ("* x *", "\\* x *"),
            ("*yes*", "*yes*"),
            ("+ x", "\\+ x"),
            ("1. x", "1\\. x"),
            ("12) x", "12\\) x"),
            ("1.5 mg", "1.5 mg"),
            ("> x", "\\> x"),
            (">x", "\\>x"),
            ("p\n---", "p\n\\---"),
            ("p\n===", "p\n\\==="),
            ("a\n\nb", "a\n\nb"),
        ] {
            assert_eq!(escaped(text), expected, "{text}");
        }
    }
}
