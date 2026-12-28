// Attachments (C14, D202): links and images kept with a paper, a finding or a lead. Nothing is
// fetched from a link: a row shows its address and your words. Images are copied into the vault;
// over 20 MB asks first. The viewer shows them large.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { commands, type Attachment, type NodeRef } from "../bindings.gen";
import { trapTab } from "../lib/dom";
import { useLeaving } from "../lib/leaving";
import { failure, kept, opened, reasonOf, undone } from "../lib/kept";
import { address, fileSize, imageLine, imageTypes, isLink, LARGE } from "../lib/links";
import { useShell } from "../state";
import { Empty, Notice } from "./feedback";
import { Section } from "./Frame";
import { Icon, Spinner } from "./Icon";
import { addItems, type AddRequest } from "./attachmentMenu";
import { WordsField } from "./Links";
import { MenuButton, Tip, type MenuItem } from "./overlays";
import { ADD, useRowGrid } from "./rowGrid";
import { APP } from "../lib/app";

const notALink = "That isn't a link. A link starts with http:// or https://.";
const takes = Object.keys(imageTypes).join(",");

/** The Attachments section of a paper or a lead. */
export function AttachmentsSection({
  owner,
  attachments,
}: {
  owner: NodeRef;
  attachments: Attachment[];
}) {
  const [add, setAdd] = useState<AddRequest>(null);
  const [reveal, setReveal] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const [files, setFiles] = useState<{ files: File[]; n: number } | null>(null);
  const over = useFileDrop(root, (dropped) => {
    setFiles((f) => ({ files: dropped, n: (f?.n ?? 0) + 1 }));
    // Dropped anywhere on the view: bring the new row, or why there is none, on screen.
    root.current?.scrollIntoView?.({ block: "center" });
  });
  // Somewhere to land, even with the section folded.
  const [wasOver, setWasOver] = useState(over);
  if (over !== wasOver) {
    setWasOver(over);
    if (over) setReveal(reveal + 1);
  }
  const own = attachments.filter((a) => a.owner.kind === owner.kind && a.owner.id === owner.id);
  const thing = owner.kind === "Lead" ? "lead" : "paper";
  return (
    <div ref={root}>
      <Section
        kind="attachments"
        label="Attachments"
        count={own.length}
        reveal={reveal + (add?.n ?? 0)}
        action={
          <MenuButton
            label="Add an attachment"
            text="Attachment"
            icon="add"
            className="button quiet small"
            items={addItems((what) => setAdd((a) => ({ what, n: (a?.n ?? 0) + 1 })))}
          />
        }
      >
        {over && (
          <div className="drop-target">
            <Icon name="image" size="l" />
            <strong>Drop to attach to this {thing}</strong>
            <span>PNG, JPEG, WebP or GIF</span>
          </div>
        )}
        <div hidden={over}>
          <AttachmentRows
            owner={owner}
            attachments={own}
            add={add}
            files={files}
            empty={
              owner.kind === "Lead" ? (
                <Empty compact icon="attachment" title="No attachments">
                  Add where you heard it: a link, or an image of it.
                </Empty>
              ) : (
                <Empty compact icon="attachment" title="No attachments">
                  Add a link or an image. You can also paste or drop an image here.
                </Empty>
              )
            }
          />
        </div>
      </Section>
    </div>
  );
}

/** Files dragged over the paper view land in its Attachments, wherever they're dropped (D202). */
function useFileDrop(inside: RefObject<HTMLElement | null>, onFiles: (files: File[]) => void) {
  const [over, setOver] = useState(false);
  const drop = useRef(onFiles);
  // Layout effects, here and for the paste below: once it shows, it takes a drop or a paste.
  useLayoutEffect(() => {
    drop.current = onFiles;
  });
  useLayoutEffect(() => {
    const panel = inside.current?.closest<HTMLElement>(".paper-panel");
    if (!panel) return;
    const files = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const on = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      setOver(true);
    };
    const off = (e: DragEvent) => {
      if (!panel.contains(e.relatedTarget as Node | null)) setOver(false);
    };
    const land = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      setOver(false);
      drop.current([...(e.dataTransfer?.files ?? [])]);
    };
    panel.addEventListener("dragover", on);
    panel.addEventListener("dragleave", off);
    panel.addEventListener("drop", land);
    return () => {
      panel.removeEventListener("dragover", on);
      panel.removeEventListener("dragleave", off);
      panel.removeEventListener("drop", land);
    };
  }, [inside]);
  return over;
}

const base64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("unreadable"));
    reader.readAsDataURL(file);
  });

/** The rows, with what adding shows under them: the link field, an image on its way, a notice. */
export function AttachmentRows({
  owner,
  attachments,
  add,
  files,
  empty,
}: {
  owner: NodeRef;
  attachments: Attachment[];
  add: AddRequest;
  /** Files dropped on the paper view. */
  files?: { files: File[]; n: number } | null;
  empty?: React.ReactNode;
}) {
  const shell = useShell();
  const [linking, setLinking] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [coming, setComing] = useState<{ key: number; name: string }[]>([]);
  const [notices, setNotices] = useState<{ key: number; file: File; large: boolean }[]>([]);
  const next = useRef(0);
  const picker = useRef<HTMLInputElement>(null);
  const images = attachments.filter((a) => a.kind === "Image");
  const { kind, id } = owner;

  const again = useRef<(file: File) => void>(() => {});
  const keep = useCallback(
    async (file: File) => {
      const key = ++next.current;
      setComing((c) => [...c, { key, name: file.name }]);
      try {
        const kept = await commands.attachImage({ kind, id }, file.name, await base64(file));
        // Its content isn't an image it can keep, whatever its name says.
        if (!kept) setNotices((n) => [...n, { key, file, large: false }]);
      } catch (why) {
        shell.toast(failure(why, `Couldn't add ${file.name}.`, () => again.current(file)));
      }
      setComing((c) => c.filter((x) => x.key !== key));
    },
    [kind, id, shell],
  );
  useEffect(() => {
    again.current = (file) => void keep(file);
  });
  const take = useCallback(
    (list: File[]) => {
      for (const file of list) {
        if (!imageTypes[file.type])
          setNotices((n) => [...n, { key: ++next.current, file, large: false }]);
        else if (file.size > LARGE)
          setNotices((n) => [...n, { key: ++next.current, file, large: true }]);
        else void keep(file);
      }
    },
    [keep],
  );
  // What was asked from outside, once each.
  const [asked, setAsked] = useState(add?.n ?? 0);
  if (add && add.n !== asked) {
    setAsked(add.n);
    if (add.what === "link") setLinking(true);
  }
  const shown = useRef(add?.n ?? 0);
  useEffect(() => {
    if (!add || add.n === shown.current) return;
    shown.current = add.n;
    if (add.what === "image") picker.current?.click();
  }, [add]);
  const taken = useRef(0);
  useEffect(() => {
    if (!files || files.n === taken.current) return;
    taken.current = files.n;
    take(files.files);
  }, [files, take]);

  // The link just added in the field has the focus once its row shows.
  const [added, setAdded] = useState<string | null>(null);
  const attachLink = (url: string) => commands.attachLink({ kind, id }, url, false);
  // Ctrl V anywhere in its section, or on its finding, but not in a field (D202).
  const root = useRef<HTMLDivElement>(null);
  const paste = useRef<(e: ClipboardEvent) => void>(() => {});
  useLayoutEffect(() => {
    paste.current = (e) => {
      if ((e.target as HTMLElement).closest("input,textarea")) return;
      const pasted = [...(e.clipboardData?.files ?? [])];
      const text = e.clipboardData?.getData("text").trim() ?? "";
      if (!pasted.length && !isLink(text)) return;
      e.preventDefault();
      if (pasted.length) take(pasted);
      else void kept(() => attachLink(text), NO_LINK);
    };
  });
  useLayoutEffect(() => {
    const host = root.current?.closest<HTMLElement>(".finding, .paper-section") ?? root.current;
    const on = (e: ClipboardEvent) => paste.current(e);
    host?.addEventListener("paste", on);
    return () => host?.removeEventListener("paste", on);
  }, []);
  const byId = (a: string) => attachments.find((x) => x.id === a);
  const nameOf = (a: Attachment) => (a.kind === "Image" ? a.name : address(a.url ?? "").site);
  const open = (a: Attachment) => {
    if (a.kind === "Image") setViewing(a.id);
    else void opened(commands.openAttachment(a.id));
  };
  const remove = (a: Attachment) =>
    void kept(() => commands.removeAttachment(a.id), `Couldn't remove ${nameOf(a)}.`).then(() =>
      shell.toast({
        text: `Removed ${nameOf(a)}`,
        action: {
          label: "Undo",
          undo: true,
          // Refused when the same link was added again meanwhile: the core says so.
          run: () => undone(() => commands.restoreAttachment(a.id)),
        },
      }),
    );
  const grid = useRowGrid({
    open: (a) => byId(a) && open(byId(a)!),
    edit: setEditing,
    remove: (a) => byId(a) && remove(byId(a)!),
  });
  useEffect(() => {
    const row = added && root.current?.querySelector<HTMLElement>(`[data-key="${added}"]`);
    if (!row) return;
    row.focus();
    setAdded(null);
  }, [added, attachments]);
  const dismiss = (key: number) => setNotices((n) => n.filter((x) => x.key !== key));
  const quiet = !linking && !coming.length && !notices.length;

  return (
    <div
      ref={root}
      className="attachments"
      onKeyDown={(e) => {
        if (e.key === "Escape" && notices.length && !e.defaultPrevented) {
          e.preventDefault();
          setNotices([]);
        }
      }}
    >
      {!attachments.length && quiet && empty}
      {attachments.length > 0 && (
        <div role="grid" aria-label="Attachments" className="attachment-rows" {...grid.props}>
          {attachments.map((a) => (
            <AttachmentRow
              key={a.id}
              attachment={a}
              name={nameOf(a)}
              editing={editing === a.id}
              onEdit={(on) => setEditing(on ? a.id : null)}
              onOpen={() => open(a)}
              onRemove={() => grid.remove(a.id)}
            />
          ))}
        </div>
      )}
      {coming.map((c) => (
        <div key={c.key} className="attachment-row coming" role="status">
          <span className="thumbnail">
            <Spinner />
          </span>
          <div className="attachment-body">
            <span className="attachment-name">{c.name}</span>
            <span className="link-meta">Adding…</span>
          </div>
        </div>
      ))}
      {linking && (
        <LinkField
          onAdd={async (url) => {
            const { id } = await attachLink(url);
            setLinking(false);
            setAdded(id);
          }}
          onCancel={() => {
            root.current?.closest(".paper-section")?.querySelector<HTMLElement>(ADD)?.focus();
            setLinking(false);
          }}
        />
      )}
      {notices.map((n) =>
        n.large ? (
          <Notice
            key={n.key}
            tone="warning"
            actions={
              <button
                type="button"
                className="button quiet small"
                onClick={() => {
                  dismiss(n.key);
                  void keep(n.file);
                }}
              >
                Add anyway
              </button>
            }
          >
            {n.file.name} is {fileSize(n.file.size)}. Large images make your vault bigger and slower
            to copy to your other devices.
          </Notice>
        ) : (
          <Notice key={n.key} tone="danger">
            {n.file.name} isn't an image. {APP} takes PNG, JPEG, WebP and GIF here; PDFs come later.
          </Notice>
        ),
      )}
      <input
        ref={picker}
        type="file"
        accept={takes}
        multiple
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          take([...(e.target.files ?? [])]);
          // The same file again counts as a new choice.
          e.target.value = "";
        }}
      />
      {viewing && images.length > 0 && (
        <Viewer
          images={images}
          first={viewing}
          onClose={() => {
            setViewing(null);
            grid.ref.current?.querySelector<HTMLElement>(`[data-key="${viewing}"]`)?.focus();
          }}
        />
      )}
    </div>
  );
}

/** One row (AttachmentRow): a link's address, or an image's thumbnail and its line; your words. */
function AttachmentRow({
  attachment: a,
  name,
  editing,
  onEdit,
  onOpen,
  onRemove,
}: {
  attachment: Attachment;
  name: string;
  editing: boolean;
  onEdit: (on: boolean) => void;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const shell = useShell();
  const picture = useImage(a.kind === "Image" ? a.id : null);
  const link = a.kind === "Link" ? address(a.url ?? "") : null;
  const browser = link && `Open ${link.site} in your browser`;
  const items: MenuItem[] = [
    { label: "Open", keys: "Enter", onSelect: () => onOpen() },
    { label: "Edit caption", keys: "F2", onSelect: () => onEdit(true) },
  ];
  if (link)
    items.push({
      label: "Copy link",
      onSelect: () => {
        void navigator.clipboard.writeText(a.url ?? "");
        shell.toast({ text: "Copied the link", icon: "check" });
      },
    });
  items.push({
    label: "Remove",
    icon: "delete",
    keys: "Del",
    danger: true,
    separatorBefore: true,
    onSelect: () => onRemove(),
  });
  return (
    <div
      role="row"
      data-key={a.id}
      tabIndex={-1}
      aria-label={link ? `${a.found_via ? "Found via " : ""}${link.site}${link.rest}` : a.name}
      className="attachment-row"
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest(".row-actions,textarea")) onOpen();
      }}
    >
      {link ? (
        <span className="attachment-mark">
          <Icon name="attachment" size="m" />
        </span>
      ) : (
        <Thumbnail {...picture} />
      )}
      <div role="gridcell" className="attachment-body">
        <span className="attachment-name">
          {a.found_via && <span className="found-via">Found via </span>}
          {name}
        </span>
        {link ? (
          link.rest && <span className="link-meta one-line">{link.rest}</span>
        ) : (
          <span className={`link-meta${picture.broken ? " stronger" : ""}`}>
            {picture.broken ? broken : imageLine(a)}
          </span>
        )}
        {editing ? (
          <WordsField
            label="Caption"
            start={a.caption}
            version={a.caption_version}
            placeholder="What it shows, in your words"
            save={(caption, base) => commands.setCaption(a.id, caption, base)}
            onDone={() => onEdit(false)}
          />
        ) : (
          a.caption && <span className="attachment-caption">{a.caption}</span>
        )}
      </div>
      <div role="gridcell" className="row-actions">
        {link && (
          <Tip text="Open in your browser">
            <button
              type="button"
              className="button quiet icon-only small"
              aria-label={browser!}
              onClick={() => onOpen()}
            >
              <Icon name="open-external" />
            </button>
          </Tip>
        )}
        <MenuButton
          label="More"
          icon="more"
          className="button quiet icon-only small"
          items={items}
        />
      </div>
    </div>
  );
}

const NO_LINK = "Couldn't add the link.";
/** A refusal's words are the core's, to show as they are, beside the field. */
const said = (why: unknown) => reasonOf(why) ?? `${NO_LINK} Nothing changed.`;

/** The field a link is pasted into, checked on Add and never while you type (C2, D202). */
export function LinkField({
  help = "Paste a link to a page: a thread, a dataset, a figure online.",
  onAdd,
  onCancel,
}: {
  help?: string;
  onAdd: (url: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    field.current?.focus();
    field.current?.scrollIntoView?.({ block: "nearest" });
  }, []);
  const add = () => {
    if (!isLink(url)) return setError(notALink);
    onAdd(url.trim()).catch((why: unknown) => setError(said(why)));
  };
  return (
    <form
      className={`attachment-link${error ? " invalid" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onCancel();
        }
      }}
    >
      <div className="attachment-link-row">
        <input
          ref={field}
          className="text-field"
          aria-label="Link"
          aria-invalid={!!error}
          placeholder="Paste a link"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError(null);
          }}
        />
        <button type="submit" className="button secondary small">
          Add
        </button>
        <button type="button" className="button quiet small" onClick={onCancel}>
          Cancel
        </button>
      </div>
      <p className={`form-note${error ? " error" : ""}`} role={error ? "alert" : undefined}>
        {error ? (
          <>
            <Icon name="error" />
            {error}
          </>
        ) : (
          help
        )}
      </p>
    </form>
  );
}

type Picture = { src: string | null; broken: boolean; fail: () => void };

/** Where an image in the vault shows from; `broken` when it can't be shown. */
function useImage(id: string | null): Picture {
  const [state, setState] = useState<{ id: string | null; src: string | null; broken: boolean }>({
    id,
    src: null,
    broken: false,
  });
  useEffect(() => {
    if (!id) return;
    let current = true;
    commands.attachmentImage(id).then(
      (src) => current && setState({ id, src, broken: false }),
      () => current && setState({ id, src: null, broken: true }),
    );
    return () => {
      current = false;
    };
  }, [id]);
  const now = state.id === id ? state : { src: null, broken: false };
  return {
    src: now.src,
    broken: now.broken,
    fail: () => setState({ id, src: null, broken: true }),
  };
}

const broken = "Couldn't open this image. It may be damaged.";

function Thumbnail({ src, broken: bad, fail }: Picture) {
  return (
    <span className="thumbnail">
      {bad ? (
        <Icon name="warning" size="m" />
      ) : (
        src && <img src={src} alt="" onError={fail} draggable={false} />
      )}
    </span>
  );
}

/** The viewer (D202): the image at its largest that fits, your words, ← → between the images. */
function Viewer({
  images,
  first,
  onClose,
}: {
  images: Attachment[];
  first: string;
  onClose: () => void;
}) {
  const [id, setId] = useState(first);
  const root = useRef<HTMLDivElement>(null);
  const shut = useRef<HTMLButtonElement>(null);
  // Its width and height, once it has loaded.
  const [seen, setSeen] = useState<{ id: string; size: string } | null>(null);
  const at = Math.max(
    0,
    images.findIndex((a) => a.id === id),
  );
  const image = images[at];
  const { src, broken: bad, fail } = useImage(image.id);
  useLayoutEffect(() => shut.current?.focus(), []);
  const scrim = useRef<HTMLDivElement>(null);
  useLeaving(scrim, "base-exit");
  const go = (by: number) => {
    const to = images[at + by];
    if (to) setId(to.id);
  };
  return (
    <div
      ref={scrim}
      className="scrim"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={root}
        role="dialog"
        aria-modal="true"
        aria-label={image.name}
        tabIndex={-1}
        className="viewer"
        // Its keys and clicks are its own: the row under it doesn't open again.
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          trapTab(e, root.current);
          const keys: Record<string, () => void> = {
            Escape: onClose,
            ArrowLeft: () => go(-1),
            ArrowRight: () => go(1),
          };
          if (keys[e.key]) {
            e.preventDefault();
            keys[e.key]();
          }
          e.stopPropagation();
        }}
      >
        <div className="viewer-bar">
          <span className="attachment-name">{image.name}</span>
          {images.length > 1 && (
            <span className="link-meta">
              {at + 1} of {images.length}
            </span>
          )}
          <span className="viewer-actions">
            <Tip text="Open in your image viewer">
              <button
                type="button"
                className="button quiet icon-only"
                aria-label="Open in your image viewer"
                onClick={() =>
                  void opened(commands.openAttachment(image.id), "Couldn't open the image.")
                }
              >
                <Icon name="open-external" />
              </button>
            </Tip>
            <Tip text="Close" keys={["Esc"]}>
              <button
                ref={shut}
                type="button"
                className="button quiet icon-only"
                aria-label="Close"
                onClick={onClose}
              >
                <Icon name="close" />
              </button>
            </Tip>
          </span>
        </div>
        <div className="viewer-image">
          {bad ? (
            <Empty compact icon="warning">
              {broken}
            </Empty>
          ) : (
            src && (
              <img
                src={src}
                alt={image.caption || image.name}
                onError={fail}
                onLoad={(e) => {
                  const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                  setSeen({ id: image.id, size: `${w} × ${h}` });
                }}
              />
            )
          )}
        </div>
        {image.caption && <p className="attachment-caption whole">{image.caption}</p>}
        <p className="link-meta">{imageLine(image, seen?.id === image.id ? seen.size : null)}</p>
      </div>
    </div>
  );
}
