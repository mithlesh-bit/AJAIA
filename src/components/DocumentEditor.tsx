"use client";

import { Highlight } from "@tiptap/extension-highlight";
import { Placeholder } from "@tiptap/extension-placeholder";
import { TextAlign } from "@tiptap/extension-text-align";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { canEdit } from "@/lib/access";
import { ApiError, api, copyText, docUrl, timeAgo } from "@/lib/client";
import { downloadDocumentPdf } from "@/lib/pdf";
import type { DocumentDetail, PublicUser } from "@/lib/documents";
import { useHydrated, useMediaQuery } from "./hooks";
import { Icon } from "./Icon";
import { PAGE, PAGED_QUERY, Pagination, pageStride } from "./pagination";
import { ShareDialog } from "./ShareDialog";
import { useToast } from "./Toast";
import { AvatarStack, RoleBadge, Spinner, UserMenu } from "./ui";
import { buttonClass } from "./styles";
import { Toolbar } from "./Toolbar";

type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";
type Patch = { title?: string; content?: string };

const AUTOSAVE_MS = 800;

export function DocumentEditor({ initialDoc, user }: { initialDoc: DocumentDetail; user: PublicUser }) {
  const toast = useToast();
  const [doc, setDoc] = useState(initialDoc);
  const [title, setTitle] = useState(initialDoc.title);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState(initialDoc.updatedAt);
  const [shareOpen, setShareOpen] = useState(false);
  const editable = canEdit(doc.role);

  // Page-by-page (A4) layout on screens wide enough for a sheet; pageless on phones, like Docs' mobile app.
  const paged = useMediaQuery(PAGED_QUERY);
  const [pages, setPages] = useState(1);
  useEffect(() => {
    window.dispatchEvent(new Event("ajaia:repaginate"));
  }, [paged]);

  // Save pipeline: edits accumulate in `pending`; one request in flight at a time;
  // every save carries the last version we saw so the server can reject stale writes.
  const pending = useRef<Patch>({});
  const version = useRef(initialDoc.version);
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const blocked = useRef(false); // set after a conflict: stop saving until reload
  const flushRef = useRef<() => void>(() => {}); // lets a finished save schedule the next one

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (inFlight.current || blocked.current) return;
    const patch = pending.current;
    if (patch.title === undefined && patch.content === undefined) return;

    pending.current = {};
    inFlight.current = true;
    setSaveState("saving");
    try {
      const saved = await api<DocumentDetail>(`/api/documents/${initialDoc.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...patch, version: version.current }),
      });
      version.current = saved.version;
      setLastSavedAt(saved.updatedAt);
      setDoc((d) => ({ ...d, title: saved.title, version: saved.version, updatedAt: saved.updatedAt }));
      setSaveError(null);
      const more = pending.current.title !== undefined || pending.current.content !== undefined;
      setSaveState(more ? "dirty" : "saved");
      if (more) timer.current = setTimeout(() => flushRef.current(), AUTOSAVE_MS);
    } catch (err) {
      pending.current = { ...patch, ...pending.current }; // keep unsaved edits
      if (err instanceof ApiError && err.status === 409) {
        blocked.current = true;
        setSaveState("conflict");
      } else {
        setSaveState("error");
      }
      setSaveError((err as Error).message);
    } finally {
      inFlight.current = false;
    }
  }, [initialDoc.id]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const queue = useCallback(
    (patch: Patch) => {
      Object.assign(pending.current, patch);
      if (blocked.current) return;
      setSaveState("dirty");
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, AUTOSAVE_MS);
    },
    [flush],
  );

  const editor = useEditor({
    immediatelyRender: false, // SSR-safe: render the editor only on the client
    editable,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: !editable, autolink: true } }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Highlight,
      Placeholder.configure({ placeholder: editable ? "Start writing, or type # for a heading…" : "This document is empty." }),
      Pagination.configure({ onPageCount: setPages }),
    ],
    content: initialDoc.content,
    editorProps: { attributes: { class: "doc-content", "aria-label": "Document body" } },
    onUpdate: ({ editor: e }) => queue({ content: e.getHTML() }),
  });

  // Ctrl/Cmd+S saves immediately; warn before leaving with unsaved changes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        flush();
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pending.current.title !== undefined || pending.current.content !== undefined || inFlight.current) {
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [flush]);

  // Flush any pending edits when navigating away inside the app.
  useEffect(() => () => void flush(), [flush]);

  function onTitleChange(value: string) {
    setTitle(value);
    const trimmed = value.trim();
    if (trimmed) queue({ title: trimmed });
  }

  function onTitleBlur() {
    if (!title.trim()) setTitle(doc.title); // empty titles aren't allowed; restore the saved one
    else flush();
  }

  // Browsers name the saved PDF after document.title, so use the doc's title while printing.
  const pageTitle = title.trim() || doc.title;
  useEffect(() => {
    document.title = `${pageTitle} · Ajaia Docs`;
    const before = () => (document.title = pageTitle);
    const after = () => (document.title = `${pageTitle} · Ajaia Docs`);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, [pageTitle]);

  /** Downloads a real A4 PDF (text, not an image) built in the browser. Ctrl+P printing also works. */
  const [pdfBusy, setPdfBusy] = useState(false);
  async function downloadPdf() {
    setPdfBusy(true);
    try {
      await flush();
      const html = editor ? editor.getHTML() : doc.content;
      await downloadDocumentPdf({ title: pageTitle, html, owner: doc.owner.name });
      toast("PDF downloaded");
    } catch (err) {
      console.error(err);
      toast("Couldn't create the PDF. Please try again.", "error");
    } finally {
      setPdfBusy(false);
    }
  }

  async function copyLink() {
    const ok = await copyText(docUrl(doc.id));
    toast(ok ? "Link copied" : "Couldn't copy the link", ok ? "success" : "error");
  }

  const people = [doc.owner, ...doc.shares.map((s) => s.user)];

  return (
    <div className="flex min-h-dvh flex-1 flex-col">
      {/* ---------- Header ---------- */}
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur-md print:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-6">
          <Link
            href="/"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-black/[0.04] hover:text-ink"
            aria-label="Back to documents"
            title="Back to documents"
          >
            <Icon name="arrowLeft" size={20} />
          </Link>
          <div className="min-w-0 flex-1">
            <input
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              onBlur={onTitleBlur}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || !editor) return;
                // Enter moves into the body, like Docs. Focus the editor directly (the title's
                // blur, and with it the title save, happens as a result); TipTap's focus command
                // defers to the next frame and lost the first keystrokes in production.
                e.preventDefault();
                editor.view.focus();
                editor.commands.setTextSelection(1);
              }}
              readOnly={!editable}
              maxLength={200}
              aria-label="Document title"
              className="w-full truncate rounded-lg bg-transparent px-1.5 py-0.5 text-[17px] font-bold outline-none transition hover:bg-black/[0.03] focus:bg-surface focus:ring-2 focus:ring-brand/30 read-only:hover:bg-transparent sm:text-lg"
            />
            <div className="flex min-w-0 items-center gap-2 px-1.5 text-xs text-muted">
              {doc.role !== "owner" && <RoleBadge role={doc.role} />}
              {editable ? (
                <SaveIndicator state={saveState} lastSavedAt={lastSavedAt} onRetry={flush} />
              ) : (
                <span className="truncate">Shared by {doc.owner.name}</span>
              )}
              {doc.importedFrom && (
                <span className="hidden truncate md:inline">
                  · <Icon name="upload" size={11} className="inline -translate-y-px" /> {doc.importedFrom}
                </span>
              )}
            </div>
          </div>

          <div className="hidden sm:block">
            <AvatarStack users={people} size={30} />
          </div>
          <button
            onClick={downloadPdf}
            disabled={pdfBusy}
            title="Download as PDF"
            aria-label="Download as PDF"
            className={`${buttonClass("ghost")} shrink-0 rounded-full max-lg:w-10 max-lg:px-0`}
          >
            {pdfBusy ? <Spinner /> : <Icon name="download" size={18} />}
            <span className="max-lg:hidden">PDF</span>
          </button>
          {doc.role === "owner" ? (
            <button onClick={() => setShareOpen(true)} className={`${buttonClass("primary")} shrink-0 rounded-full max-sm:w-10 max-sm:px-0`}>
              <Icon name={doc.linkAccess.enabled ? "globe" : "userPlus"} size={17} />
              <span className="max-sm:hidden">Share</span>
            </button>
          ) : (
            <button onClick={copyLink} className={`${buttonClass("secondary")} shrink-0 rounded-full max-sm:w-10 max-sm:px-0`} title="Copy link">
              <Icon name="link" size={16} />
              <span className="max-sm:hidden">Copy link</span>
            </button>
          )}
          <UserMenu user={user} />
        </div>
      </header>

      {saveState === "conflict" && (
        <div role="alert" className="border-b border-amber-200 bg-amber-50 print:hidden">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-2.5 text-sm text-amber-900 sm:flex-row sm:items-center sm:px-6">
            <Icon name="alert" size={18} className="hidden sm:block" />
            <span className="flex-1">{saveError} Your latest edits are still on screen; copy anything you need first.</span>
            <button
              onClick={() => {
                pending.current = {}; // the user chose to discard; skip the "leave page?" prompt
                window.location.reload();
              }}
              className="inline-flex h-8 items-center self-start rounded-xl bg-amber-600 px-3 text-[13px] font-semibold text-white hover:bg-amber-700">
              Reload
            </button>
          </div>
        </div>
      )}

      {/* ---------- Toolbar / notice ---------- */}
      <div className="sticky top-[65px] z-30 px-2 pt-3 sm:px-6 print:hidden">
        <div className="mx-auto max-w-[860px]">
          {editable ? (
            editor && <Toolbar editor={editor} />
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/95 px-4 py-2.5 text-sm text-amber-900 backdrop-blur">
              <Icon name="eye" size={18} />
              <span>
                You can view this document. Ask <b>{doc.owner.name}</b> for edit access to make changes.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ---------- Page ---------- */}
      <main className="flex-1 px-0 pb-28 pt-3 sm:px-6 sm:pt-5 print:p-0">
        <article
          data-layout={paged ? "pages" : "pageless"}
          className={
            paged
              ? "paged-doc relative mx-auto"
              : "mx-auto min-h-[75vh] max-w-[860px] bg-surface px-5 py-8 sm:rounded-2xl sm:border sm:border-line sm:px-14 sm:py-14 sm:shadow-[var(--shadow-card)] lg:px-20 print:min-h-0 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none"
          }
          style={paged ? { minHeight: pages * pageStride - PAGE.gap } : undefined}
        >
          {paged &&
            Array.from({ length: pages }, (_, i) => (
              <span key={i} className="page-number" style={{ top: i * pageStride + PAGE.height - 44 }} aria-hidden>
                {i + 1}
              </span>
            ))}
          {/* Only on paper: the title and owner, since the app header isn't printed. */}
          <div className="mb-8 hidden border-b border-line pb-4 print:block">
            <p className="font-serif text-[26pt] font-semibold leading-tight">{pageTitle}</p>
            <p className="mt-1 text-[9pt] text-muted">
              {doc.owner.name} · Ajaia Docs
            </p>
          </div>
          {editor ? (
            <EditorContent editor={editor} />
          ) : (
            <div className="doc-content" dangerouslySetInnerHTML={{ __html: initialDoc.content }} />
          )}
        </article>
      </main>

      {editor && <WordCount editor={editor} pages={paged ? pages : null} />}
      {shareOpen && <ShareDialog doc={doc} onChange={setDoc} onClose={() => setShareOpen(false)} />}
    </div>
  );
}

function WordCount({ editor, pages }: { editor: Editor; pages: number | null }) {
  const words = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const text = e.state.doc.textContent.trim();
      return text ? text.split(/\s+/).length : 0;
    },
  });
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-20 hidden print:!hidden rounded-full border border-line bg-surface/90 px-3 py-1.5 text-xs font-medium text-muted shadow-sm backdrop-blur md:block">
      {pages !== null && `${pages} ${pages === 1 ? "page" : "pages"} · `}
      {words} {words === 1 ? "word" : "words"}
    </div>
  );
}

function SaveIndicator({ state, lastSavedAt, onRetry }: { state: SaveState; lastSavedAt: string; onRetry: () => void }) {
  const hydrated = useHydrated();
  const dot = (color: string, pulse = false) => (
    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${color} ${pulse ? "animate-pulse" : ""}`} aria-hidden />
  );
  if (state === "saving") return <span className="flex items-center gap-1.5">{dot("bg-brand", true)} Saving…</span>;
  if (state === "dirty") return <span className="flex items-center gap-1.5">{dot("bg-amber-400")} Edited</span>;
  if (state === "conflict") return <span className="flex items-center gap-1.5 font-semibold text-amber-700">{dot("bg-amber-500")} Not saved</span>;
  if (state === "error")
    return (
      <span className="flex items-center gap-1.5 text-red-600">
        {dot("bg-red-500")} Save failed ·{" "}
        <button onClick={onRetry} className="font-semibold underline">
          Retry
        </button>
      </span>
    );
  return (
    <span className="flex items-center gap-1.5" title={hydrated ? new Date(lastSavedAt).toLocaleString() : undefined}>
      {dot("bg-emerald-500")} Saved{hydrated ? ` ${timeAgo(lastSavedAt)}` : ""}
    </span>
  );
}
