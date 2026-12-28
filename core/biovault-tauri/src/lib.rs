//! Exposes biovault-core to the interface as Tauri commands and events. No business logic here:
//! anything that decides something about the vault belongs in the core (D68). Commands answer at
//! once; searches and lookups run on threads of their own and report through events, and the
//! interface re-queries the vault when `VaultChanged` arrives (docs/04).
//! What Settings reads is `(async)`: an import may hold the vault for seconds, and a command that waits
//! for it on the main thread would freeze the window, with Cancel.

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex, MutexGuard, PoisonError, TryLockError,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use base64::{Engine, prelude::BASE64_STANDARD as BASE64};
use biovault_core::{
    attachments::Attachment,
    categories::{CategoryDeleted, CategoryNode, CategoryRestored},
    db::SCHEMA_VERSION,
    errors,
    export::{ExportFormat, Exported, Job},
    find::VaultFound,
    findings::{Block, BlockKind, Finding, Processing},
    identity::{self, Identifier, Input, Recognized, Same},
    import::{self, Checked, ImportCheck, Imported},
    leads::Lead,
    links::{Link, LinkMade, LinkTarget, LinkType, NodeRef},
    local::RecentSearch,
    map::{Placed, VaultMap},
    ml::{
        reader::{Reader, Shared},
        specter::installed,
    },
    oplog::Kind,
    papers::{Counts, FieldError, LabelKind, ManualPaper, Match, Paper, PaperRow},
    related::{Reading, RelatedItem, Shown, SuggestedIn},
    settings::{Setting, SettingsForm, SetupStep},
    sources::{Failure, Record, Search, SearchUpdate, Source, SourceError, Sources, Web},
    stats::{Holdings, Stats},
    suggest::{SuggestionSource, Suggestions},
    trash::{Restored, TrashItem, TrashRef},
    vault::Vault,
};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;
use tauri_specta::Event;
use uuid::Uuid;

/// What the commands share: the vault (or why it couldn't be opened), the source clients built
/// from the device's settings, and the search on the Find papers page.
pub struct Core {
    vault: Shared,
    /// `vault.db`, which `Sources` opens too for its cache.
    path: PathBuf,
    /// One `Sources` for the whole app: the rate limits and the cache lock live in it. Opened
    /// again when the settings change, since its `Config` is fixed when it opens.
    sources: Mutex<Option<Arc<Sources>>>,
    /// The current search, by the number the interface gave it; an older search's events are
    /// ignored there.
    search: Mutex<Option<(u32, Arc<Mutex<Search>>)>>,
    /// SPECTER2, reading the vault on a thread of its own.
    reader: Reader,
    /// The sources that refused their key, until it changes (D159).
    refused: Mutex<Vec<Source>>,
    exporting: Running,
    importing: Running,
    /// Where each format's last export went since BioVault started.
    exported: Mutex<HashMap<ExportFormat, PathBuf>>,
    /// The zip that was checked last, until it's imported or let go of.
    checked: Mutex<Option<Checked>>,
}

/// An export, or an import: one at a time, and whether it was told to stop.
#[derive(Default)]
struct Running {
    one: Mutex<()>,
    stop: AtomicBool,
}

impl Running {
    fn start(&self) -> Answer<MutexGuard<'_, ()>> {
        let one = match self.one.try_lock() {
            Ok(one) => one,
            Err(TryLockError::Poisoned(e)) => e.into_inner(),
            Err(TryLockError::WouldBlock) => return Err("one is running already".into()),
        };
        self.stop.store(false, Ordering::Relaxed);
        Ok(one)
    }
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

type Answer<T> = std::result::Result<T, String>;

impl Core {
    /// Runs `f` on the open vault; the interface hears why it failed.
    fn with<T>(&self, f: impl FnOnce(&mut Vault) -> biovault_core::Result<T>) -> Answer<T> {
        let mut guard = lock(&self.vault);
        let vault = guard.as_mut().map_err(|e| e.clone())?;
        f(vault).map_err(|e| errors::say(&*e))
    }

    fn sources(&self) -> Answer<Arc<Sources>> {
        let mut sources = lock(&self.sources);
        if sources.is_none() {
            let config = self.with(|vault| vault.settings())?.config();
            let opened = Sources::open(&self.path, Box::new(Web::default()), config);
            *sources = Some(Arc::new(opened.map_err(|e| errors::say(&*e))?));
        }
        Ok(Arc::clone(sources.as_ref().expect("opened above")))
    }

    /// Remembers which of `failed` refused the key they have now, not one you changed meanwhile.
    fn note_refused(&self, asked: &Arc<Sources>, failed: &[SourceError]) {
        if !lock(&self.sources)
            .as_ref()
            .is_some_and(|now| Arc::ptr_eq(now, asked))
        {
            return;
        }
        let mut refused = lock(&self.refused);
        for error in failed {
            let keyed = [Source::OpenAlex, Source::PubMed].contains(&error.source);
            if keyed && error.kind == Failure::Rejected && !refused.contains(&error.source) {
                refused.push(error.source);
            }
        }
    }

    /// The 30-day purge (D241). The interface hears of it when it removed something.
    fn purge(&self, app: &AppHandle) {
        if self.with(Vault::purge) == Ok(true) {
            let _ = VaultChanged.emit(app);
        }
    }
}

fn open_vault(path: &Path) -> Answer<Vault> {
    let dir = path.parent().unwrap_or(path);
    std::fs::create_dir_all(dir)
        .map_err(Into::into)
        .and_then(|()| Vault::open(path))
        .map_err(|e| errors::say_unopened(&*e))
}

/// The Tauri app with the vault opened at startup and the core's commands registered.
pub fn builder() -> tauri::Builder<tauri::Wry> {
    let specta = bindings();
    let builder = tauri::Builder::default().plugin(tauri_plugin_opener::init());
    #[cfg(not(target_os = "android"))]
    let builder = builder.plugin(tauri_plugin_dialog::init());
    builder
        .invoke_handler(specta.invoke_handler())
        .setup(move |app| {
            specta.mount_events(app)?;
            let dir = app.path().app_data_dir()?;
            let path = dir.join("vault.db");
            // The installer puts the model files beside the app (D226); a build without them, and the
            // phone, read them from the data folder.
            let bundled = app.path().resource_dir()?.join("models");
            let models = match installed(&bundled) {
                true => bundled,
                false => dir.join("models"),
            };
            app.manage(Core {
                vault: Mutex::new(open_vault(&path)),
                path,
                sources: Mutex::new(None),
                search: Mutex::new(None),
                reader: Reader::new(models),
                refused: Mutex::default(),
                exporting: Running::default(),
                importing: Running::default(),
                exported: Mutex::default(),
                checked: Mutex::default(),
            });
            let (wake, woken) = mpsc::channel();
            VaultChanged::listen(app, move |_| {
                let _ = wake.send(());
            });
            let handle = app.handle().clone();
            thread::spawn(move || {
                loop {
                    handle.state::<Core>().purge(&handle);
                    thread::sleep(Duration::from_secs(60 * 60));
                }
            });
            let app = app.handle().clone();
            thread::spawn(move || {
                let core = app.state::<Core>();
                core.reader.run(&core.vault, woken, |reading| {
                    let _ = ReadingEvent(reading).emit(&app);
                });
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
            set_setting,
            save_email_draft,
            finish_setup,
            retry_vault,
            show_vault_folder,
            recognize,
            search,
            search_more,
            search_retry,
            recent_searches,
            forget_search,
            clear_searches,
            restore_searches,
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
            leads,
            lead,
            create_lead,
            set_lead_text,
            reopen_lead,
            undo_reopen,
            delete_lead,
            restore_lead,
            links,
            link_targets,
            create_link,
            change_link,
            set_link_note,
            delete_link,
            restore_link,
            attachments,
            attach_link,
            attach_image,
            attachment_image,
            open_attachment,
            set_caption,
            remove_attachment,
            restore_attachment,
            related,
            link_related,
            dismiss_related,
            restore_related,
            ignore_related,
            reading,
            search_vault,
            map,
            save_places,
            show_leads,
            stats,
            trash,
            restore_from_trash,
            undo_restore,
            holdings,
            export,
            cancel_export,
            show_export,
            choose_import,
            import_vault,
            cancel_import,
            open_notices,
        ])
        .events(tauri_specta::collect_events![
            VaultChanged,
            SearchEvent,
            DetailsEvent,
            LookupEvent,
            ReadingEvent,
            ExportEvent,
            ImportEvent
        ])
}

/// The vault changed: the interface queries again what it shows (docs/04).
#[derive(Clone, Debug, Serialize, Deserialize, Type, Event)]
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

/// The reading model moved on (at most about once a second), finished, or found its files missing.
#[derive(Clone, Copy, Debug, Serialize, Type, Event)]
pub struct ReadingEvent(pub Reading);

/// An export started, or moved on: at most four times a second.
#[derive(Clone, Copy, Debug, Serialize, Type, Event)]
pub struct ExportEvent {
    pub format: ExportFormat,
    /// Bytes for `Vault`, papers for the rest.
    pub done: f64,
    pub total: f64,
}

#[derive(Clone, Copy, Debug, Serialize, Type)]
pub enum ImportStep {
    /// The zip you chose is being read and checked.
    Checking,
    Importing,
}

/// A zip was chosen, or its check or its import moved on: at most four times a second.
#[derive(Clone, Copy, Debug, Serialize, Type, Event)]
pub struct ImportEvent {
    pub step: ImportStep,
    /// 0 to 100.
    pub percent: u8,
}

/// What the shell needs at launch.
#[derive(Clone, Debug, Serialize, Type)]
pub struct AppState {
    /// Why the vault couldn't be opened, if it couldn't.
    pub vault_error: Option<String>,
    pub schema_version: u32,
    pub counts: Option<Counts>,
    /// The build's own version, "0.1.0" (About).
    pub version: String,
    /// Your one name, for Home's greeting and the sidebar's foot (D235).
    pub name: Option<String>,
    /// The first run's first unfinished step (D235). `You` until there is an email.
    pub setup: SetupStep,
}

#[tauri::command]
fn app_state(app: AppHandle, core: State<'_, Core>) -> AppState {
    let none = AppState {
        vault_error: None,
        schema_version: SCHEMA_VERSION,
        counts: None,
        version: version(&app),
        name: None,
        setup: SetupStep::Done, // no first run without a vault
    };
    let vault = core.with(|vault| Ok((vault.counts()?, vault.settings()?.name, vault.setup()?)));
    match vault {
        Ok((counts, name, setup)) => AppState {
            counts: Some(counts),
            name,
            setup,
            ..none
        },
        Err(error) => AppState {
            vault_error: Some(error),
            ..none
        },
    }
}

fn version(app: &AppHandle) -> String {
    app.package_info().version.to_string()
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

#[tauri::command(async)]
fn settings(core: State<'_, Core>) -> Answer<SettingsForm> {
    let mut settings = core.with(|vault| vault.settings())?;
    settings.refused.clone_from(&lock(&core.refused));
    Ok(settings)
}

/// Keeps one setting, trimmed, as you leave its field (D236); `null` or nothing left empties it.
/// Refused, and the old one stays: an email that isn't whole or is empty, a name over 40 characters.
#[tauri::command]
fn set_setting(
    app: AppHandle,
    core: State<'_, Core>,
    setting: Setting,
    value: Option<String>,
) -> Answer<()> {
    let (before, now) = write(&app, &core, |vault| {
        let before = vault.settings()?;
        vault.set_setting(setting, value.as_deref())?;
        Ok((before, vault.settings()?))
    })?;
    // Searches use the new email and keys from now on.
    if before != now {
        *lock(&core.sources) = None;
    }
    lock(&core.refused).retain(|source| match source {
        Source::OpenAlex => before.openalex_api_key == now.openalex_api_key,
        _ => before.ncbi_api_key == now.ncbi_api_key,
    });
    Ok(())
}

/// Later, with an email that isn't whole: kept on the device, never as a setting (D161).
#[tauri::command]
fn save_email_draft(core: State<'_, Core>, text: Option<String>) -> Answer<()> {
    core.with(|vault| vault.save_email_draft(text.as_deref()))
}

/// This step of the first run is done, and so is every one before it (D235).
#[tauri::command]
fn finish_setup(app: AppHandle, core: State<'_, Core>, step: SetupStep) -> Answer<()> {
    write(&app, &core, |vault| vault.finish_setup(step))
}

/// Try again (D159): opens the vault, as at launch. Refused with the reason, in words to show.
#[tauri::command(async)]
fn retry_vault(app: AppHandle, core: State<'_, Core>) -> Answer<()> {
    {
        let mut vault = lock(&core.vault);
        if vault.is_err() {
            *vault = open_vault(&core.path);
        }
        vault.as_ref().map_err(Clone::clone)?;
    }
    let _ = VaultChanged.emit(&app);
    core.purge(&app);
    Ok(())
}

/// Shows the folder the vault is in, in File Explorer.
#[tauri::command]
fn show_vault_folder(app: AppHandle, core: State<'_, Core>) -> Answer<()> {
    let folder = core.path.parent().unwrap_or(&core.path);
    open_path(&app, folder)
}

fn open_path(app: &AppHandle, path: &Path) -> Answer<()> {
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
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
    *lock(&core.search) = Some((number, Arc::clone(&search)));
    thread::spawn(move || {
        let core = app.state::<Core>();
        let (mut found, mut answered) = (0, false);
        sources.run(&search, &Source::SEARCH, |update| {
            core.note_refused(&sources, &update.failed);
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
    let current = lock(&core.search).clone();
    let Some((_, search)) = current.filter(|(n, _)| *n == number) else {
        return Err("that search is no longer on the page".into());
    };
    thread::spawn(move || {
        sources.run(&search, &which, |update| {
            app.state::<Core>().note_refused(&sources, &update.failed);
            emit_search(&app, number, update);
        });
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

#[tauri::command(async)]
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

/// Clear search history's Undo (D236): the list as it was.
#[tauri::command]
fn restore_searches(core: State<'_, Core>, searches: Vec<RecentSearch>) -> Answer<()> {
    core.with(|vault| vault.restore_searches(&searches))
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
        core.note_refused(&sources, &found.failed);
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
                    let before = vault.record_of(id)?;
                    vault.update_details(id, &before, &record, true)?;
                    Added::Saved { id }
                }
            })
        })?;
        let _ = VaultChanged.emit(&app);
        if let Added::Saved { id } = added {
            // As after a save from the results: its view names the sources that failed (D153).
            let _ = DetailsEvent {
                paper: id,
                pending: Vec::new(),
                failed: found.failed,
                done: true,
            }
            .emit(&app);
        }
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
        let mut before = known.clone();
        let last = sources.details(&known, fresh, &only, |update| {
            let written =
                core.with(|vault| vault.update_details(id, &before, &update.record, update.found));
            if written.is_ok() {
                before.clone_from(&update.record);
                let _ = VaultChanged.emit(&app);
            }
            report(update, false);
        });
        core.note_refused(&sources, &last.failed);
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
    /// You had it already: that paper opens (F-03).
    pub existing: bool,
    pub errors: Vec<FieldError>,
}

#[tauri::command]
fn add_manual(app: AppHandle, core: State<'_, Core>, paper: ManualPaper) -> Answer<ManualSaved> {
    let saved = match core.with(|vault| vault.add_manual(&paper))? {
        Ok((id, existing)) => ManualSaved {
            id: Some(id),
            existing,
            errors: Vec::new(),
        },
        Err(errors) => ManualSaved {
            id: None,
            existing: false,
            errors,
        },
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
        existing: false,
        errors,
    })
}

/// Opens a web page in the system browser (Read, Open in, Google Scholar, trial registries).
/// Only http(s) links: nothing else leaves the app this way.
#[tauri::command]
fn open_link(app: AppHandle, url: String) -> Answer<()> {
    if !is_web(&url) {
        return Err(format!("not a web link: {url}"));
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

/// A link may start "Https://", as a phone's keyboard types it: attaching one takes that too.
fn is_web(url: &str) -> bool {
    let url = url.to_ascii_lowercase();
    url.starts_with("https://") || url.starts_with("http://")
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

/// Every open lead (F-08), for the Inbox page's Leads group (D206). The interface sorts them, newest
/// noted first.
#[tauri::command]
fn leads(core: State<'_, Core>) -> Answer<Vec<Lead>> {
    core.with(|vault| vault.leads())
}

/// One lead, open or resolved, as the paper view shows it (D207).
#[tauri::command]
fn lead(core: State<'_, Core>, id: Uuid) -> Answer<Lead> {
    core.with(|vault| vault.lead(id))
}

/// A new lead with its claim's first words (1 to 1,000 characters, trimmed). `url`: the link it
/// started from (Add link, D209), kept as its first attachment.
#[tauri::command]
fn create_lead(
    app: AppHandle,
    core: State<'_, Core>,
    text: String,
    url: Option<String>,
) -> Answer<Lead> {
    write(&app, &core, |vault| {
        vault.create_lead(&text, url.as_deref())
    })
}

/// The claim, saved when you leave it (D207). An empty one is refused.
#[tauri::command]
fn set_lead_text(
    app: AppHandle,
    core: State<'_, Core>,
    id: Uuid,
    text: String,
    base: String,
) -> Answer<Lead> {
    write(&app, &core, |vault| vault.set_lead_text(id, &text, &base))
}

/// Open again (D208): its links stay, and none of them is the one that resolved it.
#[tauri::command]
fn reopen_lead(app: AppHandle, core: State<'_, Core>, id: Uuid) -> Answer<()> {
    write(&app, &core, |vault| vault.reopen_lead(id))
}

/// Re-open's Undo: resolved again, by the link and at the time it had.
#[tauri::command]
fn undo_reopen(app: AppHandle, core: State<'_, Core>, id: Uuid) -> Answer<()> {
    write(&app, &core, |vault| vault.undo_reopen(id))
}

/// To Trash with its links (D53).
#[tauri::command]
fn delete_lead(app: AppHandle, core: State<'_, Core>, id: Uuid) -> Answer<()> {
    write(&app, &core, |vault| vault.delete(Kind::Lead, id))
}

#[tauri::command]
fn restore_lead(app: AppHandle, core: State<'_, Core>, id: Uuid) -> Answer<()> {
    write(&app, &core, |vault| vault.restore(Kind::Lead, id))
}

/// The links of a paper (its own and its findings') or of a lead, newest first (D200). A link whose
/// other end is in Trash stays out.
#[tauri::command]
fn links(core: State<'_, Core>, node: NodeRef) -> Answer<Vec<Link>> {
    core.with(|vault| vault.links(node))
}

/// What Link to… offers (LinkTarget, D199): your papers by title, author and year, each followed by
/// its findings that match, then leads by their claim. With an empty query, the papers of `recent`
/// in that order, topped up to 5 with the newest saved. Left out: `from`, its paper and that paper's
/// findings.
#[tauri::command]
fn link_targets(
    core: State<'_, Core>,
    from: NodeRef,
    query: String,
    recent: Vec<Uuid>,
) -> Answer<Vec<LinkTarget>> {
    core.with(|vault| vault.link_targets(from, &query, &recent))
}

/// Links two ends (F-07). A paper or a finding linked to an open lead resolves it, from either end
/// and with any type (D208). Refused: a type the two already share, or an end linked to itself.
#[tauri::command]
fn create_link(
    app: AppHandle,
    core: State<'_, Core>,
    from: NodeRef,
    to: NodeRef,
    kind: LinkType,
    note: String,
) -> Answer<LinkMade> {
    write(&app, &core, |vault| {
        vault.create_link(from, to, kind, &note)
    })
}

/// Change type… and Swap direction (D200): the link keeps its place and its date.
#[tauri::command]
fn change_link(
    app: AppHandle,
    core: State<'_, Core>,
    id: Uuid,
    kind: LinkType,
    swap: bool,
    note: Option<String>,
    base: String,
) -> Answer<()> {
    write(&app, &core, |vault| {
        vault.change_link(id, kind, swap, note.as_deref(), &base)
    })
}

#[tauri::command]
fn set_link_note(
    app: AppHandle,
    core: State<'_, Core>,
    id: Uuid,
    note: String,
    base: String,
) -> Answer<()> {
    write(&app, &core, |vault| vault.set_link_note(id, &note, &base))
}

/// To Trash. A lead it resolved is open again (D208); restoring it resolves that lead again.
#[tauri::command]
fn delete_link(app: AppHandle, core: State<'_, Core>, id: Uuid) -> Answer<()> {
    write(&app, &core, |vault| vault.delete_link(id))
}

#[tauri::command]
fn restore_link(app: AppHandle, core: State<'_, Core>, id: Uuid) -> Answer<()> {
    write(&app, &core, |vault| vault.restore_link(id))
}

/// A paper's attachments (its own and its findings') or a lead's: found via first, then newest first.
#[tauri::command]
fn attachments(core: State<'_, Core>, node: NodeRef) -> Answer<Vec<Attachment>> {
    core.with(|vault| vault.attachments(node))
}

/// Keeps a link (D202): nothing is fetched from the page. Refused with the words to show: "That
/// isn't a link. A link starts with http:// or https://." or "This link is already attached."
#[tauri::command]
fn attach_link(
    app: AppHandle,
    core: State<'_, Core>,
    owner: NodeRef,
    url: String,
    found_via: bool,
) -> Answer<Attachment> {
    write(&app, &core, |vault| {
        vault.attach_link(owner, &url, found_via)
    })
}

// These two carry whole images, so they run off the main thread, which draws the window.

/// Keeps an image (PNG, JPEG, WebP or GIF, checked by its content) by its SHA-256 (docs/03).
/// `data`: the file, base64. `null`: it isn't one of those.
#[tauri::command(async)]
fn attach_image(
    app: AppHandle,
    core: State<'_, Core>,
    owner: NodeRef,
    name: String,
    data: String,
) -> Answer<Option<Attachment>> {
    let data = BASE64.decode(data).map_err(|e| e.to_string())?;
    write(&app, &core, |vault| vault.attach_image(owner, &name, &data))
}

/// What an `<img>` shows an attached image from; refused when the file is missing or damaged.
#[tauri::command(async)]
fn attachment_image(core: State<'_, Core>, id: Uuid) -> Answer<String> {
    let (mime, (_, data)) =
        core.with(|vault| Ok((vault.attachment(id)?.mime, vault.image(id)?)))?;
    Ok(format!("data:{mime};base64,{}", BASE64.encode(data)))
}

/// A link in your browser, an image in your image viewer.
#[tauri::command]
fn open_attachment(app: AppHandle, core: State<'_, Core>, id: Uuid) -> Answer<()> {
    if let Some(url) = core.with(|vault| vault.attachment(id))?.url {
        return open_link(app, url);
    }
    let (file, _) = core.with(|vault| vault.image(id))?;
    app.opener()
        .open_path(file.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_caption(
    app: AppHandle,
    core: State<'_, Core>,
    id: Uuid,
    caption: String,
    base: String,
) -> Answer<()> {
    write(&app, &core, |vault| vault.set_caption(id, &caption, &base))
}

/// Not Trash (F-13): Undo is the toast's.
#[tauri::command]
fn remove_attachment(app: AppHandle, core: State<'_, Core>, id: Uuid) -> Answer<()> {
    write(&app, &core, |vault| vault.delete(Kind::Attachment, id))
}

#[tauri::command]
fn restore_attachment(app: AppHandle, core: State<'_, Core>, id: Uuid) -> Answer<()> {
    write(&app, &core, |vault| vault.restore_attachment(id))
}

/// What in your vault belongs with a paper (F-11, D201): at most 5, the closest first. Papers,
/// findings and open leads; never the paper itself, its findings, what's linked to them, what you
/// marked not related to it, or Trash. It answers within a second, with what has been read by then.
#[tauri::command(async)]
fn related(core: State<'_, Core>, paper: Uuid) -> Answer<Vec<RelatedItem>> {
    core.reader.wait_for(&core.vault, paper);
    core.with(|vault| vault.related(paper, core.reader.model()))
}

/// Links a suggestion, as `createLink` from the paper to it (`swap`: the other way round), and logs
/// the answer (D66).
#[tauri::command]
#[expect(
    clippy::too_many_arguments,
    reason = "the interface sends each by name"
)]
fn link_related(
    app: AppHandle,
    core: State<'_, Core>,
    paper: Uuid,
    context: SuggestedIn,
    shown: Shown,
    kind: LinkType,
    swap: bool,
    note: String,
) -> Answer<LinkMade> {
    write(&app, &core, |vault| {
        vault.link_related(paper, context, shown, kind, swap, &note)
    })
}

// These three tell nobody: nothing else on the screen shows them.

/// Not related: never suggested for that paper again. Logged.
#[tauri::command]
fn dismiss_related(
    core: State<'_, Core>,
    paper: Uuid,
    context: SuggestedIn,
    shown: Shown,
) -> Answer<()> {
    core.with(|vault| vault.dismiss_related(paper, context, shown))
}

/// Not related's Undo.
#[tauri::command]
fn restore_related(core: State<'_, Core>, paper: Uuid, node: NodeRef) -> Answer<()> {
    core.with(|vault| vault.restore_related(paper, node))
}

/// Logs the suggestions that were on the screen and got no answer, when you leave the paper.
#[tauri::command]
fn ignore_related(
    core: State<'_, Core>,
    paper: Uuid,
    context: SuggestedIn,
    shown: Vec<Shown>,
) -> Answer<()> {
    core.with(|vault| vault.ignore_related(paper, context, &shown))
}

/// How far the reading model has come. `ReadingEvent` says when it moves on.
#[tauri::command]
fn reading(core: State<'_, Core>) -> Answer<Reading> {
    Ok(core.reader.now())
}

/// Vault search (F-10, D211): every word, by its stem and without its accents, or the meaning. In
/// `category`, only what's filed there, and with `sub` in its sub-categories; leads stay out then.
#[tauri::command(async)]
fn search_vault(
    core: State<'_, Core>,
    query: String,
    category: Option<Uuid>,
    sub: bool,
) -> Answer<VaultFound> {
    let vector = core.reader.query(&query);
    let meaning = core.reader.model().zip(vector.as_deref());
    core.with(|vault| vault.search(&query, meaning, category, sub))
}

/// Everything the map draws (F-12), in one answer.
#[tauri::command]
fn map(core: State<'_, Core>) -> Answer<VaultMap> {
    core.with(|vault| vault.map())
}

/// Where dots sit now (D73): sent when the layout settles or a drag ends, never per frame. All of
/// them in one write. The map shows them already, so nothing is told to ask again.
#[tauri::command]
fn save_places(core: State<'_, Core>, places: Vec<Placed>) -> Answer<()> {
    core.with(|vault| vault.save_places(&places))
}

/// The map's Leads layer, on or off (D195): one of the settings that will sync (D234).
#[tauri::command]
fn show_leads(core: State<'_, Core>, shown: bool) -> Answer<()> {
    core.with(|vault| vault.show_leads(shown))
}

#[tauri::command(async)]
fn stats(core: State<'_, Core>) -> Answer<Stats> {
    core.with(|vault| vault.stats())
}

/// Everything you deleted by itself in the last 30 days, last deleted first (D241). Not what went
/// with something else, nor notes and attachments (D214).
#[tauri::command(async)]
fn trash(core: State<'_, Core>) -> Answer<Vec<TrashItem>> {
    core.with(|vault| vault.trash())
}

/// Brings it back, with what it belongs to when that's in Trash too (D241).
#[tauri::command]
fn restore_from_trash(app: AppHandle, core: State<'_, Core>, item: TrashRef) -> Answer<Restored> {
    write(&app, &core, |vault| vault.restore_from_trash(item))
}

/// Undo of a Restore: deletes exactly these again, so their 30 days start again (D245).
#[tauri::command]
fn undo_restore(app: AppHandle, core: State<'_, Core>, brought: Vec<TrashRef>) -> Answer<()> {
    write(&app, &core, |vault| vault.undo_restore(&brought))
}

#[tauri::command(async)]
fn holdings(core: State<'_, Core>) -> Answer<Holdings> {
    core.with(|vault| vault.holdings())
}

/// Windows' own dialogs (D249). The phone has none of these yet: a folder can't be picked there, and
/// a file it picks has no path.
mod ask {
    use super::*;

    /// Where to write an export called `name`. `None`: you closed it.
    #[cfg(not(target_os = "android"))]
    pub fn place(app: &AppHandle, format: ExportFormat, name: &str) -> Option<PathBuf> {
        let (kind, extension) = match format {
            ExportFormat::Markdown => {
                let folder = dialog(app).blocking_pick_folder()?.into_path().ok()?;
                return Some(folder.join(name));
            }
            ExportFormat::Vault => ("BioVault", "zip"),
            ExportFormat::BibTex => ("BibTeX", "bib"),
            ExportFormat::Ris => ("RIS", "ris"),
        };
        let file = dialog(app)
            .set_file_name(name)
            .add_filter(kind, &[extension]);
        file.blocking_save_file()?.into_path().ok()
    }

    /// Which zip to import.
    #[cfg(not(target_os = "android"))]
    pub fn zip(app: &AppHandle) -> Option<PathBuf> {
        let file = dialog(app).add_filter("BioVault", &["zip"]);
        file.blocking_pick_file()?.into_path().ok()
    }

    #[cfg(not(target_os = "android"))]
    fn dialog(app: &AppHandle) -> tauri_plugin_dialog::FileDialogBuilder<tauri::Wry> {
        let dialog = tauri_plugin_dialog::DialogExt::dialog(app).file();
        match app.get_webview_window("main") {
            Some(window) => dialog.set_parent(&window),
            None => dialog,
        }
    }

    #[cfg(target_os = "android")]
    pub fn place(_: &AppHandle, _: ExportFormat, _: &str) -> Option<PathBuf> {
        None
    }

    #[cfg(target_os = "android")]
    pub fn zip(_: &AppHandle) -> Option<PathBuf> {
        None
    }
}

/// Passes on how far a job is: when it starts, when its size is known, at its end, and between those
/// at most four times a second.
fn paced(mut tell: impl FnMut(f64, f64)) -> impl FnMut(f64, f64) {
    let mut last: Option<(Instant, f64, f64)> = None;
    move |done, total| {
        let due = |(at, was, of): (Instant, f64, f64)| {
            of != total || (done == total && was != done) || at.elapsed().as_millis() >= 250
        };
        if last.is_none_or(due) {
            last = Some((Instant::now(), done, total));
            tell(done, total);
        }
    }
}

/// Asks where with Windows' own dialog, then writes it (D242, docs/12). Answers when it's over; one
/// at a time.
#[tauri::command(async)]
fn export(app: AppHandle, core: State<'_, Core>, format: ExportFormat) -> Answer<Exported> {
    let _one = core.exporting.start()?;
    let name = core.with(|vault| vault.export_name(format))?;
    let Some(to) = ask::place(&app, format, &name) else {
        return Ok(Exported::Cancelled);
    };
    let mut at = paced(|done, total| {
        let _ = ExportEvent {
            format,
            done,
            total,
        }
        .emit(&app);
    });
    at(0.0, 0.0);
    let export = core.with(|vault| vault.export(format, &version(&app)))?;
    let mut job = Job {
        stop: &core.exporting.stop,
        at: &mut at,
    };
    let (end, path) = export.write(&to, &mut job);
    if let Some(path) = path {
        lock(&core.exported).insert(format, path);
        if format == ExportFormat::Vault {
            let _ = core.with(|vault| vault.exported_at(now_ms()));
        }
    }
    Ok(end)
}

#[tauri::command]
fn cancel_export(core: State<'_, Core>) {
    core.exporting.stop.store(true, Ordering::Relaxed);
}

/// Show in folder: the last file this format wrote since BioVault started.
#[tauri::command]
fn show_export(app: AppHandle, core: State<'_, Core>, format: ExportFormat) -> Answer<()> {
    let path = lock(&core.exported).get(&format).cloned();
    let path = path.ok_or("nothing was exported yet")?;
    app.opener()
        .reveal_item_in_dir(path)
        .map_err(|e| e.to_string())
}

/// Tells the interface how far a check or an import is.
fn tell_import(app: &AppHandle, step: ImportStep) -> impl FnMut(f64, f64) {
    paced(move |done, total| {
        let percent = (100.0 * done / total) as u8;
        let _ = ImportEvent { step, percent }.emit(app);
    })
}

/// Asks which zip with Windows' own dialog, then reads and checks it, writing nothing (D243,
/// docs/12). `null`: you closed the dialog. What it found is what `import_vault` takes.
#[tauri::command(async)]
fn choose_import(app: AppHandle, core: State<'_, Core>) -> Answer<Option<ImportCheck>> {
    let _one = core.importing.start()?;
    *lock(&core.checked) = None;
    let Some(path) = ask::zip(&app) else {
        return Ok(None);
    };
    let mut job = Job {
        stop: &core.importing.stop,
        at: &mut tell_import(&app, ImportStep::Checking),
    };
    let found = import::check(&path, &mut job).map_err(|e| errors::say(&*e))?;
    let mut checked = lock(&core.checked);
    match found {
        // Unless Cancel came just as it finished.
        Some((says, file)) if !core.importing.stop.load(Ordering::Relaxed) => {
            *checked = file;
            Ok(Some(says))
        }
        _ => Ok(None),
    }
}

/// Imports the zip `choose_import` checked last: all of it, or nothing.
#[tauri::command(async)]
fn import_vault(app: AppHandle, core: State<'_, Core>) -> Answer<Imported> {
    let _one = core.importing.start()?;
    let file = lock(&core.checked).take().ok_or("no zip was checked")?;
    let mut job = Job {
        stop: &core.importing.stop,
        at: &mut tell_import(&app, ImportStep::Importing),
    };
    let done = core.with(|vault| vault.import(&file, &mut job))?;
    if let Imported::Done { .. } = done {
        *lock(&core.sources) = None; // the email may be the file's now
        let _ = VaultChanged.emit(&app);
    }
    Ok(done)
}

/// Stops an import that runs, or lets go of the zip that was checked.
#[tauri::command]
fn cancel_import(core: State<'_, Core>) {
    core.importing.stop.store(true, Ordering::Relaxed);
    *lock(&core.checked) = None;
}

/// Opens `THIRD_PARTY_NOTICES.txt`, installed beside BioVault, in your text editor (D239).
#[tauri::command]
fn open_notices(app: AppHandle) -> Answer<()> {
    let folder = app.path().resource_dir().map_err(|e| e.to_string())?;
    let file = folder.join("THIRD_PARTY_NOTICES.txt");
    match file.exists() {
        true => open_path(&app, &file),
        false => Err("the notices file isn't there".into()),
    }
}

fn now_ms() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0.0, |d| d.as_millis() as f64)
}

#[cfg(test)]
mod tests {
    #[test]
    fn how_far_it_is_comes_at_once_and_then_four_times_a_second() {
        let mut told = Vec::new();
        let mut at = super::paced(|done, _| told.push(done));
        at(-1.0, 0.0); // started, with nothing known yet
        for done in 0..50 {
            at(f64::from(done), 50.0);
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        at(50.0, 50.0); // the end is always told, once
        at(50.0, 50.0);
        drop(at);
        assert_eq!(told[..2], [-1.0, 0.0]);
        assert!((4..=5).contains(&told.len()), "{told:?}");
        assert_eq!(told.iter().filter(|done| **done == 50.0).count(), 1);
    }

    #[test]
    fn only_web_links_leave_the_app() {
        for url in ["https://a.org", "http://a.org", "Https://a.org/X"] {
            assert!(super::is_web(url), "{url}");
        }
        for url in [
            "file:///C:/a.exe",
            "javascript:alert(1)//https://a.org",
            "httpsx://a",
            "",
        ] {
            assert!(!super::is_web(url), "{url}");
        }
    }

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
