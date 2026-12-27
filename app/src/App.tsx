// The desktop shell (S1, D102, D140, D145): a sidebar to the window's top, and beside it the title
// bar's band (D192) over the canvas. The map is one for Home, blurred behind the box, the Map page,
// and Vault and Categories, whose list pane covers its left side (S7, S8, D123). Tab goes sidebar → list pane → main area →
// paper view → a toast's action; F6 and Shift F6 jump between those regions; `/` goes to the
// search box.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { commands, type AppState } from "./bindings.gen";
import { Empty, ToastView, type Toast } from "./components/feedback";
import { Icon } from "./components/Icon";
import { Tip } from "./components/overlays";
import { TitleBar } from "./components/TitleBar";
import { duration, isTyping, landing } from "./lib/dom";
import { movesWindow } from "./lib/window";
import { SettingsDialog, type SettingsAt } from "./settings/SettingsDialog";
import { CutName } from "./components/categories";
import { APP } from "./lib/app";
import { count } from "./lib/format";
import { whenNotKept } from "./lib/kept";
import { FirstRun } from "./pages/FirstRun";
import { FindPapers } from "./pages/FindPapers";
import { Home } from "./pages/Home";
import { Inbox } from "./pages/Inbox";
import { MapPage } from "./pages/MapPage";
import {
  leaving,
  ShellContext,
  useMoments,
  useShell,
  useVault,
  withMap,
  type Page,
  type Shell,
  type Then,
} from "./state";

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [page, setPage] = useState<Page>("home");
  const [findRequest, setFindRequest] = useState<{ query: string; n: number } | null>(null);
  const [inboxRequest, setInboxRequest] = useState<Then | null>(null);
  const [mapRequest, setMapRequest] = useState<Then | null>(null);
  const [moving, setMoving] = useState<"to-map" | "to-home" | null>(null);
  const moments = useMoments();
  // One toast at a time; a new one replaces it, its number restarting the timer (D141).
  const [toast, setToast] = useState<{ toast: Toast; n: number } | null>(null);
  // Stable, so the toast's timer isn't restarted every time the shell redraws.
  const closeToast = useCallback(() => setToast(null), []);
  const [settings, setSettings] = useState<SettingsAt | null>(null);
  // The first run (S9, D235): Later puts it off until the next launch; Start greets you by name.
  const [setup, setSetup] = useState<"ask" | "later" | "started">("ask");
  const [emailSaved, setEmailSaved] = useState(false);
  const [folded, setFolded] = useState(() => localStorage.getItem("sidebar-folded") === "1");
  const [folding, setFolding] = useState(false);
  const [systemOnline, setSystemOnline] = useState(navigator.onLine);
  const [offlineReported, setOfflineReported] = useState(false);
  const [focusKey, setFocusKey] = useState(0);

  const load = useCallback(() => {
    void commands.appState().then(setState);
    void commands.settings().then(
      (s) => setEmailSaved(!!s.email),
      () => {},
    );
  }, []);
  useVault(load);

  useEffect(() => {
    const on = () => {
      setSystemOnline(true);
      setOfflineReported(false);
    };
    const off = () => setSystemOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  // Windows says "online" whenever the network is up, internet or not, so the core is asked too:
  // at launch, when the window comes back to the front, and every minute (D178).
  useEffect(() => {
    // A check on a dead connection answers late: it never overrules one asked after it.
    let asked = 0;
    let answered = 0;
    const probe = () => {
      const n = ++asked;
      void commands
        .online()
        .then((up) => {
          if (n < answered) return;
          answered = n;
          setOfflineReported(!up);
        })
        .catch(() => {});
    };
    probe();
    const every = window.setInterval(probe, 60_000);
    window.addEventListener("focus", probe);
    return () => {
      window.clearInterval(every);
      window.removeEventListener("focus", probe);
    };
  }, []);
  const online = systemOnline && !offlineReported;

  const now = useRef(page);
  const arriving = useRef<number>(undefined);
  const go = useCallback(async (to: Page, then?: Then) => {
    if (leaving.guard && !(await leaving.guard())) return;
    // Home and the map are one move apart (F8, D145): both stay on screen for its length.
    const from = now.current;
    now.current = to;
    const move = from === "home" && withMap(to) ? "to-map" : withMap(from) && to === "home";
    if (move) {
      setMoving(move === true ? "to-home" : move);
      window.clearTimeout(arriving.current);
      arriving.current = window.setTimeout(() => setMoving(null), duration("slow"));
    }
    setPage(to);
    if (to === "find" && then?.query)
      setFindRequest((r) => ({ query: then.query!, n: (r?.n ?? 0) + 1 }));
    if (to === "inbox" && (then?.paper || then?.manual || then?.lead)) setInboxRequest({ ...then });
    // Without a request the page only opens: an old one never runs again.
    if (withMap(to)) setMapRequest(then ? { ...then } : null);
    setFocusKey((n) => n + 1);
  }, []);

  const shell: Shell = useMemo(
    () => ({
      toast: (t) => setToast((now) => ({ toast: t, n: (now?.n ?? 0) + 1 })),
      go: (to, then) => void go(to, then),
      openSettings: (at) => setSettings(at ?? { section: "general" }),
      online,
      reportOffline: setOfflineReported,
      emailSaved,
      onMap: withMap(page),
    }),
    [go, online, emailSaved, page],
  );

  useEffect(() => {
    whenNotKept(shell.toast);
    return () => whenNotKept(null);
  }, [shell.toast]);

  // F6 and Shift F6 move between the regions; `/` goes to the search box (D140, D146).
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      // An open dialog keeps the focus: these all go to the page behind it (D227).
      if (document.querySelector("[aria-modal=true]")) return;
      if (e.key === "F6") {
        e.preventDefault();
        // The pane's paper view comes before Home in the page, and after it here.
        const order = ["sidebar", "pane", "main", "panel", "toast"];
        const regions = [...document.querySelectorAll<HTMLElement>("[data-region]")]
          // A hidden page, or a message with no action, has nothing to go to (D218).
          .filter((r) => !r.closest("[hidden]") && landing(r))
          .sort((a, b) => order.indexOf(a.dataset.region!) - order.indexOf(b.dataset.region!));
        if (!regions.length) return;
        const here = regions.findLastIndex((r) => r.contains(document.activeElement));
        const next = regions[(here + (e.shiftKey ? -1 : 1) + regions.length) % regions.length];
        landing(next)?.focus();
      } else if (
        // The open pane's own search is the nearest one (D211): `/`, or Ctrl F from anywhere.
        ((e.key === "/" && !isTyping(e.target) && !e.ctrlKey) ||
          (e.key.toLowerCase() === "f" && e.ctrlKey && !e.shiftKey)) &&
        !e.altKey &&
        document.querySelector(".pane-search input")
      ) {
        e.preventDefault();
        const field = document.querySelector<HTMLInputElement>(".pane-search input");
        field?.focus();
        field?.select();
      } else if (
        e.key === "/" &&
        !isTyping(e.target) &&
        !e.ctrlKey &&
        !e.altKey &&
        document.querySelector(".map-dock input") &&
        withMap(page)
      ) {
        // On the map, its docked bar (D122).
        e.preventDefault();
        document.querySelector<HTMLInputElement>(".map-dock input")?.focus();
      } else if (e.key === "/" && !isTyping(e.target) && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (page !== "home") void go("find");
        setFocusKey((n) => n + 1);
      } else if (e.key === "?" && !isTyping(e.target) && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setSettings({ section: "shortcuts" });
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [page, go]);

  const fold = () => {
    // The sidebar slides over the page during the fold; the page reflows once, at the end (D162).
    setFolding(true);
    setFolded(!folded);
    localStorage.setItem("sidebar-folded", folded ? "0" : "1");
    window.setTimeout(() => setFolding(false), duration("base"));
  };
  // A paper whose moment waits while you type still counts as in the Inbox (D184).
  const inbox = (state?.counts?.inbox ?? 0) + moments.heldDone.size;
  const rows: { page: Page; label: string; icon: string; count?: number }[] = [
    { page: "home", label: "Home", icon: "home" },
    { page: "map", label: "Map", icon: "map" },
    { page: "find", label: "Find papers", icon: "find-papers" },
    { page: "inbox", label: "Inbox", icon: "inbox", count: inbox },
    { page: "vault", label: "Vault", icon: "vault" },
    { page: "categories", label: "Categories", icon: "categories" },
  ];
  const overMap = page === "home" || withMap(page);
  // The page keeps the narrow column for the whole fold either way, so the sidebar always slides
  // over it and nothing shows through beside it: the page reflows once, when a fold starts or an
  // unfold ends (D162, D178). The rail's centred layout and the labels change only at the end.
  const rail = folded && !folding;
  const labels = !rail;
  const message = toast && <ToastView key={toast.n} toast={toast.toast} onDone={closeToast} />;

  // The first launch has the window to itself, under its title bar (S9).
  const step = !state || state.vault_error || setup !== "ask" ? "Done" : state.setup;
  // Only the frame until the vault answers: a first run would show the shell for a moment.
  if (!state || step !== "Done")
    return (
      <ShellContext.Provider value={shell}>
        <div className="shell setting-up">
          <TitleBar />
          {step !== "Done" && (
            <FirstRun
              from={step}
              onDone={(named) => {
                setSetup(named ? "started" : "later");
                load();
              }}
            />
          )}
        </div>
      </ShellContext.Provider>
    );

  return (
    <ShellContext.Provider value={shell}>
      <div
        className={`shell${folded || folding ? " folded" : ""}${setup === "ask" ? "" : " arriving"}`}
      >
        <nav
          className={`sidebar${folded ? " folded" : ""}${folding ? " folding" : ""}${rail ? " rail" : ""}`}
          aria-label={APP}
          data-region="sidebar"
        >
          <div className="sidebar-top" {...movesWindow}>
            {labels && <span className="wordmark">{APP}</span>}
            <Tip text={folded ? "Expand the sidebar" : "Collapse the sidebar"}>
              <button
                type="button"
                className="button quiet icon-only"
                aria-label={folded ? "Expand the sidebar" : "Collapse the sidebar"}
                aria-expanded={!folded}
                onClick={fold}
              >
                <Icon name="sidebar-collapse" size="m" />
              </button>
            </Tip>
          </div>
          <ul className="sidebar-rows">
            {rows.map((row) => {
              const button = (
                <button
                  type="button"
                  className="sidebar-row"
                  aria-current={page === row.page ? "page" : undefined}
                  aria-label={
                    folded
                      ? `${row.label}${row.count === undefined ? "" : `, ${row.count}`}`
                      : undefined
                  }
                  onClick={() => void go(row.page)}
                >
                  <span className="sidebar-icon">
                    <Icon name={row.icon} size="m" />
                    {rail && row.count !== undefined && (
                      <span className="rail-count">{count(row.count)}</span>
                    )}
                  </span>
                  {labels && <span className="sidebar-label">{row.label}</span>}
                  {labels && row.count !== undefined && (
                    <span className="count">{count(row.count)}</span>
                  )}
                </button>
              );
              return <li key={row.page}>{rail ? <Tip text={row.label}>{button}</Tip> : button}</li>;
            })}
          </ul>
          <div className="sidebar-foot">
            {!online &&
              (rail ? (
                <Tip
                  text="You're offline. Your vault works. Searching waits for the internet."
                  describes
                >
                  <span
                    className="offline-icon"
                    tabIndex={0}
                    role="status"
                    aria-label="You're offline"
                  >
                    <Icon name="offline" size="m" />
                  </span>
                </Tip>
              ) : (
                <div className="offline-card" role="status">
                  <Icon name="offline" />
                  <p>
                    <strong>You're offline</strong> · Your vault works. Searching waits for the
                    internet.
                  </p>
                </div>
              ))}
            <div className="sidebar-vault">
              {labels && (
                <CutName
                  className="vault-name"
                  text={state?.name ? `${state.name}'s vault` : "Your vault"}
                  path={state?.name ? `${state.name}'s vault` : "Your vault"}
                />
              )}
              <Tip text="Keyboard shortcuts" keys={["?"]}>
                <button
                  type="button"
                  className="button quiet icon-only"
                  aria-label="Keyboard shortcuts"
                  onClick={() => setSettings({ section: "shortcuts" })}
                >
                  <Icon name="keyboard" size="m" />
                </button>
              </Tip>
              <Tip text="Settings">
                <button
                  type="button"
                  className="button quiet icon-only"
                  aria-label="Settings"
                  onClick={() => setSettings({ section: "general" })}
                >
                  <Icon name="settings" size="m" />
                </button>
              </Tip>
            </div>
          </div>
        </nav>
        <TitleBar />
        <div className={`canvas${overMap ? "" : " page"}`}>
          {state?.vault_error ? (
            <main className="home" data-region="main">
              <VaultError why={state.vault_error} onOpened={load} />
            </main>
          ) : (
            <>
              <MapPage page={page} moving={moving} request={mapRequest} />
              <Home
                counts={state?.counts ? { ...state.counts, inbox } : null}
                active={page === "home"}
                moving={moving}
                focusKey={focusKey}
                name={state?.name ?? null}
                named={setup === "started"}
              />
              <FindPapers active={page === "find"} request={findRequest} focusKey={focusKey} />
              <Inbox
                active={page === "inbox"}
                request={inboxRequest}
                anyPapers={(state?.counts?.papers ?? 0) > 0}
              />
            </>
          )}
          {!settings && message}
        </div>
      </div>
      {settings && (
        <SettingsDialog
          key={settings.section}
          at={settings}
          version={state?.version ?? ""}
          toast={message}
          onRename={(category) => {
            setSettings(null);
            void go("categories", { rename: category });
          }}
          onClose={() => setSettings(null)}
        />
      )}
    </ShellContext.Provider>
  );
}

/** The vault itself (D159): why it couldn't be opened, Try again, and the way to its folder. */
function VaultError({ why, onOpened }: { why: string; onOpened: () => void }) {
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState(why);
  const shell = useShell();
  const retry = () => {
    setBusy(true);
    commands
      .retryVault()
      .then(onOpened, (again: unknown) => setReason(String(again)))
      .finally(() => setBusy(false));
  };
  return (
    <div role="alert">
      <Empty
        icon="error"
        error
        title="Your vault couldn't be opened"
        actions={
          <>
            <button
              type="button"
              className="button primary"
              aria-busy={busy || undefined}
              onClick={() => !busy && retry()}
            >
              Try again
            </button>
            <button
              type="button"
              className="button secondary"
              onClick={() =>
                void commands
                  .showVaultFolder()
                  .catch(() => shell.toast({ text: "Couldn't open the folder.", icon: "error" }))
              }
            >
              <Icon name="open-external" />
              Show the vault's folder
            </button>
          </>
        }
      >
        {reason}
      </Empty>
    </div>
  );
}
