import { isValidObjectId, Types, type ProjectionType } from "mongoose";
import { canEdit, canManage, getAccess, type AccessVia, type Role, type ShareRole } from "./access";
import { connectDb } from "./db";
import { HttpError, badRequest, forbidden, notFound } from "./errors";
import { DocModel, User, type DocumentRecord } from "./models";
import { htmlToPlainText, sanitizeDocumentHtml } from "./sanitize";
import type { LinkAccessInput, ShareInput, UpdateDocumentInput } from "./validation";

/**
 * Document service: the only place that reads/writes documents.
 * Every function takes the acting user's id and enforces access itself,
 * so route handlers can't forget a check.
 */

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  /** false until the person has signed in at least once (e.g. invited by email). */
  verified: boolean;
}

export interface DocumentSummary {
  id: string;
  title: string;
  role: Role;
  via: AccessVia;
  owner: PublicUser;
  shareCount: number;
  linkEnabled: boolean;
  preview: string;
  updatedAt: string;
}

export interface DocumentDetail extends DocumentSummary {
  content: string;
  version: number;
  shares: { user: PublicUser; role: ShareRole }[];
  linkAccess: { enabled: boolean; role: ShareRole };
  importedFrom: string | null;
  createdAt: string;
}

const DEFAULT_TITLE = "Untitled document";

type UserLean = { _id: Types.ObjectId; name?: string; email: string; verifiedAt?: Date | null };

export const toPublicUser = (u: UserLean): PublicUser => ({
  id: String(u._id),
  // Invited people may not have picked a name yet.
  name: u.name?.trim() || u.email.split("@")[0],
  email: u.email,
  verified: Boolean(u.verifiedAt),
});

async function loadUsers(ids: unknown[]): Promise<Map<string, PublicUser>> {
  const unique = [...new Set(ids.map(String))].map((id) => new Types.ObjectId(id));
  const users = await User.find({ _id: { $in: unique } })
    .select("name email verifiedAt")
    .lean<UserLean[]>();
  return new Map(users.map((u) => [String(u._id), toPublicUser(u)]));
}

const MISSING_USER: PublicUser = { id: "", name: "Unknown user", email: "", verified: false };

const linkOf = (doc: DocumentRecord) => ({
  enabled: Boolean(doc.linkAccess?.enabled),
  role: (doc.linkAccess?.role === "editor" ? "editor" : "viewer") as ShareRole,
});

function toSummary(
  doc: DocumentRecord,
  access: { role: Role; via: AccessVia },
  users: Map<string, PublicUser>,
): DocumentSummary {
  return {
    id: String(doc._id),
    title: doc.title,
    role: access.role,
    via: access.via,
    owner: users.get(String(doc.owner)) ?? MISSING_USER,
    shareCount: doc.shares.length,
    linkEnabled: linkOf(doc).enabled,
    preview: htmlToPlainText(doc.content).slice(0, 220),
    updatedAt: new Date(doc.updatedAt).toISOString(),
  };
}

/** People who only have the link see names, not email addresses. */
const withoutEmail = (u: PublicUser): PublicUser => ({ ...u, email: "" });

async function toDetail(doc: DocumentRecord, access: { role: Role; via: AccessVia }): Promise<DocumentDetail> {
  const loaded = await loadUsers([doc.owner, ...doc.shares.map((s) => s.user)]);
  const users = access.via === "link" ? new Map([...loaded].map(([id, u]) => [id, withoutEmail(u)])) : loaded;
  return {
    ...toSummary(doc, access, users),
    content: doc.content,
    version: doc.version,
    linkAccess: linkOf(doc),
    importedFrom: doc.importedFrom ?? null,
    createdAt: new Date(doc.createdAt).toISOString(),
    shares: doc.shares.map((s) => ({
      user: users.get(String(s.user)) ?? MISSING_USER,
      role: s.role as ShareRole,
    })),
  };
}

const OWNER = { role: "owner", via: "owner" } as const;

/** Loads a doc the user can at least view. No access => 404, so ids can't be probed. */
async function loadAccessible(userId: string, docId: string) {
  if (!isValidObjectId(docId)) throw notFound();
  await connectDb();
  const doc = await DocModel.findById(docId).lean<DocumentRecord>();
  if (!doc) throw notFound();
  const access = getAccess(doc, userId);
  if (!access) throw notFound();
  return { doc, access };
}

async function loadOwned(userId: string, docId: string, action: string) {
  const loaded = await loadAccessible(userId, docId);
  if (!canManage(loaded.access.role)) throw forbidden(`Only the owner can ${action}`);
  return loaded;
}

/** Dashboard lists load only what cards show: never full documents, at most LIST_LIMIT each. */
const LIST_LIMIT = 200;
const SUMMARY_FIELDS = {
  title: 1,
  owner: 1,
  shares: 1,
  linkAccess: 1,
  updatedAt: 1,
  // Just the start of the content, for the preview text (computed by MongoDB).
  content: { $substrCP: ["$content", 0, 1500] },
} as unknown as ProjectionType<DocumentRecord>; // aggregation expression: valid in find(), not in Mongoose's types

export async function listDocuments(userId: string) {
  await connectDb();
  const uid = new Types.ObjectId(userId);
  const [owned, shared] = await Promise.all([
    DocModel.find({ owner: uid }, SUMMARY_FIELDS).sort({ updatedAt: -1 }).limit(LIST_LIMIT).lean<DocumentRecord[]>(),
    DocModel.find(
      { owner: { $ne: uid }, $or: [{ "shares.user": uid }, { linkVisitors: uid, "linkAccess.enabled": true }] },
      SUMMARY_FIELDS,
    )
      .sort({ updatedAt: -1 })
      .limit(LIST_LIMIT)
      .lean<DocumentRecord[]>(),
  ]);
  const users = await loadUsers([uid, ...shared.map((d) => d.owner)]);
  return {
    owned: owned.map((d) => toSummary(d, OWNER, users)),
    shared: shared.flatMap((d) => {
      const access = getAccess(d, userId);
      return access ? [toSummary(d, access, users)] : [];
    }),
  };
}

export async function createDocument(
  userId: string,
  input: { title?: string; content?: string; importedFrom?: string } = {},
) {
  await connectDb();
  const doc = await DocModel.create({
    title: input.title?.trim() || DEFAULT_TITLE,
    content: sanitizeDocumentHtml(input.content ?? ""),
    owner: new Types.ObjectId(userId),
    importedFrom: input.importedFrom ?? null,
  });
  return toDetail(doc.toObject() as DocumentRecord, OWNER);
}

export async function getDocument(userId: string, docId: string) {
  const { doc, access } = await loadAccessible(userId, docId);
  // First visit through a shared link: remember it so the doc appears in "Shared with me".
  if (access.via === "link" && !doc.linkVisitors?.some((v) => String(v) === userId)) {
    await DocModel.updateOne({ _id: doc._id }, { $addToSet: { linkVisitors: new Types.ObjectId(userId) } });
  }
  return toDetail(doc, access);
}

export async function updateDocument(userId: string, docId: string, input: UpdateDocumentInput) {
  const { access } = await loadAccessible(userId, docId);
  if (!canEdit(access.role)) throw forbidden("You have view-only access to this document");

  const set: Partial<Pick<DocumentRecord, "title" | "content">> = {};
  if (input.title !== undefined) set.title = input.title;
  if (input.content !== undefined) set.content = sanitizeDocumentHtml(input.content);

  // Optimistic concurrency: only apply if nobody saved since the client loaded `version`.
  const updated = await DocModel.findOneAndUpdate(
    { _id: docId, version: input.version },
    { $set: set, $inc: { version: 1 } },
    { returnDocument: "after" },
  ).lean<DocumentRecord>();
  if (!updated) {
    throw new HttpError(409, "This document was changed by someone else. Reload to get the latest version.");
  }
  return toDetail(updated, access);
}

export async function deleteDocument(userId: string, docId: string) {
  await loadOwned(userId, docId, "delete this document");
  await DocModel.deleteOne({ _id: docId });
}

/**
 * Grants (or changes) a person's access by email. If nobody has that email yet,
 * a placeholder account is created; it becomes theirs the first time they sign in with it.
 */
export async function shareDocument(userId: string, docId: string, input: ShareInput) {
  await loadOwned(userId, docId, "share this document");

  let isNewUser = false;
  let target = await User.findOne({ email: input.email }).select("_id").lean<{ _id: Types.ObjectId }>();
  if (!target) {
    const created = await User.findOneAndUpdate(
      { email: input.email },
      { $setOnInsert: { email: input.email, name: "" } },
      { upsert: true, returnDocument: "after", includeResultMetadata: true },
    );
    isNewUser = !created.lastErrorObject?.updatedExisting;
    target = { _id: created.value!._id };
  }
  if (String(target._id) === userId) throw badRequest("You already own this document");

  // Change the role in place if they already have access; otherwise add them.
  const changed = await DocModel.findOneAndUpdate(
    { _id: docId, "shares.user": target._id },
    { $set: { "shares.$.role": input.role } },
    { returnDocument: "after" },
  ).lean<DocumentRecord>();
  const updated =
    changed ??
    (await DocModel.findOneAndUpdate(
      { _id: docId, "shares.user": { $ne: target._id } },
      { $push: { shares: { user: target._id, role: input.role } } },
      { returnDocument: "after" },
    ).lean<DocumentRecord>());
  if (!updated) throw notFound();

  return { doc: await toDetail(updated, OWNER), isNewShare: !changed, isNewUser };
}

export async function removeShare(userId: string, docId: string, targetUserId: string) {
  await loadOwned(userId, docId, "change sharing");
  if (!isValidObjectId(targetUserId)) throw notFound("Share");
  const target = new Types.ObjectId(targetUserId);
  const updated = await DocModel.findByIdAndUpdate(
    docId,
    // Also forget link visits, so removing someone really removes it from their list.
    { $pull: { shares: { user: target }, linkVisitors: target } },
    { returnDocument: "after" },
  ).lean<DocumentRecord>();
  if (!updated) throw notFound();
  return toDetail(updated, OWNER);
}

export async function setLinkAccess(userId: string, docId: string, input: LinkAccessInput) {
  await loadOwned(userId, docId, "change link sharing");
  const updated = await DocModel.findByIdAndUpdate(
    docId,
    { $set: { linkAccess: input } },
    { returnDocument: "after" },
  ).lean<DocumentRecord>();
  if (!updated) throw notFound();
  return toDetail(updated, OWNER);
}
