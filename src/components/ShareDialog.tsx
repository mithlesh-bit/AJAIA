"use client";

import { useState, type FormEvent } from "react";
import type { ShareRole } from "@/lib/access";
import { api, copyText, docUrl } from "@/lib/client";
import type { DocumentDetail } from "@/lib/documents";
import { Icon } from "./Icon";
import { Select, type SelectOption } from "./Select";
import { useToast } from "./Toast";
import { Avatar, Sheet, Spinner } from "./ui";
import { buttonClass } from "./styles";

interface Props {
  doc: DocumentDetail;
  onChange: (doc: DocumentDetail) => void;
  onClose: () => void;
}

const selectClass = "h-9 shrink-0 rounded-lg px-2 text-[13px] font-semibold text-ink-2 hover:bg-surface-2";

const ROLE_OPTIONS: SelectOption<ShareRole>[] = [
  { value: "editor", label: "Can edit", description: "Make changes and rename", icon: "pencil" },
  { value: "viewer", label: "Can view", description: "Read only, can't change anything", icon: "eye" },
];

export function ShareDialog({ doc, onChange, onClose }: Props) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("editor");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function run<T>(key: string, action: () => Promise<T>): Promise<T | null> {
    setBusy(key);
    setError(null);
    try {
      return await action();
    } catch (err) {
      setError((err as Error).message);
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function invite(e: FormEvent) {
    e.preventDefault();
    const target = email.trim().toLowerCase();
    const res = await run("invite", () =>
      api<{ doc: DocumentDetail; emailSent: boolean | null }>(`/api/documents/${doc.id}/shares`, {
        method: "POST",
        body: JSON.stringify({ email: target, role }),
      }),
    );
    if (!res) return;
    onChange(res.doc);
    setEmail("");
    if (res.emailSent === false) toast("Shared, but the email didn't send. Copy the link and send it yourself.", "error");
    else if (res.emailSent) toast(`Invitation emailed to ${target}`);
    else toast(`Shared with ${target}`);
  }

  async function changeRole(targetEmail: string, newRole: ShareRole) {
    const res = await run(targetEmail, () =>
      api<{ doc: DocumentDetail }>(`/api/documents/${doc.id}/shares`, {
        method: "POST",
        body: JSON.stringify({ email: targetEmail, role: newRole }),
      }),
    );
    if (res) onChange(res.doc);
  }

  async function revoke(userId: string, name: string) {
    const res = await run(userId, () =>
      api<DocumentDetail>(`/api/documents/${doc.id}/shares/${userId}`, { method: "DELETE" }),
    );
    if (res) {
      onChange(res);
      toast(`Removed ${name}`);
    }
  }

  async function setLink(enabled: boolean, linkRole: ShareRole) {
    const res = await run("link", () =>
      api<DocumentDetail>(`/api/documents/${doc.id}/link`, {
        method: "PUT",
        body: JSON.stringify({ enabled, role: linkRole }),
      }),
    );
    if (res) onChange(res);
  }

  async function copyLink() {
    const ok = await copyText(docUrl(doc.id));
    toast(ok ? "Link copied" : "Couldn't copy the link", ok ? "success" : "error");
  }

  const link = doc.linkAccess;

  return (
    <Sheet
      onClose={onClose}
      labelledBy="share-title"
      title={
        <>
          Share <span className="font-serif italic">“{doc.title}”</span>
        </>
      }
    >
      {/* Invite */}
      <form onSubmit={invite} className="mt-1">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="flex min-w-0 flex-1 items-center rounded-xl border border-line-strong bg-surface pr-1 transition focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/15">
            <Icon name="mail" size={17} className="ml-3 text-faint" />
            <input
              type="email"
              inputMode="email"
              autoFocus
              placeholder="Add people by email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 min-w-0 flex-1 bg-transparent px-2.5 text-sm outline-none placeholder:text-faint"
            />
            <Select label="Access level" value={role} onChange={setRole} options={ROLE_OPTIONS} align="right" menuWidth={230} className={selectClass} />
          </div>
          <button type="submit" disabled={busy !== null || !email.trim()} className={buttonClass("primary")}>
            {busy === "invite" ? <Spinner /> : <Icon name="userPlus" size={16} />} Invite
          </button>
        </div>
        <p className="mt-2 text-xs text-muted">
          They&apos;ll get an email with a link. No account yet? It&apos;s created when they sign in with that email.
        </p>
      </form>

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          <Icon name="alert" size={15} className="mt-0.5" /> {error}
        </p>
      )}

      {/* People */}
      <h3 className="mb-1.5 mt-6 text-xs font-bold uppercase tracking-wider text-faint">People with access</h3>
      <ul className="-mx-2">
        <li className="flex items-center gap-3 rounded-xl px-2 py-2">
          <Avatar user={doc.owner} size={36} />
          <Person name={doc.owner.name} email={doc.owner.email} />
          <span className="ml-auto pr-2 text-[13px] font-semibold text-muted">Owner</span>
        </li>
        {doc.shares.map((s) => (
          <li key={s.user.id} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
            <Avatar user={s.user} size={36} />
            <Person name={s.user.name} email={s.user.email} pending={!s.user.verified} />
            <div className="ml-auto flex shrink-0 items-center">
              {busy === s.user.email || busy === s.user.id ? (
                <Spinner className="mx-3 text-brand" />
              ) : (
                <Select
                  label={`Access for ${s.user.name}`}
                  value={s.role}
                  disabled={busy !== null}
                  onChange={(r) => changeRole(s.user.email, r)}
                  options={ROLE_OPTIONS}
                  align="right"
                  menuWidth={230}
                  className={selectClass}
                />
              )}
              <button
                onClick={() => revoke(s.user.id, s.user.name)}
                disabled={busy !== null}
                aria-label={`Remove ${s.user.name}`}
                title="Remove access"
                className="rounded-lg p-2 text-faint hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
              >
                <Icon name="x" size={16} />
              </button>
            </div>
          </li>
        ))}
      </ul>

      {/* General access */}
      <h3 className="mb-2 mt-5 text-xs font-bold uppercase tracking-wider text-faint">General access</h3>
      <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface-2 p-3">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            link.enabled ? "bg-emerald-100 text-emerald-700" : "bg-black/[0.05] text-muted"
          }`}
        >
          <Icon name={link.enabled ? "globe" : "lock"} size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <Select
            label="General access"
            value={link.enabled ? "anyone" : "restricted"}
            disabled={busy !== null}
            onChange={(v) => setLink(v === "anyone", link.role)}
            menuWidth={260}
            options={[
              { value: "restricted", label: "Restricted", description: "Only people added above can open it", icon: "lock" },
              { value: "anyone", label: "Anyone with the link", description: "Anyone who signs in with the link", icon: "globe" },
            ]}
            className="-ml-2 h-8 rounded-lg px-2 text-sm font-bold text-ink hover:bg-black/[0.04]"
          />
          <p className="text-xs text-muted">
            {link.enabled
              ? `Anyone who signs in with the link can ${link.role === "editor" ? "edit" : "view"}`
              : "Only people added above can open it"}
          </p>
        </div>
        {link.enabled &&
          (busy === "link" ? (
            <Spinner className="mx-3 text-brand" />
          ) : (
            <Select
              label="Link access level"
              value={link.role}
              disabled={busy !== null}
              onChange={(r) => setLink(true, r)}
              options={ROLE_OPTIONS}
              align="right"
              menuWidth={230}
              className={selectClass}
            />
          ))}
      </div>

      <div className="mt-6 flex items-center justify-between gap-3">
        <button onClick={copyLink} className={buttonClass("secondary")}>
          <Icon name="link" size={16} /> Copy link
        </button>
        <button onClick={onClose} className={buttonClass("primary")}>
          Done
        </button>
      </div>
    </Sheet>
  );
}

function Person({ name, email, pending }: { name: string; email: string; pending?: boolean }) {
  return (
    <span className="min-w-0">
      <span className="flex items-center gap-1.5">
        <span className="truncate text-sm font-semibold">{name}</span>
        {pending && (
          <span className="shrink-0 rounded-full bg-amber-50 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-amber-700 ring-1 ring-inset ring-amber-200">
            Invited
          </span>
        )}
      </span>
      <span className="block truncate text-xs text-muted">{email}</span>
    </span>
  );
}
