#!/usr/bin/env node
/**
 * End-to-end smoke test against a RUNNING server (local or deployed).
 * Signs in as the demo users and exercises every API endpoint, including the
 * failure paths. Creates documents prefixed "[smoke]" and deletes them at the end.
 *
 *   node scripts/smoke.mjs                      # http://localhost:3000
 *   node scripts/smoke.mjs https://your-app.vercel.app
 */
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";

const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/+$/, "");
const DEMO_CODE = "123456";
let passed = 0;
const failures = [];
const created = [];

function check(name, condition, detail = "") {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(name);
    console.log(`  ✗ ${name} ${detail}`);
  }
}

/** A tiny cookie-keeping client per user. */
function client() {
  let cookie = "";
  return async function call(method, path, body, { form } = {}) {
    const headers = cookie ? { cookie } : {};
    let payload;
    if (form) payload = form;
    else if (body !== undefined) {
      headers["content-type"] = "application/json";
      payload = typeof body === "string" ? body : JSON.stringify(body);
    }
    const res = await fetch(BASE + path, { method, headers, body: payload, redirect: "manual" });
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) if (c.startsWith("ajaia_session=")) cookie = c.split(";")[0];
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {}
    return { status: res.status, json, headers: res.headers, text };
  };
}

async function signIn(email) {
  const c = client();
  const req = await c("POST", "/api/auth/otp/request", { email });
  const ver = await c("POST", "/api/auth/otp/verify", { email, code: DEMO_CODE });
  check(`sign in as ${email}`, req.status === 200 && req.json?.demo === true && ver.status === 200, `(${req.status}/${ver.status} ${ver.text.slice(0, 80)})`);
  return c;
}

async function main() {
  console.log(`Smoke testing ${BASE}\n`);

  console.log("Pages");
  const anon = client();
  const home = await anon("GET", "/");
  // With loading skeletons the page streams, so the redirect may be in-page (meta refresh) instead of a 3xx.
  const redirectsTo = (res, re) =>
    ([302, 303, 307, 308].includes(res.status) && re.test(res.headers.get("location") || "")) ||
    re.test(res.text.match(/http-equiv="refresh" content="\d+;url=([^"]+)"/)?.[1] ?? "");
  check("GET / redirects signed-out users to /login", redirectsTo(home, /\/login/), `(${home.status})`);
  const login = await anon("GET", "/login");
  check("GET /login renders", login.status === 200 && login.text.includes("Ajaia"));
  const deep = await anon("GET", "/docs/000000000000000000000000");
  check("doc link while signed out -> /login?next=", redirectsTo(deep, /\/login\?next=%2Fdocs%2F/), `(${deep.status})`);

  console.log("\nAuth and validation");
  check("API without session -> 401", (await anon("GET", "/api/documents")).status === 401);
  check("bad email -> 400", (await anon("POST", "/api/auth/otp/request", { email: "not-an-email" })).status === 400);
  check("malformed JSON -> 400", (await anon("POST", "/api/auth/otp/request", "{oops")).status === 400);
  const wrong = await anon("POST", "/api/auth/otp/verify", { email: "alice@ajaia.test", code: "000000" });
  check("wrong demo code -> 400", wrong.status === 400, `(${wrong.status})`);
  check("non-numeric code -> 400", (await anon("POST", "/api/auth/otp/verify", { email: "alice@ajaia.test", code: "abc" })).status === 400);

  const alice = await signIn("alice@ajaia.test");
  const bob = await signIn("bob@ajaia.test");
  const carol = await signIn("carol@ajaia.test");
  const me = await alice("GET", "/api/auth/me");
  check("GET /api/auth/me returns the user", me.json?.user?.email === "alice@ajaia.test" && me.json.user.needsName === false);
  check("PATCH /api/auth/me rejects an empty name", (await alice("PATCH", "/api/auth/me", { name: "  " })).status === 400);

  console.log("\nDocuments");
  const doc = (await alice("POST", "/api/documents", { title: "[smoke] Plan" })).json;
  if (doc?.id) created.push([alice, doc.id]);
  check("create document -> 201 with owner role", doc?.role === "owner" && doc.version === 1);
  check("title too long -> 400", (await alice("POST", "/api/documents", { title: "x".repeat(201) })).status === 400);

  const html = '<h1>Heading</h1><p style="text-align:center"><strong>b</strong> <em>i</em> <u>u</u> <mark>h</mark></p><ul><li><p>one</p></li></ul><ol><li><p>two</p></li></ol>';
  const saved = await alice("PATCH", `/api/documents/${doc.id}`, { title: "[smoke] Plan v2", content: html, version: 1 });
  check("save content + rename -> version 2", saved.status === 200 && saved.json.version === 2 && saved.json.title === "[smoke] Plan v2");
  const reopened = await alice("GET", `/api/documents/${doc.id}`);
  check("reopen keeps formatting exactly", reopened.json?.content === html, reopened.json?.content?.slice(0, 80));
  check("stale version -> 409", (await alice("PATCH", `/api/documents/${doc.id}`, { content: "<p>x</p>", version: 1 })).status === 409);
  check("empty patch -> 400", (await alice("PATCH", `/api/documents/${doc.id}`, { version: 2 })).status === 400);
  const xss = await alice("PATCH", `/api/documents/${doc.id}`, { content: '<p onclick="x()">ok<script>alert(1)</script></p>', version: 2 });
  check("script/handlers stripped on save", xss.status === 200 && !/script|onclick/.test(xss.json.content));
  const list = await alice("GET", "/api/documents");
  check("list shows it under owned with a preview", list.json?.owned?.some((d) => d.id === doc.id && d.preview === "ok"));
  check("invalid id -> 404", (await alice("GET", "/api/documents/not-an-id")).status === 404);

  console.log("\nSharing");
  check("stranger can't open it -> 404", (await carol("GET", `/api/documents/${doc.id}`)).status === 404);
  const share = await alice("POST", `/api/documents/${doc.id}/shares`, { email: "bob@ajaia.test", role: "viewer" });
  check("share with Bob as viewer (no email to demo inbox)", share.status === 200 && share.json.emailSent === null && share.json.doc.shares.length === 1);
  const bobList = await bob("GET", "/api/documents");
  check("Bob sees it under Shared with me", bobList.json?.shared?.some((d) => d.id === doc.id && d.role === "viewer" && d.via === "direct"));
  check("viewer save -> 403", (await bob("PATCH", `/api/documents/${doc.id}`, { content: "<p>hack</p>", version: 3 })).status === 403);
  check("non-owner share -> 403", (await bob("POST", `/api/documents/${doc.id}/shares`, { email: "carol@ajaia.test", role: "editor" })).status === 403);
  check("non-owner delete -> 403", (await bob("DELETE", `/api/documents/${doc.id}`)).status === 403);
  check("share with yourself -> 400", (await alice("POST", `/api/documents/${doc.id}/shares`, { email: "alice@ajaia.test", role: "viewer" })).status === 400);
  check("bad role -> 400", (await alice("POST", `/api/documents/${doc.id}/shares`, { email: "bob@ajaia.test", role: "admin" })).status === 400);
  await alice("POST", `/api/documents/${doc.id}/shares`, { email: "bob@ajaia.test", role: "editor" });
  const bobEdit = await bob("PATCH", `/api/documents/${doc.id}`, { content: "<p>Bob edited</p>", version: 3 });
  check("upgraded to editor -> Bob can save", bobEdit.status === 200, `(${bobEdit.status} ${bobEdit.text.slice(0, 80)})`);
  const revoke = await alice("DELETE", `/api/documents/${doc.id}/shares/${bobEdit.json?.shares?.[0]?.user?.id ?? share.json.doc.shares[0].user.id}`);
  check("revoke Bob", revoke.status === 200 && revoke.json.shares.length === 0);
  check("revoked -> 404 for Bob", (await bob("GET", `/api/documents/${doc.id}`)).status === 404);

  console.log("\nAnyone with the link");
  const link = await alice("PUT", `/api/documents/${doc.id}/link`, { enabled: true, role: "viewer" });
  check("enable link (viewer)", link.status === 200 && link.json.linkAccess.enabled === true);
  const carolOpen = await carol("GET", `/api/documents/${doc.id}`);
  check("Carol opens via link as viewer", carolOpen.json?.role === "viewer" && carolOpen.json.via === "link");
  check("link doc now in Carol's Shared with me", (await carol("GET", "/api/documents")).json?.shared?.some((d) => d.id === doc.id));
  check("link viewer can't save -> 403", (await carol("PATCH", `/api/documents/${doc.id}`, { content: "<p>x</p>", version: 4 })).status === 403);
  check("non-owner can't change link -> 403", (await carol("PUT", `/api/documents/${doc.id}/link`, { enabled: true, role: "editor" })).status === 403);
  await alice("PUT", `/api/documents/${doc.id}/link`, { enabled: false, role: "viewer" });
  check("link off -> 404 for Carol", (await carol("GET", `/api/documents/${doc.id}`)).status === 404);

  console.log("\nFile import");
  const upload = async (name, data, type = "text/plain") => {
    const form = new FormData();
    form.append("file", new Blob([data], { type }), name);
    const res = await alice("POST", "/api/documents/import", undefined, { form });
    if (res.json?.id) created.push([alice, res.json.id]);
    return res;
  };
  const txt = await upload("[smoke] notes.txt", "Line one\nline two\n\nSecond <para>");
  check(".txt import", txt.status === 201 && txt.json.content.includes("&lt;para&gt;"), txt.text.slice(0, 80));
  const md = await upload("[smoke] plan.md", "# Title\n\n**bold** and _it_\n\n- a\n- b\n\n<script>alert(1)</script>");
  check(".md import keeps structure, strips script", md.status === 201 && md.json.content.includes("<h1>Title</h1>") && !md.json.content.includes("script"));
  const docxBuf = await Packer.toBuffer(
    new Document({ sections: [{ children: [new Paragraph({ text: "Quarterly", heading: HeadingLevel.HEADING_1 }), new Paragraph({ children: [new TextRun({ text: "up 12%", bold: true })] })] }] }),
  );
  const docx = await upload("[smoke] review.docx", docxBuf, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  check(".docx import keeps heading + bold", docx.status === 201 && docx.json.content.includes("<h1>Quarterly</h1>") && docx.json.content.includes("<strong>up 12%</strong>"));
  check("unsupported type -> 415", (await upload("photo.png", "x")).status === 415);
  check("empty file -> 400", (await upload("empty.txt", "")).status === 400);
  check("fake .docx -> 400", (await upload("fake.docx", "not a zip")).status === 400);
  check("> 2 MB -> 413", (await upload("big.txt", "a".repeat(2 * 1024 * 1024 + 1))).status === 413);

  console.log("\nCleanup");
  for (const [who, id] of created) {
    const res = await who("DELETE", `/api/documents/${id}`);
    check(`delete ${id}`, res.status === 204, `(${res.status})`);
  }
  check("deleted doc -> 404", (await alice("GET", `/api/documents/${doc.id}`)).status === 404);
  check("logout", (await alice("POST", "/api/auth/logout")).status === 200);

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    console.log("Failed:\n - " + failures.join("\n - "));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
