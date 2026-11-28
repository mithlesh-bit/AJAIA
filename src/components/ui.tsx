"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Role } from "@/lib/access";
import { api } from "@/lib/client";
import type { PublicUser } from "@/lib/documents";
import { useDismiss } from "./hooks";
import { Icon, type IconName } from "./Icon";
import { buttonClass } from "./styles";

/* ---------------- Brand ---------------- */

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <span
      className="brand-gradient inline-flex shrink-0 items-center justify-center rounded-[28%] shadow-sm shadow-brand/30"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none">
        <path d="M6 3.5h8l4.5 4.5v12.5H6z" fill="white" fillOpacity=".95" />
        <path d="M14 3.5V8h4.5" fill="white" fillOpacity=".55" />
        <path d="M9 13h6M9 16.5h4" stroke="#5B4FE9" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
      <LogoMark />
      <span className="text-[17px] font-bold tracking-tight">
        Ajaia <span className="font-serif font-semibold italic text-brand">Docs</span>
      </span>
    </Link>
  );
}

/* ---------------- People ---------------- */

const AVATAR_GRADIENTS = [
  ["#5B4FE9", "#8B7CF6"],
  ["#F26B5B", "#F9A26C"],
  ["#0EA5A4", "#34D3B4"],
  ["#D946EF", "#F472B6"],
  ["#2563EB", "#38BDF8"],
  ["#CA8A04", "#FACC15"],
  ["#16A34A", "#84CC16"],
  ["#7C3AED", "#C084FC"],
];

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export function Avatar({ user, size = 32, ring = false }: { user: Pick<PublicUser, "name"> & { email?: string }; size?: number; ring?: boolean }) {
  const initials = user.name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const [a, b] = AVATAR_GRADIENTS[hash(user.email || user.name) % AVATAR_GRADIENTS.length];
  return (
    <span
      title={user.name}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white ${ring ? "ring-2 ring-white" : ""}`}
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.38), backgroundImage: `linear-gradient(135deg, ${a}, ${b})` }}
      aria-hidden
    >
      {initials || "?"}
    </span>
  );
}

export function AvatarStack({ users, max = 3, size = 30 }: { users: PublicUser[]; max?: number; size?: number }) {
  const shown = users.slice(0, max);
  const extra = users.length - shown.length;
  return (
    <div className="flex items-center -space-x-2">
      {shown.map((u) => (
        <Avatar key={u.id || u.email} user={u} size={size} ring />
      ))}
      {extra > 0 && (
        <span
          className="inline-flex items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand ring-2 ring-white"
          style={{ width: size, height: size }}
        >
          +{extra}
        </span>
      )}
    </div>
  );
}

const ROLE_META: Record<Role, { label: string; className: string; icon: IconName }> = {
  owner: { label: "Owner", className: "bg-brand-50 text-brand ring-brand-100", icon: "sparkle" },
  editor: { label: "Can edit", className: "bg-emerald-50 text-emerald-700 ring-emerald-200/70", icon: "pencil" },
  viewer: { label: "View only", className: "bg-amber-50 text-amber-800 ring-amber-200/70", icon: "eye" },
};

export function RoleBadge({ role, compact = false }: { role: Role; compact?: boolean }) {
  const m = ROLE_META[role];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${m.className}`}>
      <Icon name={m.icon} size={11} strokeWidth={2.4} />
      {!compact && m.label}
    </span>
  );
}

/* ---------------- Controls ---------------- */

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
      aria-hidden
    />
  );
}

export function Menu({
  trigger,
  children,
  align = "right",
  placement = "bottom",
  label,
}: {
  trigger: ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "left" | "right";
  /** "top" for triggers near the bottom of the screen (e.g. the sidebar's account button). */
  placement?: "top" | "bottom";
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className="flex items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          className={`absolute z-50 min-w-52 ${placement === "top" ? "bottom-full mb-2" : "top-full mt-2"} animate-fade-up rounded-2xl border border-line bg-surface p-1.5 shadow-[var(--shadow-float)] ${
            align === "right" ? "right-0" : "left-0"
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}

export function MenuItem({ icon, children, onClick, danger }: { icon: IconName; children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      role="menuitem"
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium ${
        danger ? "text-red-600 hover:bg-red-50" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
      }`}
    >
      <Icon name={icon} size={16} />
      {children}
    </button>
  );
}

/** Desktop: centered dialog. Mobile: bottom sheet. */
export function Sheet({ title, onClose, children, labelledBy }: { title: ReactNode; onClose: () => void; children: ReactNode; labelledBy: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, true, onClose);
  // Portal to <body>: a `fixed` element inside anything with transform/backdrop-filter
  // (our sticky toolbar, cards) would otherwise be positioned relative to that ancestor.
  return createPortal(
    <div className="fixed inset-0 z-[60] flex animate-fade-in items-end justify-center bg-ink/40 backdrop-blur-[2px] sm:items-start sm:px-4 sm:pt-[10vh]">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className="flex max-h-[92dvh] w-full animate-sheet-up flex-col rounded-t-3xl bg-surface shadow-[var(--shadow-float)] sm:max-w-lg sm:animate-fade-up sm:rounded-3xl"
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-line-strong sm:hidden" aria-hidden />
        <div className="flex items-start justify-between gap-4 px-5 pb-2 pt-4 sm:px-6 sm:pt-6">
          <h2 id={labelledBy} className="min-w-0 text-lg font-bold leading-snug">
            {title}
          </h2>
          <button onClick={onClose} className="-mr-1.5 rounded-full p-1.5 text-muted hover:bg-surface-2 hover:text-ink" aria-label="Close">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-6">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** In-app confirmation (window.confirm is blocked in many embedded browsers and webviews). */
export function ConfirmDialog(props: {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet title={props.title} onClose={props.onCancel} labelledBy="confirm-title">
      <div className="flex gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-600">
          <Icon name="trash" size={20} />
        </span>
        <p className="text-sm leading-relaxed text-muted">{props.body}</p>
      </div>
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button onClick={props.onCancel} disabled={props.busy} className={buttonClass("secondary")}>
          Cancel
        </button>
        <button onClick={props.onConfirm} disabled={props.busy} className={buttonClass("danger")} autoFocus>
          {props.busy && <Spinner />} {props.confirmLabel}
        </button>
      </div>
    </Sheet>
  );
}

export function UserMenu({ user, placement, align }: { user: PublicUser; placement?: "top" | "bottom"; align?: "left" | "right" }) {
  const router = useRouter();
  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
    router.refresh();
  }
  return (
    <Menu
      label="Account menu"
      placement={placement}
      align={align}
      trigger={
        <span className="rounded-full p-0.5 ring-1 ring-line transition hover:ring-line-strong">
          <Avatar user={user} size={32} />
        </span>
      }
    >
      {() => (
        <>
          <div className="flex items-center gap-3 px-3 py-2.5">
            <Avatar user={user} size={36} />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{user.name}</div>
              <div className="truncate text-xs text-muted">{user.email}</div>
            </div>
          </div>
          <div className="my-1 h-px bg-line" />
          <MenuItem icon="logout" onClick={logout}>
            Sign out
          </MenuItem>
        </>
      )}
    </Menu>
  );
}
