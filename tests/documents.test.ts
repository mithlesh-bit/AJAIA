import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDocument,
  deleteDocument,
  getDocument,
  listDocuments,
  removeShare,
  setLinkAccess,
  shareDocument,
  updateDocument,
} from "@/lib/documents";
import { DocModel, User } from "@/lib/models";
import { status, setupTestDb, userId } from "./helpers";

/**
 * Integration tests for the document service against a real (in-memory) MongoDB.
 * This is the layer every API route calls, so it's where access control must hold.
 */
setupTestDb();

let alice: string, bob: string, carol: string;

beforeAll(async () => {
  [alice, bob, carol] = await Promise.all(["alice", "bob", "carol"].map((n) => userId(`${n}@ajaia.test`)));
});

beforeEach(async () => {
  await DocModel.deleteMany({});
});

describe("documents", () => {
  it("creates, renames, edits and reopens a document with formatting intact", async () => {
    const doc = await createDocument(alice);
    expect(doc).toMatchObject({ title: "Untitled document", role: "owner", version: 1 });

    const html =
      '<h2>Agenda</h2><p style="text-align:center"><strong>Bold</strong> <em>it</em> <u>under</u> <mark>hi</mark></p><ul><li><p>a</p></li></ul>';
    const saved = await updateDocument(alice, doc.id, { title: "Weekly sync", content: html, version: 1 });
    expect(saved.version).toBe(2);

    const reopened = await getDocument(alice, doc.id);
    expect(reopened.title).toBe("Weekly sync");
    expect(reopened.content).toBe(html);
    expect((await listDocuments(alice)).owned[0].preview).toBe("Agenda Bold it under hi a");
  });

  it("rejects a stale save with 409 instead of silently overwriting", async () => {
    const doc = await createDocument(alice);
    await shareDocument(alice, doc.id, { email: "bob@ajaia.test", role: "editor" });
    await updateDocument(bob, doc.id, { content: "<p>Bob's edit</p>", version: 1 });
    expect(await status(updateDocument(alice, doc.id, { content: "<p>stale</p>", version: 1 }))).toBe(409);
    expect((await getDocument(alice, doc.id)).content).toBe("<p>Bob's edit</p>");
  });

  it("sanitizes stored HTML so a shared doc can't run scripts in someone else's browser", async () => {
    const doc = await createDocument(alice);
    const saved = await updateDocument(alice, doc.id, {
      content: '<p onclick="x()" style="color:red">Hi<script>x()</script></p><a href="javascript:x()">y</a>',
      version: 1,
    });
    expect(saved.content).not.toMatch(/script|onclick|javascript:|color/i);
    expect(saved.content).toContain("<p>Hi</p>");
  });
});

describe("sharing by email", () => {
  it("hides documents from people they aren't shared with (404, not 403)", async () => {
    const doc = await createDocument(alice, { title: "Private" });
    expect(await status(getDocument(bob, doc.id))).toBe(404);
    expect(await status(getDocument(bob, "not-an-id"))).toBe(404);
    expect((await listDocuments(bob)).shared).toHaveLength(0);
  });

  it("viewer can read but not edit; editor can edit; only the owner can share or delete", async () => {
    const doc = await createDocument(alice, { title: "Roadmap" });
    const first = await shareDocument(alice, doc.id, { email: "bob@ajaia.test", role: "viewer" });
    expect(first).toMatchObject({ isNewShare: true, isNewUser: false });

    const bobView = await listDocuments(bob);
    expect(bobView.shared.map((d) => [d.title, d.role, d.via, d.owner.name])).toEqual([
      ["Roadmap", "viewer", "direct", "Alice Sharma"],
    ]);
    expect(await status(updateDocument(bob, doc.id, { content: "<p>hi</p>", version: 1 }))).toBe(403);

    // Changing the role updates the existing share instead of duplicating it.
    const upgraded = await shareDocument(alice, doc.id, { email: "bob@ajaia.test", role: "editor" });
    expect(upgraded.isNewShare).toBe(false);
    expect(upgraded.doc.shares).toHaveLength(1);
    await updateDocument(bob, doc.id, { content: "<p>Bob was here</p>", version: 1 });

    expect(await status(shareDocument(bob, doc.id, { email: "carol@ajaia.test", role: "editor" }))).toBe(403);
    expect(await status(setLinkAccess(bob, doc.id, { enabled: true, role: "editor" }))).toBe(403);
    expect(await status(deleteDocument(bob, doc.id))).toBe(403);
    expect(await status(getDocument(carol, doc.id))).toBe(404);
  });

  it("can share with an email that has no account yet; it's theirs once they sign in", async () => {
    const doc = await createDocument(alice, { title: "Offer letter" });
    const res = await shareDocument(alice, doc.id, { email: "newhire@example.com", role: "viewer" });
    expect(res).toMatchObject({ isNewShare: true, isNewUser: true });
    expect(res.doc.shares[0].user).toMatchObject({ email: "newhire@example.com", verified: false });

    const placeholder = await User.findOne({ email: "newhire@example.com" }).lean();
    expect(placeholder?.verifiedAt).toBeNull();
    expect((await listDocuments(String(placeholder!._id))).shared[0].title).toBe("Offer letter");
  });

  it("revoking access removes the document from the person's view", async () => {
    const doc = await createDocument(alice);
    await shareDocument(alice, doc.id, { email: "bob@ajaia.test", role: "editor" });
    await removeShare(alice, doc.id, bob);
    expect(await status(getDocument(bob, doc.id))).toBe(404);
    expect((await listDocuments(bob)).shared).toHaveLength(0);
  });

  it("can't share with yourself", async () => {
    const doc = await createDocument(alice);
    expect(await status(shareDocument(alice, doc.id, { email: "alice@ajaia.test", role: "viewer" }))).toBe(400);
  });
});

describe("anyone with the link", () => {
  it("grants the link role to any signed-in user, and lists it for them after the first visit", async () => {
    const doc = await createDocument(alice, { title: "Public notes" });
    expect(await status(getDocument(carol, doc.id))).toBe(404);

    await setLinkAccess(alice, doc.id, { enabled: true, role: "viewer" });
    expect((await listDocuments(carol)).shared).toHaveLength(0); // not visited yet

    const viaLink = await getDocument(carol, doc.id);
    expect(viaLink).toMatchObject({ role: "viewer", via: "link" });
    expect((await listDocuments(carol)).shared.map((d) => d.title)).toEqual(["Public notes"]);
    expect(await status(updateDocument(carol, doc.id, { content: "<p>x</p>", version: 1 }))).toBe(403);

    await setLinkAccess(alice, doc.id, { enabled: true, role: "editor" });
    await updateDocument(carol, doc.id, { content: "<p>Carol edited</p>", version: 1 });
  });

  it("link visitors see names but not collaborators' email addresses", async () => {
    const doc = await createDocument(alice);
    await shareDocument(alice, doc.id, { email: "bob@ajaia.test", role: "editor" });
    await setLinkAccess(alice, doc.id, { enabled: true, role: "viewer" });
    const seen = await getDocument(carol, doc.id);
    expect(seen.owner).toMatchObject({ name: "Alice Sharma", email: "" });
    expect(seen.shares.map((s) => s.user.email)).toEqual([""]);
    // Direct collaborators still see each other.
    expect((await getDocument(bob, doc.id)).owner.email).toBe("alice@ajaia.test");
  });

  it("dashboard lists don't load whole documents", async () => {
    const doc = await createDocument(alice, { title: "Big" });
    await updateDocument(alice, doc.id, { content: `<p>${"word ".repeat(20000)}</p>`, version: 1 });
    const [summary] = (await listDocuments(alice)).owned;
    expect(summary.preview.length).toBeLessThanOrEqual(220);
    expect(summary).not.toHaveProperty("content");
  });

  it("a direct share wins over the link role", async () => {
    const doc = await createDocument(alice);
    await setLinkAccess(alice, doc.id, { enabled: true, role: "viewer" });
    await shareDocument(alice, doc.id, { email: "bob@ajaia.test", role: "editor" });
    expect(await getDocument(bob, doc.id)).toMatchObject({ role: "editor", via: "direct" });
  });

  it("turning the link off removes access and hides it from link visitors", async () => {
    const doc = await createDocument(alice);
    await setLinkAccess(alice, doc.id, { enabled: true, role: "viewer" });
    await getDocument(carol, doc.id);
    await setLinkAccess(alice, doc.id, { enabled: false, role: "viewer" });
    expect(await status(getDocument(carol, doc.id))).toBe(404);
    expect((await listDocuments(carol)).shared).toHaveLength(0);
  });
});
