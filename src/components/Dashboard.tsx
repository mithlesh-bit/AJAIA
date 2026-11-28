"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { api, copyText, docUrl, timeAgo } from "@/lib/client";
import type { DocumentDetail, DocumentSummary, PublicUser } from "@/lib/documents";
import { useHydrated } from "./hooks";
import { Icon, type IconName } from "./Icon";
import { Select } from "./Select";
import { useToast } from "./Toast";
import { Avatar, ConfirmDialog, Logo, Menu, MenuItem, RoleBadge, Spinner, UserMenu } from "./ui";
import { buttonClass } from "./styles";

type Lists = { owned: DocumentSummary[]; shared: DocumentSummary[] };
type Filter = "all" | "owned" | "shared";
type Sort = "recent" | "title";
type View = "grid" | "list";

const ACCEPT = ".txt,.md,.markdown,.docx";
const MAX_BYTES = 2 * 1024 * 1024;
const SUPPORTED = /\.(txt|md|markdown|docx)$/i;

const FILTERS: { id: Filter; label: string; short: string; icon: IconName }[] = [
  { id: "all", label: "All documents", short: "All", icon: "layout" },
  { id: "owned", label: "Owned by me", short: "Mine", icon: "user" },
  { id: "shared", label: "Shared with me", short: "Shared", icon: "users" },
];

export function Dashboard({ user, initialLists }: { user: PublicUser; initialLists: Lists | null }) {
  const router = useRouter();
  const toast = useToast();
  const hydrated = useHydrated();
  const fileInput = useRef<HTMLInputElement>(null);
  // Rendered with server data, so the list shows immediately; refreshed quietly on mount.
  const [lists, setLists] = useState<Lists | null>(initialLists);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [view, setView] = useState<View>("grid");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<"create" | "import" | null>(null);
  const [dragging, setDragging] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<DocumentSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deleteDoc = setPendingDelete;

  const fetchLists = useCallback(
    () => api<Lists>("/api/documents").then(setLists, (err: Error) => setLoadError(err.message)),
    [],
  );

  // Fetch on the client so returning via browser Back always shows fresh data.
  useEffect(() => {
    fetchLists();
  }, [fetchLists]);

  // Remember the grid/list preference per browser.
  useEffect(() => {
    try {
      const saved = localStorage.getItem("ajaia:view");
      if (saved === "grid" || saved === "list") setView(saved); // eslint-disable-line react-hooks/set-state-in-effect
    } catch {}
  }, []);
  function changeView(v: View) {
    setView(v);
    try {
      localStorage.setItem("ajaia:view", v);
    } catch {}
  }

  const docs = useMemo(() => {
    if (!lists) return [];
    const base =
      filter === "owned" ? lists.owned : filter === "shared" ? lists.shared : [...lists.owned, ...lists.shared];
    const q = query.trim().toLowerCase();
    const found = q
      ? base.filter((d) => `${d.title} ${d.preview} ${d.owner.name}`.toLowerCase().includes(q))
      : base;
    return [...found].sort((a, b) =>
      sort === "title" ? a.title.localeCompare(b.title) : b.updatedAt.localeCompare(a.updatedAt),
    );
  }, [lists, filter, query, sort]);

  // One hop: /docs/new creates the doc on the server and redirects into it, while the
  // editor skeleton shows instantly.
  function createDoc() {
    setBusy("create");
    router.push("/docs/new");
  }

  async function importFile(file: File) {
    // Fast client-side checks; the server re-validates everything.
    if (!SUPPORTED.test(file.name)) return toast("Unsupported file. Use .txt, .md or .docx", "error");
    if (file.size > MAX_BYTES) return toast("That file is larger than 2 MB", "error");
    setBusy("import");
    try {
      const form = new FormData();
      form.append("file", file);
      const doc = await api<DocumentDetail>("/api/documents/import", { method: "POST", body: form });
      toast(`Imported “${doc.title}”`);
      router.push(`/docs/${doc.id}`);
    } catch (err) {
      toast((err as Error).message, "error");
      setBusy(null);
    }
  }

  // Our own confirm dialog: window.confirm() is silently blocked in many embedded browsers/webviews.
  async function confirmDelete() {
    const doc = pendingDelete;
    if (!doc) return;
    setDeleting(true);
    try {
      await api(`/api/documents/${doc.id}`, { method: "DELETE" });
      setLists((l) => l && { ...l, owned: l.owned.filter((d) => d.id !== doc.id) });
      toast(`Deleted “${doc.title}”`);
      setPendingDelete(null);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setDeleting(false);
    }
  }

  async function copyLink(doc: DocumentSummary) {
    const ok = await copyText(docUrl(doc.id));
    toast(ok ? "Link copied" : "Couldn't copy the link", ok ? "success" : "error");
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) importFile(file);
  }

  const counts = { all: (lists?.owned.length ?? 0) + (lists?.shared.length ?? 0), owned: lists?.owned.length ?? 0, shared: lists?.shared.length ?? 0 };
  const firstName = user.name.split(" ")[0];

  return (
    <div
      className="flex min-h-dvh flex-1"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <input
        ref={fileInput}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) importFile(file);
        }}
      />

      {/* ---------- Sidebar (desktop) ---------- */}
      <aside className="sticky top-0 hidden h-dvh w-[264px] shrink-0 flex-col border-r border-line bg-surface/70 px-4 py-5 backdrop-blur lg:flex">
        <div className="px-2">
          <Logo />
        </div>
        <div className="mt-7 space-y-2">
          <button onClick={createDoc} disabled={busy !== null} className={`${buttonClass("primary", "lg")} brand-gradient w-full`}>
            {busy === "create" ? <Spinner /> : <Icon name="plus" size={18} strokeWidth={2.4} />} New document
          </button>
          <button onClick={() => fileInput.current?.click()} disabled={busy !== null} className={`${buttonClass("secondary")} w-full`}>
            {busy === "import" ? <Spinner /> : <Icon name="upload" size={16} />} Import file
          </button>
        </div>

        <nav className="mt-7 space-y-1" aria-label="Document filters">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              aria-current={filter === f.id ? "page" : undefined}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                filter === f.id ? "bg-brand-50 text-brand" : "text-ink-2 hover:bg-black/[0.03] hover:text-ink"
              }`}
            >
              <Icon name={f.icon} size={17} />
              <span className="flex-1 text-left">{f.label}</span>
              {lists && <span className={`text-xs ${filter === f.id ? "text-brand" : "text-faint"}`}>{counts[f.id]}</span>}
            </button>
          ))}
        </nav>

        <div className="mt-auto space-y-4">
          <div className="rounded-2xl border border-dashed border-line-strong bg-surface-2 p-4 text-xs leading-relaxed text-muted">
            <span className="mb-1 flex items-center gap-1.5 font-semibold text-ink-2">
              <Icon name="sparkle" size={14} className="text-brand" /> Tip
            </span>
            Drop a <b>.docx</b>, <b>.md</b> or <b>.txt</b> file anywhere on this page to turn it into a document.
          </div>
          <div className="flex items-center gap-3 rounded-2xl px-2 py-1">
            <UserMenu user={user} placement="top" align="left" />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{user.name}</div>
              <div className="truncate text-xs text-muted">{user.email}</div>
            </div>
          </div>
        </div>
      </aside>

      {/* ---------- Main ---------- */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-canvas/85 px-4 py-3 backdrop-blur lg:hidden">
          <Logo />
          <UserMenu user={user} />
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 sm:px-8 lg:pt-10">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="animate-fade-up">
              <p className="text-sm font-medium text-muted">{hydrated ? greeting() : "Welcome back"},</p>
              <h1 className="font-serif text-[34px] font-semibold leading-tight tracking-tight sm:text-[40px]">
                {firstName}
                <span className="brand-text">.</span>
              </h1>
            </div>
            <label className="relative block w-full md:w-80">
              <span className="sr-only">Search documents</span>
              <Icon name="search" size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search documents"
                className="h-11 w-full rounded-xl border border-line bg-surface pl-11 pr-3 text-sm shadow-sm outline-none transition placeholder:text-faint focus:border-brand focus:ring-4 focus:ring-brand/15"
              />
            </label>
          </div>

          {/* Quick start */}
          {!query && filter !== "shared" && (
            <section className="mt-8 grid animate-fade-up grid-cols-2 gap-3 sm:gap-4 md:max-w-xl" aria-label="Start something new">
              <QuickTile
                onClick={createDoc}
                busy={busy === "create"}
                disabled={busy !== null}
                title="Blank document"
                subtitle="Start writing"
                visual={
                  <span className="brand-gradient flex h-11 w-11 items-center justify-center rounded-2xl text-white shadow-md shadow-brand/30">
                    <Icon name="plus" size={22} strokeWidth={2.4} />
                  </span>
                }
              />
              <QuickTile
                onClick={() => fileInput.current?.click()}
                busy={busy === "import"}
                disabled={busy !== null}
                title="Import a file"
                subtitle=".docx · .md · .txt · 2 MB"
                visual={
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-coral/10 text-coral">
                    <Icon name="upload" size={20} />
                  </span>
                }
              />
            </section>
          )}

          {/* Filter chips (mobile/tablet) */}
          {/* Segmented control: three equal columns, so it never scrolls sideways */}
          <div className="mt-8 grid grid-cols-3 gap-1 rounded-2xl bg-black/[0.04] p-1 lg:hidden" role="tablist" aria-label="Document filters">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[13px] font-semibold transition ${
                  filter === f.id ? "bg-surface text-ink shadow-sm" : "text-muted"
                }`}
              >
                <span className="truncate">{f.short}</span>
                {lists && <span className={filter === f.id ? "text-brand" : "text-faint"}>{counts[f.id]}</span>}
              </button>
            ))}
          </div>

          {/* Section header */}
          <div className="mt-6 flex items-center justify-between gap-3 lg:mt-10">
            <h2 className="text-[15px] font-bold">
              {query ? `Results for “${query}”` : FILTERS.find((f) => f.id === filter)!.label}
            </h2>
            <div className="flex items-center gap-1.5">
              <Select
                label="Sort documents"
                value={sort}
                onChange={setSort}
                align="right"
                menuWidth={170}
                options={[
                  { value: "recent", label: "Last edited", icon: "clock" },
                  { value: "title", label: "Title A–Z", icon: "list" },
                ]}
                className="h-9 rounded-lg border border-line bg-surface px-2.5 text-[13px] font-semibold text-ink-2 hover:border-line-strong"
              />
              <div className="hidden rounded-lg border border-line bg-surface p-0.5 sm:flex" role="group" aria-label="Layout">
                {(["grid", "list"] as const).map((v) => (
                  <button
                    key={v}
                    onClick={() => changeView(v)}
                    aria-pressed={view === v}
                    aria-label={v === "grid" ? "Grid view" : "List view"}
                    className={`rounded-md p-1.5 ${view === v ? "bg-brand-50 text-brand" : "text-faint hover:text-ink"}`}
                  >
                    <Icon name={v === "grid" ? "layout" : "list"} size={16} />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Content */}
          <div className="mt-4">
            {loadError ? (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center text-sm text-red-700">
                {loadError}{" "}
                <button
                  onClick={() => {
                    setLoadError(null);
                    fetchLists();
                  }}
                  className="font-semibold underline"
                >
                  Retry
                </button>
              </div>
            ) : !lists ? (
              <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                {Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className="h-56 animate-pulse rounded-2xl bg-black/[0.04]" />
                ))}
              </div>
            ) : docs.length === 0 ? (
              <EmptyState filter={filter} query={query} onCreate={createDoc} />
            ) : view === "grid" ? (
              <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                {docs.map((d, i) => (
                  <DocCard key={d.id} doc={d} me={user} index={i} hydrated={hydrated} onDelete={deleteDoc} onCopy={copyLink} />
                ))}
              </ul>
            ) : (
              <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
                {docs.map((d) => (
                  <DocRow key={d.id} doc={d} me={user} hydrated={hydrated} onDelete={deleteDoc} onCopy={copyLink} />
                ))}
              </ul>
            )}
          </div>
        </main>
      </div>

      {/* ---------- Mobile FAB ---------- */}
      <div className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-5 z-40 flex flex-col items-end gap-3 lg:hidden">
        {fabOpen && (
          <div className="flex animate-fade-up flex-col items-end gap-2">
            <button
              onClick={() => {
                setFabOpen(false);
                fileInput.current?.click();
              }}
              className="flex items-center gap-2 rounded-full bg-surface px-4 py-2.5 text-sm font-semibold shadow-[var(--shadow-float)]"
            >
              <Icon name="upload" size={16} className="text-coral" /> Import file
            </button>
            <button
              onClick={() => {
                setFabOpen(false);
                createDoc();
              }}
              className="flex items-center gap-2 rounded-full bg-surface px-4 py-2.5 text-sm font-semibold shadow-[var(--shadow-float)]"
            >
              <Icon name="file" size={16} className="text-brand" /> Blank document
            </button>
          </div>
        )}
        <button
          onClick={() => setFabOpen((o) => !o)}
          aria-label={fabOpen ? "Close menu" : "Create"}
          aria-expanded={fabOpen}
          className="brand-gradient flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-[var(--shadow-float)] transition active:scale-95"
        >
          {busy ? <Spinner /> : <Icon name="plus" size={26} strokeWidth={2.4} className={`transition ${fabOpen ? "rotate-45" : ""}`} />}
        </button>
      </div>

      {pendingDelete && (
        <ConfirmDialog
          title="Delete this document?"
          body={
            <>
              <b className="text-ink">“{pendingDelete.title}”</b> will be permanently deleted for you and everyone it&apos;s
              shared with. This can&apos;t be undone.
            </>
          }
          confirmLabel="Delete"
          busy={deleting}
          onConfirm={confirmDelete}
          onCancel={() => !deleting && setPendingDelete(null)}
        />
      )}

      {/* ---------- Drop overlay ---------- */}
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-[70] flex animate-fade-in items-center justify-center bg-brand/10 p-6 backdrop-blur-sm">
          <div className="flex flex-col items-center rounded-3xl border-2 border-dashed border-brand bg-surface/95 px-10 py-12 text-center shadow-[var(--shadow-float)]">
            <span className="brand-gradient mb-4 flex h-14 w-14 items-center justify-center rounded-2xl text-white">
              <Icon name="upload" size={26} />
            </span>
            <p className="text-lg font-bold">Drop to import</p>
            <p className="mt-1 text-sm text-muted">.docx, .md or .txt, up to 2 MB</p>
          </div>
        </div>
      )}
    </div>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function QuickTile(props: { onClick: () => void; busy: boolean; disabled: boolean; title: string; subtitle: string; visual: ReactNode }) {
  return (
    <button
      onClick={props.onClick}
      disabled={props.disabled}
      className="group flex flex-col items-start gap-4 rounded-2xl border border-line bg-surface p-4 text-left shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-brand/30 disabled:opacity-60 sm:flex-row sm:items-center"
    >
      {props.busy ? (
        <span className="flex h-11 w-11 items-center justify-center text-brand">
          <Spinner />
        </span>
      ) : (
        props.visual
      )}
      <span className="min-w-0">
        <span className="block text-[15px] font-bold">{props.title}</span>
        <span className="block truncate text-xs text-muted">{props.subtitle}</span>
      </span>
    </button>
  );
}

interface ItemProps {
  doc: DocumentSummary;
  me: PublicUser;
  hydrated: boolean;
  onDelete: (d: DocumentSummary) => void;
  onCopy: (d: DocumentSummary) => void;
}

function DocActions({ doc, onDelete, onCopy }: Omit<ItemProps, "me" | "hydrated">) {
  return (
    <Menu
      label={`Actions for ${doc.title}`}
      trigger={
        <span className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-black/[0.05] hover:text-ink">
          <Icon name="more" size={20} strokeWidth={3} />
        </span>
      }
    >
      {(close) => (
        <>
          <MenuItem icon="external" onClick={() => (close(), window.open(`/docs/${doc.id}`, "_blank"))}>
            Open in new tab
          </MenuItem>
          <MenuItem icon="link" onClick={() => (close(), onCopy(doc))}>
            Copy link
          </MenuItem>
          {doc.role === "owner" && (
            <>
              <div className="my-1 h-px bg-line" />
              <MenuItem icon="trash" danger onClick={() => (close(), onDelete(doc))}>
                Delete
              </MenuItem>
            </>
          )}
        </>
      )}
    </Menu>
  );
}

function Meta({ doc, me, hydrated }: Pick<ItemProps, "doc" | "me" | "hydrated">) {
  const mine = doc.role === "owner";
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
      <Avatar user={mine ? me : doc.owner} size={18} />
      <span className="truncate">{mine ? "You" : doc.owner.name}</span>
      <span className="text-faint">·</span>
      <span className="shrink-0">{hydrated ? timeAgo(doc.updatedAt) : ""}</span>
    </span>
  );
}

function SharingHint({ doc }: { doc: DocumentSummary }) {
  if (doc.role !== "owner") return <RoleBadge role={doc.role} />;
  if (doc.linkEnabled)
    return (
      <span title="Anyone with the link" className="text-brand">
        <Icon name="globe" size={15} />
      </span>
    );
  if (doc.shareCount > 0)
    return (
      <span title={`Shared with ${doc.shareCount}`} className="flex items-center gap-1 text-xs font-semibold text-muted">
        <Icon name="users" size={15} /> {doc.shareCount}
      </span>
    );
  return null;
}

function DocCard({ index, ...props }: ItemProps & { index: number }) {
  const { doc } = props;
  return (
    <li
      className="group relative flex animate-fade-up flex-col rounded-2xl has-[[aria-expanded=true]]:z-20 border border-line bg-surface shadow-[var(--shadow-card)] transition hover:-translate-y-1 hover:border-brand/30 hover:shadow-[var(--shadow-float)] has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-brand/40"
      style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}
    >
      {/* Stretched link: the whole card opens the doc, while the menu stays a separate control. */}
      <Link href={`/docs/${doc.id}`} className="absolute inset-0 z-0 rounded-2xl outline-none" aria-label={`Open ${doc.title}`} />
      <div className="pointer-events-none flex h-full flex-col">
        {/* paper preview */}
        <div className="relative h-32 overflow-hidden rounded-t-2xl bg-gradient-to-b from-surface-2 to-canvas px-4 pt-4 sm:h-40 sm:px-5 sm:pt-5">
          <div className="doc-preview h-full rounded-t-lg bg-surface px-3 pt-3 shadow-sm ring-1 ring-line transition group-hover:-translate-y-0.5 sm:px-4 sm:pt-4">
            <p className="truncate font-serif text-[13px] font-semibold text-ink">{doc.title}</p>
            <p className="mt-1.5 line-clamp-5 text-[9.5px] leading-[1.55] text-muted sm:line-clamp-6">
              {doc.preview || <span className="italic text-faint">Empty document</span>}
            </p>
          </div>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-surface to-transparent" />
        </div>
        <div className="flex flex-1 flex-col gap-2 border-t border-line px-3.5 pb-3 pt-3 sm:px-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="line-clamp-2 text-sm font-bold leading-snug group-hover:text-brand">{doc.title}</h3>
            <div className="pointer-events-auto relative z-10 -mr-1.5 -mt-1">
              <DocActions {...props} />
            </div>
          </div>
          <div className="mt-auto flex items-center justify-between gap-2">
            <Meta {...props} />
            <span className="hidden sm:inline-flex">
              <SharingHint doc={doc} />
            </span>
          </div>
        </div>
      </div>
    </li>
  );
}

function DocRow(props: ItemProps) {
  const { doc } = props;
  return (
    <li className="group relative flex items-center gap-4 px-4 py-3 transition first:rounded-t-2xl last:rounded-b-2xl hover:bg-surface-2 has-[[aria-expanded=true]]:z-20">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand">
        <Icon name="file" size={18} />
      </span>
      <Link href={`/docs/${doc.id}`} className="min-w-0 flex-1 outline-none">
        <span className="block truncate text-sm font-bold group-hover:text-brand">{doc.title}</span>
        <span className="mt-0.5 block truncate text-xs text-muted">{doc.preview || "Empty document"}</span>
      </Link>
      <span className="hidden w-40 md:block">
        <Meta {...props} />
      </span>
      <span className="hidden w-24 justify-end sm:flex">
        <SharingHint doc={doc} />
      </span>
      <DocActions {...props} />
    </li>
  );
}

function EmptyState({ filter, query, onCreate }: { filter: Filter; query: string; onCreate: () => void }) {
  const text = query
    ? { title: "No matches", body: "Try a different word, or clear the search." }
    : filter === "shared"
      ? { title: "Nothing shared with you yet", body: "When someone invites your email or sends you a link, it shows up here." }
      : { title: "Your first document awaits", body: "Start from a blank page, or drop in a .docx, .md or .txt file." };
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-line-strong bg-surface/60 px-6 py-14 text-center">
      <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand">
        <Icon name={query ? "search" : filter === "shared" ? "inbox" : "sparkle"} size={24} />
      </span>
      <p className="font-serif text-xl font-semibold">{text.title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted">{text.body}</p>
      {!query && filter !== "shared" && (
        <button onClick={onCreate} className={`${buttonClass("primary")} mt-6`}>
          <Icon name="plus" size={16} strokeWidth={2.4} /> New document
        </button>
      )}
    </div>
  );
}
