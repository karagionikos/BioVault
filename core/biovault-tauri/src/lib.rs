//! Exposes biovault-core to the interface as Tauri commands and events. No business logic here:
//! anything that decides something about the vault belongs in the core (D68). Commands answer at
//! once; searches and lookups run on threads of their own and report through events, and the
//! interface re-queries the vault when `VaultChanged` arrives (docs/04).

use std::{
    path::PathBuf,
    sync::{Arc, Mutex, PoisonError},
    thread,
    time::{SystemTime, UNIX_EPOCH},
};

use biovault_core::{
    categories::{CategoryDeleted, CategoryNode, CategoryRestored},
    db::SCHEMA_VERSION,
    findings::{Block, BlockKind, Finding, Processing},
    identity::{self, Identifier, Input, Recognized, Same},
    local::{RecentSearch, Settings},
    oplog::Kind,
    papers::{Counts, FieldError, LabelKind, ManualPaper, Match, Paper, PaperRow},
    sources::{Record, Search, SearchUpdate, Source, SourceError, Sources, Web},
    suggest::{SuggestionSource, Suggestions},
    vault::Vault,
};
use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;
use tauri_specta::Event;
use uuid::Uuid;

/// What the commands share: the vault (or why it couldn't be opened), the source clients built
/// from the device's settings, and the search on the Find papers page.
pub struct Core {
    vault: Mutex<std::result::Result<Vault, String>>,
    /// `vault.db`, which `Sources` opens too for its cache.
    path: PathBuf,
    /// One `Sources` for the whole app: the rate limits and the cache lock live in it. Opened
    /// again when the settings change, since its `Config` is fixed when it opens.
    sources: Mutex<Option<Arc<Sources>>>,
    /// The current search, by the number the interface gave it; an older search's events are
    /// ignored there.
    search: Mutex<Option<(u32, Arc<Mutex<Search>>)>>,
}

type Answer<T> = std::result::Result<T, String>;

impl Core {
    /// Runs `f` on the open vault; the interface hears why it failed.
    fn with<T>(&self, f: impl FnOnce(&mut Vault) -> biovault_core::Result<T>) -> Answer<T> {
        let mut guard = self.vault.lock().unwrap_or_else(PoisonError::into_inner);
        let vault = guard.as_mut().map_err(|e| e.clone())?;
        f(vault).map_err(|e| e.to_string())
    }

    fn sources(&self) -> Answer<Arc<Sources>> {
        let mut sources = self.sources.lock().unwrap_or_else(PoisonError::into_inner);
        if sources.is_none() {
            let config = self.with(|vault| vault.settings())?.config();
            let opened = Sources::open(&self.path, Box::new(Web::default()), config);
            *sources = Some(Arc::new(opened.map_err(|e| e.to_string())?));
        }
        Ok(Arc::clone(sources.as_ref().expect("opened above")))
    }
}

/// The Tauri app with the vault opened at startup and the core's commands registered.
pub fn builder() -> tauri::Builder<tauri::Wry> {
    let specta = bindings();
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(specta.invoke_handler())
        .setup(move |app| {
            specta.mount_events(app)?;
            let dir = app.path().app_data_dir()?;
            let path = dir.join("vault.db");
            let vault = std::fs::create_dir_all(&dir)
                .map_err(Into::into)
                .and_then(|()| Vault::open(&path))
                .map_err(|e| e.to_string());
            app.manage(Core {
                vault: Mutex::new(vault),
                path,
                sources: Mutex::new(None),
                search: Mutex::new(None),
            });
            Ok(())
        })
}

/// The commands and events the interface may use, typed for TypeScript by tauri-specta (docs/04).
fn bindings() -> tauri_specta::Builder<tauri::Wry> {
    tauri_specta::Builder::<tauri::Wry>::new()
        .commands(tauri_specta::collect_commands![
            app_state,
            inbox,
            paper,
            settings,
            save_settings,
            save_settings_draft,
            recognize,
            search,
            search_more,
            search_retry,
            recent_searches,
            forget_search,
            clear_searches,
            check,
            save_result,
            join_result,
            add_by_identifier,
            online,
            refresh_details,
            set_label,
            delete_paper,
            restore_paper,
            add_manual,
            edit_manual,
            open_link,
            vault,
            processing,
            create_finding,
            add_block,
            set_block_text,
            move_block,
            delete_block,
            restore_block,
            move_finding,
            delete_finding,
            restore_finding,
            categories,
            create_category,
            rename_category,
            move_category,
            delete_category,
            restore_category,
            add_to_category,
            remove_from_category,
            suggest_categories,
            accept_suggestion,
            ignore_suggestion,
            unignore_suggestion,
        ])
        .events(tauri_specta::collect_events![
            VaultChanged,
            SearchEvent,
            DetailsEvent,
            LookupEvent
        ])
}

/// The vault changed: the interface queries again what it shows (docs/04).
#[derive(Clone, Debug, Serialize, Type, Event)]
pub struct VaultChanged;

/// A search moved on: a source answered or failed, or more pages were asked for.
#[derive(Clone, Debug, Serialize, Type, Event)]
pub struct SearchEvent {
    pub search: u32,
    pub update: SearchUpdate,
    /// For each result, the paper you have that it is: "in vault · processed / inbox" (D146).
    pub marks: Vec<Option<Match>>,
}

/// A paper's lookup moved on (D150, D153): the sources being asked now and those that failed.
/// `done` once the last one answered; what arrived is already in the vault.
#[derive(Clone, Debug, Serialize, Type, Event)]
pub struct DetailsEvent {
    pub paper: Uuid,
    pub pending: Vec<Source>,
    pub failed: Vec<SourceError>,
    pub done: bool,
}

/// Add by DOI or PMID is looking: where it's looking now ("Adding…", D147).
#[derive(Clone, Debug, Serialize, Type, Event)]
pub struct LookupEvent {
    pub lookup: u32,
    pub pending: Vec<Source>,
}

/// What the shell needs at launch.
#[derive(Clone, Debug, Serialize, Type)]
pub struct AppState {
    /// Why the vault couldn't be opened, if it couldn't.
    pub vault_error: Option<String>,
    pub schema_version: u32,
    pub counts: Option<Counts>,
    /// The contact email is missing: step 1.3's form opens (D151; the OpenAlex key is optional
    /// since D178).
    pub settings_needed: bool,
}

#[tauri::command]
fn app_state(core: State<'_, Core>) -> AppState {
    let vault = core.with(|vault| Ok((vault.counts()?, vault.settings()?)));
    match vault {
        Ok((counts, settings)) => AppState {
            vault_error: None,
            schema_version: SCHEMA_VERSION,
            counts: Some(counts),
            settings_needed: settings.email.is_none(),
        },
        Err(error) => AppState {
            vault_error: Some(error),
            schema_version: SCHEMA_VERSION,
            counts: None,
            settings_needed: false,
        },
    }
}

/// The papers waiting in the Inbox, newest first.
#[tauri::command]
fn inbox(core: State<'_, Core>) -> Answer<Vec<PaperRow>> {
    core.with(|vault| vault.inbox())
}

#[tauri::command]
fn paper(core: State<'_, Core>, id: Uuid) -> Answer<Paper> {
    core.with(|vault| vault.paper(id))
}

/// Step 1.3's form (D151): what's saved, and the draft Later kept (D161).
#[derive(Clone, Debug, Serialize, Type)]
pub struct SettingsForm {
    pub saved: Settings,
    pub draft: Option<Settings>,
}

#[tauri::command]
fn settings(core: State<'_, Core>) -> Answer<SettingsForm> {
    core.with(|vault| {
        Ok(SettingsForm {
            saved: vault.settings()?,
            draft: vault.settings_draft()?,
        })
    })
}

/// Saves the form; searches use the new email and keys from now on.
#[tauri::command]
fn save_settings(core: State<'_, Core>, settings: Settings) -> Answer<()> {
    core.with(|vault| vault.save_settings(&settings))?;
    *core.sources.lock().unwrap_or_else(PoisonError::into_inner) = None;
    Ok(())
}

/// Later: keeps what was typed on the device, never as a setting (D161).
#[tauri::command]
fn save_settings_draft(core: State<'_, Core>, settings: Settings) -> Answer<()> {
    core.with(|vault| vault.save_settings_draft(&settings))
}

/// The identifier typed or pasted text holds (D147, D149).
#[tauri::command]
fn recognize(text: String, input: Input) -> Recognized {
    identity::recognize(&text, input)
}

/// Starts a search (F-01). The interface numbers it before asking, so it knows its updates
/// (`SearchEvent`s) however fast they come: a search answered from the cache can report before
/// this command returns. Once a source has answered, it joins your recent searches (D146); a
/// search that every source failed doesn't.
#[tauri::command]
fn search(app: AppHandle, core: State<'_, Core>, query: String, number: u32) -> Answer<()> {
    let sources = core.sources()?;
    let search = Arc::new(Mutex::new(Search::new(&query)));
    *core.search.lock().unwrap_or_else(PoisonError::into_inner) =
        Some((number, Arc::clone(&search)));
    thread::spawn(move || {
        let core = app.state::<Core>();
        let (mut found, mut answered) = (0, false);
        sources.run(&search, &Source::SEARCH, |update| {
            found = update.results.len();
            answered = update.pending.is_empty() && update.failed.len() < Source::SEARCH.len();
            emit_search(&app, number, update);
        });
        if answered {
            let _ = core.with(|vault| vault.remember_search(&query, found as u32, now_ms()));
        }
    });
    Ok(())
}

/// Load more: each source's next page.
#[tauri::command]
fn search_more(app: AppHandle, core: State<'_, Core>, search: u32) -> Answer<()> {
    continue_search(app, &core, search, Source::SEARCH.to_vec())
}

/// Retry: one source alone.
#[tauri::command]
fn search_retry(app: AppHandle, core: State<'_, Core>, search: u32, source: Source) -> Answer<()> {
    continue_search(app, &core, search, vec![source])
}

fn continue_search(app: AppHandle, core: &Core, number: u32, which: Vec<Source>) -> Answer<()> {
    let sources = core.sources()?;
    let current = core
        .search
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .clone();
    let Some((_, search)) = current.filter(|(n, _)| *n == number) else {
        return Err("that search is no longer on the page".into());
    };
    thread::spawn(move || {
        sources.run(&search, &which, |update| emit_search(&app, number, update));
    });
    Ok(())
}

fn emit_search(app: &AppHandle, search: u32, update: SearchUpdate) {
    let core = app.state::<Core>();
    let marks = core
        .with(|vault| vault.marks(&update.results))
        .unwrap_or_else(|_| vec![None; update.results.len()]);
    let _ = SearchEvent {
        search,
        update,
        marks,
    }
    .emit(app);
}

#[tauri::command]
fn recent_searches(core: State<'_, Core>) -> Answer<Vec<RecentSearch>> {
    core.with(|vault| vault.recent_searches())
}

#[tauri::command]
fn forget_search(core: State<'_, Core>, query: String) -> Answer<()> {
    core.with(|vault| vault.forget_search(&query))
}

#[tauri::command]
fn clear_searches(core: State<'_, Core>) -> Answer<()> {
    core.with(|vault| vault.clear_searches())
}

/// The paper you have that a result is, if any: `Likely` asks "Is this the same as …?" (D142).
#[tauri::command]
fn check(core: State<'_, Core>, record: Record) -> Answer<Option<Match>> {
    core.with(|vault| vault.find(&record))
}

/// Saves a search result to the Inbox, then looks up its details (D150): they arrive as
/// `DetailsEvent`s and land in the vault. `join_likely`: "Same paper: join" for the result's
/// look-alikes (D142); without it they stay out.
#[tauri::command]
fn save_result(
    app: AppHandle,
    core: State<'_, Core>,
    record: Record,
    join_likely: bool,
) -> Answer<Uuid> {
    let paper = match join_likely {
        true => identity::join_likely(&record),
        false => Record {
            likely: Vec::new(),
            ..record
        },
    };
    let id = core.with(|vault| vault.save(&paper))?;
    let _ = VaultChanged.emit(&app);
    look_up(app, &core, id, false, Source::ALL.to_vec())?;
    Ok(id)
}

/// "Same paper: join" with a paper you have (D144): the two become one, then its details are
/// looked up.
#[tauri::command]
fn join_result(app: AppHandle, core: State<'_, Core>, id: Uuid, record: Record) -> Answer<()> {
    core.with(|vault| vault.join(id, &record))?;
    let _ = VaultChanged.emit(&app);
    look_up(app, &core, id, false, Source::ALL.to_vec())
}

/// What Add by DOI or PMID found (D147, D159, D164).
#[derive(Clone, Debug, Serialize, Type)]
#[serde(tag = "kind")]
pub enum Added {
    /// Saved to the Inbox.
    Saved { id: Uuid },
    /// Already in your vault: that paper opens.
    Existing { id: Uuid },
    /// Likely the same as a paper you have: the comparison asks first.
    Likely { id: Uuid, record: Box<Record> },
    /// No source has it, and none failed.
    NotFound,
    /// No source found it and some failed: the identifier may be fine.
    Failed { failed: Vec<SourceError> },
}

/// Looks the identifier up in every source (`Sources::details`, docs/06) and saves the paper to
/// the Inbox, unless you have it. `lookup` numbers this request's `LookupEvent`s.
#[tauri::command]
async fn add_by_identifier(app: AppHandle, identifier: Identifier, lookup: u32) -> Answer<Added> {
    tauri::async_runtime::spawn_blocking(move || {
        let core = app.state::<Core>();
        let sources = core.sources()?;
        let found = sources.details(&identifier.record(), false, &Source::ALL, |update| {
            let pending = update.pending.clone();
            let _ = LookupEvent { lookup, pending }.emit(&app);
        });
        if !found.found {
            return Ok(match found.failed.is_empty() {
                true => Added::NotFound,
                false => Added::Failed {
                    failed: found.failed,
                },
            });
        }
        let record = found.record;
        let added = core.with(|vault| {
            Ok(match vault.find(&record)? {
                Some(m) if m.same == Same::Yes && !m.deleted => Added::Existing { id: m.id },
                Some(m) if m.same == Same::Likely => Added::Likely {
                    id: m.id,
                    record: Box::new(record.clone()),
                },
                _ => {
                    let id = vault.save(&record)?;
                    vault.update_details(id, &record, true)?;
                    Added::Saved { id }
                }
            })
        })?;
        let _ = VaultChanged.emit(&app);
        Ok(added)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Whether the internet is there now (D178). The shell asks at launch, when the window comes back
/// to the front and every minute, because Windows' own signal stays "online" when the network is
/// up but the internet isn't.
#[tauri::command]
async fn online(app: AppHandle) -> Answer<bool> {
    tauri::async_runtime::spawn_blocking(move || Ok(app.state::<Core>().sources()?.online()))
        .await
        .map_err(|e| e.to_string())?
}

/// Refresh details (D150): asks the sources again, skipping the cache; `only` asks just those
/// (Retry after some failed). Your corrected labels stay (D144).
#[tauri::command]
fn refresh_details(
    app: AppHandle,
    core: State<'_, Core>,
    id: Uuid,
    only: Option<Vec<Source>>,
) -> Answer<()> {
    look_up(app, &core, id, true, only.unwrap_or(Source::ALL.to_vec()))
}

/// Looks up a saved paper's details on a thread of its own: each answer is written to the vault
/// and reported as it arrives (D153).
fn look_up(app: AppHandle, core: &Core, id: Uuid, fresh: bool, only: Vec<Source>) -> Answer<()> {
    let sources = core.sources()?;
    let known = core.with(|vault| vault.record_of(id))?;
    thread::spawn(move || {
        let core = app.state::<Core>();
        let report = |update: &biovault_core::sources::DetailsUpdate, done: bool| {
            let _ = DetailsEvent {
                paper: id,
                pending: update.pending.clone(),
                failed: update.failed.clone(),
                done,
            }
            .emit(&app);
        };
        let last = sources.details(&known, fresh, &only, |update| {
            let written = core.with(|vault| vault.update_details(id, &update.record, update.found));
            if written.is_ok() {
                let _ = VaultChanged.emit(&app);
            }
            report(update, false);
        });
        report(&last, true);
    });
    Ok(())
}

/// Your value of a label, or with none, back to the sources' value (D144).
#[tauri::command]
fn set_label(
    app: AppHandle,
    core: State<'_, Core>,
    id: Uuid,
    label: LabelKind,
    value: Option<String>,
) -> Answer<()> {
    core.with(|vault| vault.set_label(id, label, value.as_deref()))?;
    let _ = VaultChanged.emit(&app);
    Ok(())
}

/// Moves a paper to Trash (Delete, and Undo after a save, D149).
#[tauri::command]
fn delete_paper(app: AppHandle, core: State<'_, Core>, id: Uuid) -> Answer<()> {
    core.with(|vault| vault.delete(Kind::Paper, id))?;
    let _ = VaultChanged.emit(&app);
    Ok(())
}

/// Brings a paper back from Trash ("Moved to Trash · Undo").
#[tauri::command]
fn restore_paper(app: AppHandle, core: State<'_, Core>, id: Uuid) -> Answer<()> {
    core.with(|vault| vault.restore(Kind::Paper, id))?;
    let _ = VaultChanged.emit(&app);
    Ok(())
}

/// The manual form's Save (D147): the new paper, or what needs a look.
#[derive(Clone, Debug, Serialize, Type)]
pub struct ManualSaved {
    pub id: Option<Uuid>,
    pub errors: Vec<FieldError>,
}

#[tauri::command]
fn add_manual(app: AppHandle, core: State<'_, Core>, paper: ManualPaper) -> Answer<ManualSaved> {
    let saved = match core.with(|vault| vault.add_manual(&paper))? {
        Ok(id) => ManualSaved {
            id: Some(id),
            errors: Vec::new(),
        },
        Err(errors) => ManualSaved { id: None, errors },
    };
    let _ = VaultChanged.emit(&app);
    Ok(saved)
}

/// Edit details of a hand-entered paper (D150).
#[tauri::command]
fn edit_manual(
    app: AppHandle,
    core: State<'_, Core>,
    id: Uuid,
    paper: ManualPaper,
) -> Answer<ManualSaved> {
    let errors = core
        .with(|vault| vault.edit_manual(id, &paper))?
        .err()
        .unwrap_or_default();
    let _ = VaultChanged.emit(&app);
    Ok(ManualSaved {
        id: errors.is_empty().then_some(id),
        errors,
    })
}

/// Opens a web page in the system browser (Read, Open in, Google Scholar, trial registries).
/// Only http(s) links: nothing else leaves the app this way.
#[tauri::command]
fn open_link(app: AppHandle, url: String) -> Answer<()> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err(format!("not a web link: {url}"));
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

/// Runs a write, then tells the interface to query again (docs/04).
fn write<T>(
    app: &AppHandle,
    core: &Core,
    f: impl FnOnce(&mut Vault) -> biovault_core::Result<T>,
) -> Answer<T> {
    let done = core.with(f)?;
    let _ = VaultChanged.emit(app);
    Ok(done)
}

/// Every live paper, Inbox and processed (S8, step 1.4): the Vault and a category's list.
#[tauri::command]
fn vault(core: State<'_, Core>) -> Answer<Vec<PaperRow>> {
    core.with(|vault| vault.papers())
}

/// A paper's findings and categories (S5, S6, D184).
#[tauri::command]
fn processing(core: State<'_, Core>, paper: Uuid) -> Answer<Processing> {
    core.with(|vault| vault.processing(paper))
}

/// A new finding after `after` (`null`: first) with its key result and its takeaway (D177, D184),
/// either of them possibly empty. The interface keeps a new finding as a draft until one of its
/// blocks has text, then sends those first words here.
#[tauri::command]
fn create_finding(
    app: AppHandle,
    core: State<'_, Core>,
    paper: Uuid,
    after: Option<Uuid>,
    key_result: String,
    takeaway: String,
) -> Answer<Finding> {
    write(&app, &core, |vault| {
        vault.create_finding(paper, after, &key_result, &takeaway)
    })
}

/// A key result (at most one) or a note, after the block `after` (`null`: first);
/// `parent`: the note a subnote hangs off (D96).
#[tauri::command]
fn add_block(
    app: AppHandle,
    core: State<'_, Core>,
    finding: Uuid,
    kind: BlockKind,
    after: Option<Uuid>,
    parent: Option<Uuid>,
    text: String,
) -> Answer<Block> {
    write(&app, &core, |vault| {
        vault.add_block(finding, kind, after, parent, &text)
    })
}

/// A block's text as you type (AS-10), with the version of the text it started from (D89): the one
/// the block showed, then the one your last save returned.
#[tauri::command]
fn set_block_text(
    app: AppHandle,
    core: State<'_, Core>,
    block: Uuid,
    text: String,
    base: String,
) -> Answer<Block> {
    write(&app, &core, |vault| {
        vault.set_block_text(block, &text, &base)
    })
}

/// Moves a block after another (`null`: first), as a note or under `parent` as its subnote.
#[tauri::command]
fn move_block(
    app: AppHandle,
    core: State<'_, Core>,
    block: Uuid,
    after: Option<Uuid>,
    parent: Option<Uuid>,
) -> Answer<()> {
    write(&app, &core, |vault| vault.move_block(block, after, parent))
}

/// To Trash; the takeaway is refused (a finding has exactly one).
#[tauri::command]
fn delete_block(app: AppHandle, core: State<'_, Core>, block: Uuid) -> Answer<()> {
    write(&app, &core, |vault| vault.delete_block(block))
}

#[tauri::command]
fn restore_block(app: AppHandle, core: State<'_, Core>, block: Uuid) -> Answer<()> {
    write(&app, &core, |vault| vault.restore_block(block))
}

#[tauri::command]
fn move_finding(
    app: AppHandle,
    core: State<'_, Core>,
    finding: Uuid,
    after: Option<Uuid>,
) -> Answer<()> {
    write(&app, &core, |vault| vault.move_finding(finding, after))
}

#[tauri::command]
fn delete_finding(app: AppHandle, core: State<'_, Core>, finding: Uuid) -> Answer<()> {
    write(&app, &core, |vault| vault.delete(Kind::Finding, finding))
}

#[tauri::command]
fn restore_finding(app: AppHandle, core: State<'_, Core>, finding: Uuid) -> Answer<()> {
    write(&app, &core, |vault| vault.restore(Kind::Finding, finding))
}

/// Every live category, with its count (its papers and its sub-categories', each once; D173).
#[tauri::command]
fn categories(core: State<'_, Core>) -> Answer<Vec<CategoryNode>> {
    core.with(|vault| vault.categories())
}

/// D174's name rules and the cycle check are the core's: a refusal's message is the one to show.
#[tauri::command]
fn create_category(
    app: AppHandle,
    core: State<'_, Core>,
    name: String,
    parent: Option<Uuid>,
) -> Answer<Uuid> {
    write(&app, &core, |vault| vault.create_category(&name, parent))
}

#[tauri::command]
fn rename_category(app: AppHandle, core: State<'_, Core>, id: Uuid, name: String) -> Answer<()> {
    write(&app, &core, |vault| vault.rename_category(id, &name))
}

#[tauri::command]
fn move_category(
    app: AppHandle,
    core: State<'_, Core>,
    id: Uuid,
    parent: Option<Uuid>,
) -> Answer<()> {
    write(&app, &core, |vault| vault.move_category(id, parent))
}

/// To Trash with its sub-categories, never asking (D174, D181); papers left with none go back to the Inbox.
#[tauri::command]
fn delete_category(app: AppHandle, core: State<'_, Core>, id: Uuid) -> Answer<CategoryDeleted> {
    write(&app, &core, |vault| vault.delete_category(id))
}

/// Back under its old parent, renamed "Sleep (2)" if its name was taken there (D181).
#[tauri::command]
fn restore_category(app: AppHandle, core: State<'_, Core>, id: Uuid) -> Answer<CategoryRestored> {
    write(&app, &core, |vault| vault.restore_category(id))
}

#[tauri::command]
fn add_to_category(
    app: AppHandle,
    core: State<'_, Core>,
    paper: Uuid,
    category: Uuid,
) -> Answer<()> {
    write(&app, &core, |vault| vault.add_to_category(paper, category))
}

#[tauri::command]
fn remove_from_category(
    app: AppHandle,
    core: State<'_, Core>,
    paper: Uuid,
    category: Uuid,
) -> Answer<()> {
    write(&app, &core, |vault| {
        vault.remove_from_category(paper, category)
    })
}

/// The picker's suggestions (D175), learned ones first, and the ones you ignored (D176).
#[tauri::command]
fn suggest_categories(core: State<'_, Core>, paper: Uuid) -> Answer<Suggestions> {
    core.with(|vault| vault.suggest_categories(paper))
}

/// Adds a suggestion to the paper: its learned category, or a new one (named `name` if you
/// renamed it, under `parent`), learning the mapping (D31). Returns the category.
#[tauri::command]
fn accept_suggestion(
    app: AppHandle,
    core: State<'_, Core>,
    paper: Uuid,
    source: SuggestionSource,
    key: String,
    name: Option<String>,
    parent: Option<Uuid>,
) -> Answer<Uuid> {
    write(&app, &core, |vault| {
        vault.accept_suggestion(paper, source, &key, name.as_deref(), parent)
    })
}

#[tauri::command]
fn ignore_suggestion(
    app: AppHandle,
    core: State<'_, Core>,
    paper: Uuid,
    source: SuggestionSource,
    key: String,
) -> Answer<()> {
    write(&app, &core, |vault| {
        vault.ignore_suggestion(paper, source, &key)
    })
}

#[tauri::command]
fn unignore_suggestion(
    app: AppHandle,
    core: State<'_, Core>,
    paper: Uuid,
    source: SuggestionSource,
    key: String,
) -> Answer<()> {
    write(&app, &core, |vault| {
        vault.unignore_suggestion(paper, source, &key)
    })
}

fn now_ms() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0.0, |d| d.as_millis() as f64)
}

#[cfg(test)]
mod tests {
    /// The interface's TypeScript bindings are generated from these commands and events. CI fails
    /// if the committed file differs, as with the theme file.
    #[test]
    fn export_bindings() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../app/src/bindings.gen.ts");
        super::bindings()
            .export(specta_typescript::Typescript::default(), path)
            .unwrap();
    }
}
