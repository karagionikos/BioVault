// Settings (S11, D234): everything you can set, and what the app says about itself, in one dialog
// over whatever you were doing. Its sections on the left, the open one on the right, one size for all;
// no Save (D236). It replaces step 1.3's form and the shortcuts' own dialog.

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { commands, type SettingsForm } from "../bindings.gen";
import { Unread } from "../components/feedback";
import { Dialog } from "../components/overlays";
import { useImporting } from "../exporting";
import { About } from "./About";
import { ExportImport } from "./ExportImport";
import { General } from "./General";
import { Shortcuts } from "./Shortcuts";
import { fieldId, type Field } from "./fields";
import { SourcesKeys } from "./SourcesKeys";
import { StatsSection } from "./StatsSection";
import { TrashSection } from "./TrashSection";

const sections = [
  { id: "general", name: "General" },
  { id: "sources", name: "Sources and keys" },
  { id: "shortcuts", name: "Keyboard shortcuts" },
  { id: "stats", name: "Stats" },
  { id: "export", name: "Export and import" },
  { id: "trash", name: "Trash" },
  { id: "about", name: "About" },
] as const;
export type Section = (typeof sections)[number]["id"];
/** Where Settings opens: a section, and with `field` the caret in it. */
export type SettingsAt = { section: Section; field?: Field };

export function SettingsDialog({
  at,
  version,
  toast,
  onRename,
  onClose,
}: {
  at: SettingsAt;
  version: string;
  /** The shell's message: inside, so it's over the scrim and Tab reaches it. */
  toast: ReactNode;
  /** A restored category's Rename: Settings closes, the Categories pane opens on it (D181). */
  onRename: (category: string) => void;
  onClose: () => void;
}) {
  const [section, setSection] = useState<Section>(at.section);
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const importing = useImporting();
  const body = useRef<HTMLDivElement>(null);
  const stop = useRef<(() => Promise<boolean>) | null>(null);
  const stopped = useRef(false);
  // The kept values, read again whenever a section with fields opens.
  useEffect(() => {
    let on = true;
    commands.settings().then(
      (f) => on && setForm(f),
      () => on && setFailed(true),
    );
    return () => {
      on = false;
      setForm(null);
      setFailed(false);
    };
  }, [section, tries]);
  // From a notice's link: the caret goes to the field it's about, once it's there.
  const field = useRef(at.field);
  useEffect(() => {
    if (!form || !field.current) return;
    document.getElementById(fieldId(field.current))?.focus();
    field.current = undefined;
  }, [form]);
  // Hairlines above and below while the right side scrolls.
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = body.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const look = () => setScrolls(el.scrollHeight > el.clientHeight + 1);
    const watch = new ResizeObserver(look);
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    return () => watch.disconnect();
  }, [section]);

  const close = async () => {
    if (importing) return;
    // An email that isn't kept is said once; the next Close leaves the old one in use (D236).
    if (stop.current && !(await stop.current()) && !stopped.current) {
      stopped.current = true;
      document.getElementById(fieldId("email"))?.focus();
      return;
    }
    // A field you're still in is kept as you leave it.
    (document.activeElement as HTMLElement | null)?.blur();
    onClose();
  };
  const open = (id: Section) => {
    setSection(id);
    body.current?.scrollTo?.({ top: 0 });
  };
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    const now = sections.findIndex((s) => s.id === section);
    const last = sections.length - 1;
    const to = {
      ArrowDown: now === last ? 0 : now + 1,
      ArrowUp: now ? now - 1 : last,
      Home: 0,
      End: last,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    open(sections[to].id);
    e.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")[to].focus();
  };

  const name = sections.find((s) => s.id === section)!.name;
  return (
    <Dialog
      title="Settings"
      size="settings"
      initial="[role=tab][aria-selected=true]"
      onCancel={() => void close()}
      footer={
        <button
          type="button"
          className="button secondary"
          aria-disabled={importing || undefined}
          onClick={() => void close()}
        >
          Close
        </button>
      }
    >
      <div className={`settings-main${scrolls ? " scrolls" : ""}`}>
        <div
          className="settings-sections"
          role="tablist"
          aria-orientation="vertical"
          aria-label="Settings"
          onKeyDown={keys}
        >
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              id={`settings-tab-${s.id}`}
              aria-selected={s.id === section}
              aria-controls="settings-body"
              tabIndex={s.id === section ? 0 : -1}
              className="settings-tab"
              onClick={() => open(s.id)}
            >
              {s.name}
            </button>
          ))}
        </div>
        <div
          ref={body}
          id="settings-body"
          className="settings-body"
          role="tabpanel"
          aria-label={name}
          // The list of shortcuts has nothing to stop at, and scrolls: the keys reach it here.
          tabIndex={section === "shortcuts" ? 0 : undefined}
        >
          <div>
            {failed && (section === "general" || section === "sources") && (
              <Unread
                compact
                title="Couldn't open your settings"
                onRetry={() => setTries((n) => n + 1)}
              />
            )}
            {section === "general" && form && <General form={form} />}
            {section === "sources" && form && <SourcesKeys form={form} stopRef={stop} />}
            {section === "shortcuts" && <Shortcuts />}
            {section === "stats" && <StatsSection />}
            {section === "export" && <ExportImport />}
            {section === "trash" && <TrashSection onRename={onRename} />}
            {section === "about" && <About version={version} />}
          </div>
        </div>
      </div>
      {toast}
    </Dialog>
  );
}
