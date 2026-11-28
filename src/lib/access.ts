/**
 * Access control rules, kept as pure functions so they are trivial to test
 * and impossible to bypass by accident: every service call goes through getAccess().
 *
 *   owner  -> view, edit, rename, share, change link access, delete
 *   editor -> view, edit, rename
 *   viewer -> view only
 *   (none) -> nothing; the API answers 404 so it doesn't leak that the doc exists
 *
 * Precedence: owner > a direct share > "anyone with the link" (if enabled).
 */
export type ShareRole = "viewer" | "editor";
export type Role = "owner" | ShareRole;
export type AccessVia = "owner" | "direct" | "link";

export interface AccessSubject {
  owner: unknown; // ObjectId or string
  shares: { user: unknown; role: ShareRole | string }[];
  linkAccess?: { enabled?: boolean | null; role?: ShareRole | string | null } | null;
}

export interface Access {
  role: Role;
  via: AccessVia;
}

export function getAccess(doc: AccessSubject, userId: string): Access | null {
  if (String(doc.owner) === userId) return { role: "owner", via: "owner" };
  const share = doc.shares.find((s) => String(s.user) === userId);
  if (share) return { role: share.role as ShareRole, via: "direct" };
  if (doc.linkAccess?.enabled) {
    return { role: doc.linkAccess.role === "editor" ? "editor" : "viewer", via: "link" };
  }
  return null;
}

export const getRole = (doc: AccessSubject, userId: string): Role | null =>
  getAccess(doc, userId)?.role ?? null;

export const canView = (role: Role | null): role is Role => role !== null;
export const canEdit = (role: Role | null) => role === "owner" || role === "editor";
export const canManage = (role: Role | null) => role === "owner";
