// The desktop shell (S1, D102, D140, D145): a sidebar to the window's top, and beside it the title
// bar's band (D192) over the canvas. Until the map
// renderer (step 1.7) the canvas is the plain dotted ground, with no Map row (D111). Vault and
// Categories open the list pane over it (S8, D186). Tab goes sidebar → list pane → main area →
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
import { SettingsDialog } from "./dialogs/SettingsDialog";
import { ShortcutsDialog } from "./dialogs/ShortcutsDialog";
import { count } from "./lib/format";
import { FindPapers } from "./pages/FindPapers";
import { Home } from "./pages/Home";
import { Inbox } from "./pages/Inbox";
import { ListPane } from "./pages/ListPane";
import {
  leaving,
  ShellContext,
  useMoments,
  useVault,
  type Page,
  type Shell,
  type Then,
} from "./state";

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [page, setPage] = useState<Page>("home");
  const [findRequest, setFindRequest] = useState<{ query: string; n: number } | null>(null);
  const [inboxRequest, setInboxRequest] = useState<Then | null>(null);
  const [listRequest, setListRequest] = useState<Then | null>(null);
  const moments = useMoments();
  // One toast at a time; a new one replaces it, its number restarting the timer (D141).
  const [toast, setToast] = useState<{ toast: Toast; n: number } | null>(null);
  // Stable, so the toast's timer isn't restarted every time the shell redraws.
  const closeToast = useCallback(() => setToast(null), []);
  const [settings, setSettings] = useState<"launch" | "gear" | null>(null);
  const [emailSaved, setEmailSaved] = useState(false);
  const [folded, setFolded] = useState(() => localStorage.getItem("sidebar-folded") === "1");
  const [folding, setFolding] = useState(false);
  const [systemOnline, setSystemOnline] = useState(navigator.onLine);
  const [offlineReported, setOfflineReported] = useState(false);
  const [focusKey, setFocusKey] = useState(0);
  const [shortcuts, setShortcuts] = useState(false);

  // Step 1.3's form opens at launch while the email is missing (D151, D178).
  const askedAtLaunch = useRef(false);
  const load = useCallback(() => {
    void commands.appState().then((s) => {
      setState(s);
      if (s.settings_needed && !askedAtLaunch.current) {
        askedAtLaunch.current = true;
        setSettings("launch");
      }
    });
    void commands.settings().then((s) => setEmailSaved(!!s.saved.email));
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

  const go = useCallback(async (to: Page, then?: Then) => {
    if (leaving.guard && !(await leaving.guard())) return;
    setPage(to);
    if (to === "find" && then?.query)
      setFindRequest((r) => ({ query: then.query!, n: (r?.n ?? 0) + 1 }));
    if (to === "inbox" && (then?.paper || then?.manual || then?.lead)) setInboxRequest({ ...then });
    // Without a request the pane only opens: an old one never runs again.
    if (to === "categories" || to === "vault") setListRequest(then ? { ...then } : null);
    setFocusKey((n) => n + 1);
  }, []);

  const shell: Shell = useMemo(
    () => ({
      toast: (t) => setToast((now) => ({ toast: t, n: (now?.n ?? 0) + 1 })),
      go: (to, then) => void go(to, then),
      openSettings: () => setSettings("gear"),
      online,
      reportOffline: setOfflineReported,
      emailSaved,
    }),
    [go, online, emailSaved],
  );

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
      } else if (e.key === "/" && !isTyping(e.target) && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (page !== "home") void go("find");
        setFocusKey((n) => n + 1);
      } else if (e.key === "?" && !isTyping(e.target) && !e.ctrlKey && !e.altKey) {
        // The shortcuts list (D178), until Settings take it over (S11).
        e.preventDefault();
        setShortcuts(true);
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
    { page: "find", label: "Find papers", icon: "find-papers" },
    { page: "inbox", label: "Inbox", icon: "inbox", count: inbox },
    { page: "vault", label: "Vault", icon: "vault" },
    { page: "categories", label: "Categories", icon: "categories" },
  ];
  const overHome = page === "home" || page === "vault" || page === "categories";
  // The page keeps the narrow column for the whole fold either way, so the sidebar always slides
  // over it and nothing shows through beside it: the page reflows once, when a fold starts or an
  // unfold ends (D162, D178). The rail's centred layout and the labels change only at the end.
  const rail = folded && !folding;
  const labels = !rail;

  return (
    <ShellContext.Provider value={shell}>
      <div className={`shell${folded || folding ? " folded" : ""}`}>
        <nav
          className={`sidebar${folded ? " folded" : ""}${folding ? " folding" : ""}${rail ? " rail" : ""}`}
          aria-label="BioVault"
          data-region="sidebar"
        >
          <div className="sidebar-top" {...movesWindow}>
            {labels && <span className="wordmark">BioVault</span>}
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
              {labels && <span className="vault-name">Your vault</span>}
              <Tip text="Keyboard shortcuts" keys={["?"]}>
                <button
                  type="button"
                  className="button quiet icon-only"
                  aria-label="Keyboard shortcuts"
                  onClick={() => setShortcuts(true)}
                >
                  <Icon name="keyboard" size="m" />
                </button>
              </Tip>
              <Tip text="Sources and keys">
                <button
                  type="button"
                  className="button quiet icon-only"
                  aria-label="Sources and keys"
                  onClick={() => setSettings("gear")}
                >
                  <Icon name="settings" size="m" />
                </button>
              </Tip>
            </div>
          </div>
        </nav>
        <TitleBar />
        <div className={`canvas${overHome ? "" : " page"}`}>
          {state?.vault_error ? (
            <main className="home" data-region="main">
              <Empty icon="error" error title="Your vault couldn't be opened">
                {state.vault_error}
              </Empty>
            </main>
          ) : (
            <>
              {/* Before Home, so Tab reaches the pane first (D140). */}
              {(page === "vault" || page === "categories") && (
                <ListPane view={page} request={listRequest} onClose={() => void go("home")} />
              )}
              <Home
                counts={state?.counts ? { ...state.counts, inbox } : null}
                active={page === "home"}
                shown={overHome}
                focusKey={focusKey}
              />
              <FindPapers active={page === "find"} request={findRequest} focusKey={focusKey} />
              <Inbox
                active={page === "inbox"}
                request={inboxRequest}
                anyPapers={(state?.counts?.papers ?? 0) > 0}
              />
            </>
          )}
          {toast && <ToastView key={toast.n} toast={toast.toast} onDone={closeToast} />}
        </div>
      </div>
      {shortcuts && <ShortcutsDialog onClose={() => setShortcuts(false)} />}
      {settings && (
        <SettingsDialog
          atLaunch={settings === "launch"}
          onClose={() => {
            setSettings(null);
            load();
          }}
        />
      )}
    </ShellContext.Provider>
  );
}
