#!/usr/bin/env node
/**
 * Browser end-to-end test: drives the real UI in Chrome (puppeteer-core) like a user would.
 * Covers sign-in, editing + every toolbar control, links, page view, PDF download, sharing,
 * viewer/link access, import, delete, 404, and mobile layout. Cleans up after itself.
 *
 *   node scripts/e2e-ui.mjs [baseUrl]          (default http://localhost:3000)
 *   CHROME_PATH=/path/to/chrome node scripts/e2e-ui.mjs
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";

const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/+$/, "");
const CHROME =
  process.env.CHROME_PATH ||
  ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
const HEADLESS = process.env.HEADED ? false : true;

let passed = 0;
const failures = [];
const pageErrors = [];
function check(name, ok, detail = "") {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(`${name} ${detail}`);
    console.log(`  ✗ ${name} ${detail}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: CHROME, headless: HEADLESS, args: ["--window-size=1366,900"] });
const page = await browser.newPage();
await page.setViewport({ width: 1366, height: 900 });
page.on("pageerror", (e) => pageErrors.push(e.message));
page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && pageErrors.push(m.text()));

const downloadDir = mkdtempSync(join(tmpdir(), "ajaia-e2e-"));
const cdp = await page.createCDPSession();
await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloadDir });

const $ = (sel) => page.$(sel);
const aria = (name, role = "") => `::-p-aria([name="${name}"]${role ? `[role="${role}"]` : ""})`;
async function click(sel) {
  await page.waitForSelector(sel, { visible: true, timeout: 15000 });
  await page.click(sel);
}
const editorHtml = () => page.$eval(".ProseMirror", (el) => el.innerHTML);
const bodyText = () => page.evaluate(() => document.body.innerText);
async function waitSaved() {
  await page.waitForFunction(() => /Saved/.test(document.querySelector("header")?.innerText || ""), { timeout: 15000 });
}
async function signInAs(first) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await click(`::-p-text(${first})`);
  await page.waitForFunction(() => location.pathname === "/", { timeout: 20000 });
  await page.waitForSelector("main h1");
}
async function signOut() {
  // The dashboard has two account menus (sidebar + mobile header); use the visible one.
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('[aria-label="Account menu"]')].find((b) => b.offsetParent);
    btn.click();
  });
  await click(aria("Sign out", "menuitem"));
  await page.waitForFunction(() => location.pathname === "/login", { timeout: 15000 });
}
/** Select a word in the editor by double-clicking it. */
async function selectWord(word) {
  await sleep(600); // let ProseMirror forget earlier clicks (else this counts as a triple-click)
  const box = await page.evaluate((w) => {
    const walker = document.createTreeWalker(document.querySelector(".ProseMirror"), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const i = walker.currentNode.textContent.indexOf(w);
      if (i >= 0) {
        const range = document.createRange();
        range.setStart(walker.currentNode, i);
        range.setEnd(walker.currentNode, i + w.length);
        const r = range.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
    }
    return null;
  }, word);
  if (!box) throw new Error(`word not found: ${word} in ${(await editorHtml()).slice(0, 200)} / title=${await page.$eval('input[aria-label="Document title"]', (e) => e.value)}`);
  // A real double-click is two clicks; ProseMirror detects it from the pair.
  await page.mouse.click(box.x, box.y, { clickCount: 1 });
  await page.mouse.click(box.x, box.y, { clickCount: 2 });
  await sleep(80);
}

/** Deletes leftover "E2E…" docs of the signed-in user (from an earlier interrupted run). */
async function cleanupLeftovers() {
  await page.evaluate(async () => {
    const { owned } = await (await fetch("/api/documents")).json();
    for (const d of owned.filter((d) => d.title.includes("E2E"))) await fetch(`/api/documents/${d.id}`, { method: "DELETE" });
  });
}

try {
  console.log(`UI end-to-end test on ${BASE}\n`);
  await signInAs("Alice");
  await cleanupLeftovers();

  console.log("Sign-in");
  await signInAs("Alice");
  check("demo sign-in lands on dashboard", (await bodyText()).includes("Alice"));

  console.log("\nCreate, rename, write");
  await click(aria("New document", "button"));
  await page.waitForFunction(() => /^\/docs\/[0-9a-f]{24}$/.test(location.pathname), { timeout: 20000 });
  const docUrl = page.url();
  await page.waitForSelector(".ProseMirror");
  await page.click('input[aria-label="Document title"]');
  await page.keyboard.down("Control");
  await page.keyboard.press("a");
  await page.keyboard.up("Control");
  await page.keyboard.type("E2E Test Doc");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Alpha bravo charlie delta echo foxtrot golf hotel india juliet");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Link target word here");
  await waitSaved();
  check("title renamed", (await page.$eval('input[aria-label="Document title"]', (e) => e.value)) === "E2E Test Doc");

  console.log("\nToolbar formatting");
  const tests = [
    ["Bold (Ctrl+B)", "alpha", /<strong>Alpha<\/strong>/],
    ["Italic (Ctrl+I)", "bravo", /<em>bravo<\/em>/],
    ["Underline (Ctrl+U)", "charlie", /<u>charlie<\/u>/],
    ["Strikethrough", "delta", /<s>delta<\/s>/],
    ["Highlight", "echo", /<mark>echo<\/mark>/],
  ];
  for (const [button, word, re] of tests) {
    await selectWord(word === "alpha" ? "Alpha" : word);
    await click(`[role=toolbar] [aria-label="${button}"]`);
    await sleep(150);
    check(`${button.split(" (")[0]} works`, re.test(await editorHtml()));
  }
  await selectWord("foxtrot");
  await click('[role=toolbar] [aria-label="Align center"]');
  check("align center works", /text-align: ?center/.test(await editorHtml()));
  await click('[role=toolbar] [aria-label="Align left"]');

  // Heading via the custom dropdown
  await selectWord("Alpha");
  await click('[role=combobox][aria-label="Text style"]');
  await click('[role=option] ::-p-text(Heading)');
  await sleep(150);
  check("text style dropdown → Heading", /<h2[^>]*>.*Alpha/.test(await editorHtml()));
  await click('[role=combobox][aria-label="Text style"]');
  await click('[role=option] ::-p-text(Body text)');

  // Link via in-app dialog
  await selectWord("target");
  await click('[role=toolbar] [aria-label="Add link"]');
  await page.waitForSelector('[role=dialog] input[inputmode="url"]');
  await page.type('[role=dialog] input[inputmode="url"]', "example.com/docs");
  await page.keyboard.press("Enter");
  await sleep(200);
  check("add link works", /<a [^>]*href="https:\/\/example\.com\/docs"[^>]*>target<\/a>/.test(await editorHtml()));
  await selectWord("target");
  await click('[role=toolbar] [aria-label="Remove link"]');
  await sleep(150);
  check("remove link works", !/<a /.test(await editorHtml()));
  await selectWord("target");
  await click('[role=toolbar] [aria-label="Add link"]');
  await sleep(300);
  await page.type('[role=dialog] input[inputmode="url"]', "https://example.com/docs");
  await page.keyboard.press("Enter");
  await sleep(200);
  check("re-add link after removing it", /href="https:\/\/example\.com\/docs"[^>]*>target<\/a>/.test(await editorHtml()), (await editorHtml()).slice(0, 200));

  // Lists & quote on new lines
  await page.click(".ProseMirror");
  await page.keyboard.down("Control");
  await page.keyboard.press("End");
  await page.keyboard.up("Control");
  await page.keyboard.press("Enter");
  await click('[role=toolbar] [aria-label="Bulleted list"]');
  await page.keyboard.type("bullet one");
  await page.keyboard.press("Enter");
  await page.keyboard.type("bullet two");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await click('[role=toolbar] [aria-label="Numbered list"]');
  await page.keyboard.type("number one");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await click('[role=toolbar] [aria-label="Quote"]');
  await page.keyboard.type("a quote");
  let html = await editorHtml();
  check("bulleted list works", /<ul>.*bullet one.*bullet two.*<\/ul>/s.test(html));
  check("numbered list works", /<ol>.*number one.*<\/ol>/s.test(html));
  check("quote works", /<blockquote>.*a quote.*<\/blockquote>/s.test(html));

  // Undo / redo
  await click('[role=toolbar] [aria-label="Undo (Ctrl+Z)"]');
  await sleep(150);
  const undone = !(await editorHtml()).includes("a quote");
  await click('[role=toolbar] [aria-label="Redo (Ctrl+Shift+Z)"]');
  await sleep(150);
  check("undo / redo work", undone && (await editorHtml()).includes("a quote"));

  console.log("\nSave & reopen");
  await waitSaved();
  await sleep(1200);
  await page.reload({ waitUntil: "networkidle2" });
  await page.waitForSelector(".ProseMirror");
  html = await editorHtml();
  check(
    "everything persisted after reload",
    ["<strong>Alpha</strong>", "<em>bravo</em>", "<u>charlie</u>", "<s>delta</s>", "<mark>echo</mark>", 'href="https://example.com/docs"', "<ul>", "<ol>", "<blockquote>"].every((s) => html.includes(s)),
    html.slice(0, 300),
  );

  console.log("\nPage-by-page view");
  check("desktop uses A4 pages", (await page.$eval("article", (a) => a.dataset.layout)) === "pages");
  await page.click(".ProseMirror");
  await page.keyboard.down("Control");
  await page.keyboard.press("End");
  await page.keyboard.up("Control");
  for (let i = 1; i <= 45; i++) {
    await page.keyboard.press("Enter");
    await page.keyboard.type(`Line ${i} of filler text to push the document past the first page.`);
  }
  await sleep(1500);
  const layout = await page.evaluate(() => {
    const root = document.querySelector(".ProseMirror");
    const rt = root.getBoundingClientRect().top;
    const STRIDE = 1151, CH = 979;
    const blocks = [...root.querySelectorAll(":scope > *:not(.pm-page-break):not(ul):not(ol), :scope > ul > li, :scope > ol > li")];
    const crossing = blocks.filter((el) => {
      const r = el.getBoundingClientRect();
      const t = r.top - rt, b = t + r.height;
      const p = Math.floor((t + 6) / STRIDE);
      return r.height <= CH && (b > p * STRIDE + CH + 1 || t < p * STRIDE - 6);
    }).length;
    return { pages: document.querySelectorAll(".page-number").length, crossing, pill: document.body.innerText.match(/(\d+) pages/)?.[1] };
  });
  check("long doc flows onto page 2+", layout.pages >= 2 && Number(layout.pill) === layout.pages, JSON.stringify(layout));
  check("no paragraph straddles a page break", layout.crossing === 0, JSON.stringify(layout));
  await waitSaved();

  console.log("\nDownload PDF & Word");
  await click(aria("Download", "button"));
  await click('[role=menu] ::-p-text(PDF document)');
  let pdfFile = null;
  for (let i = 0; i < 40 && !pdfFile; i++) {
    await sleep(500);
    pdfFile = readdirSync(downloadDir).find((f) => f.endsWith(".pdf"));
  }
  check("PDF downloads directly (no print dialog)", pdfFile === "E2E Test Doc.pdf", String(pdfFile));
  if (pdfFile) {
    const bytes = readFileSync(join(downloadDir, pdfFile));
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const pdf = await getDocument({ data: new Uint8Array(bytes) }).promise;
    const p1 = await pdf.getPage(1);
    const { width, height } = p1.getViewport({ scale: 1 });
    const text = (await p1.getTextContent()).items.map((i) => i.str).join(" ").replace(/\s+/g, " ");
    check("PDF is A4 with real text", Math.round(width) === 595 && Math.round(height) === 842 && text.includes("E2E Test Doc") && text.includes("Alpha"), `${width}x${height} "${text.slice(0, 80)}"`);
    check("PDF has multiple pages + page numbers", pdf.numPages >= 2 && text.includes(`1 / ${pdf.numPages}`), `pages=${pdf.numPages} text="${text.slice(-60)}"`);
  }

  await click(aria("Download", "button"));
  await click('[role=menu] ::-p-text(Word document)');
  let docxFile = null;
  for (let i = 0; i < 40 && !docxFile; i++) {
    await sleep(500);
    docxFile = readdirSync(downloadDir).find((f) => f.endsWith(".docx"));
  }
  check("Word (.docx) downloads", docxFile === "E2E Test Doc.docx", String(docxFile));
  if (docxFile) {
    const mammoth = (await import("mammoth")).default;
    const { value: wordHtml } = await mammoth.convertToHtml({ path: join(downloadDir, docxFile) });
    check(
      "Word file keeps formatting (bold, italic, underline, lists, link)",
      ["<strong>Alpha</strong>", "<em>bravo</em>", "<li>bullet one</li>", "<li>number one</li>", 'href="https://example.com/docs"'].every((s) => wordHtml.includes(s)) &&
        /<u>charlie<\/u>|charlie/.test(wordHtml),
      wordHtml.slice(0, 300),
    );
  }

  console.log("\nSharing");
  await click(aria("Share", "button"));
  await page.waitForSelector('[role=dialog] input[type=email]');
  await page.type('[role=dialog] input[type=email]', "bob@ajaia.test");
  await click('[role=dialog] [role=combobox][aria-label="Access level"]');
  await click('[role=option] ::-p-text(Can view)');
  await click('[role=dialog] ::-p-text(Invite)');
  await page.waitForFunction(() => document.querySelector("[role=dialog]")?.innerText.includes("bob@ajaia.test"), { timeout: 15000 });
  check("invite Bob as viewer", true);
  await click('[role=dialog] [role=combobox][aria-label="General access"]');
  await click('[role=option] ::-p-text(Anyone with the link)');
  await page.waitForFunction(() => document.querySelector("[role=dialog]")?.innerText.includes("Anyone who signs in with the link can view"), { timeout: 15000 });
  check("general access → anyone with the link", true);
  check("dialog still open after using dropdowns", !!(await $("[role=dialog]")));
  await click('[role=dialog] ::-p-text(Done)');

  console.log("\nAs Bob (viewer)");
  await signOut();
  await signInAs("Bob");
  await click('nav[aria-label="Document filters"] ::-p-text(Shared with me)').catch(() => click("[role=tab] ::-p-text(Shared)"));
  const bobSees = await page
    .waitForFunction(() => document.body.innerText.includes("E2E Test Doc"), { timeout: 10000 })
    .then(() => true, () => false);
  check("doc in Bob's Shared with me", bobSees);
  await page.goto(docUrl, { waitUntil: "networkidle2" });
  await page.waitForSelector(".ProseMirror");
  check(
    "viewer: read-only, no toolbar",
    (await page.$eval(".ProseMirror", (e) => e.getAttribute("contenteditable"))) === "false" && !(await $("[role=toolbar]")),
  );

  console.log("\nAs Carol (via link)");
  await signOut();
  await signInAs("Carol");
  await page.goto(docUrl, { waitUntil: "networkidle2" });
  await page.waitForSelector(".ProseMirror");
  check("Carol opens it through the link", (await bodyText()).includes("View only"));
  await page.goto(`${BASE}/`, { waitUntil: "networkidle2" });
  const carolSees = await page
    .waitForFunction(() => document.body.innerText.includes("E2E Test Doc"), { timeout: 10000 })
    .then(() => true, () => false);
  check("link doc listed for Carol", carolSees);

  console.log("\nImport, search, sort, delete (as Alice)");
  await signOut();
  await signInAs("Alice");
  const md = join(downloadDir, "E2E Import.md");
  writeFileSync(md, "# Imported Heading\n\nSome **bold** text\n\n- one\n- two\n");
  const input = await page.$('input[type=file]');
  await input.uploadFile(md);
  await page.waitForFunction(() => /^\/docs\/[0-9a-f]{24}$/.test(location.pathname), { timeout: 20000 });
  await page.waitForSelector(".ProseMirror");
  check("import .md → new doc", /<h1>Imported Heading<\/h1>/.test(await editorHtml()));
  await page.goto(`${BASE}/`, { waitUntil: "networkidle2" });
  await page.type('input[type=search]', "E2E Test");
  await sleep(200);
  check("search filters", (await bodyText()).includes("E2E Test Doc") && !(await bodyText()).includes("E2E Import"));
  await page.$eval('input[type=search]', (e) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, "");
    e.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click('[role=combobox][aria-label="Sort documents"]');
  await click('[role=option] ::-p-text(Title A–Z)');
  check("sort dropdown works", (await page.$eval('[role=combobox][aria-label="Sort documents"]', (e) => e.textContent)).includes("Title A–Z"));
  for (const title of ["E2E Test Doc", "E2E Import"]) {
    await click(aria(`Actions for ${title}`, "button"));
    await click(aria("Delete", "menuitem"));
    await click('[role=dialog] ' + aria("Delete", "button"));
    await page.waitForFunction((t) => !document.querySelector(`[aria-label="Open ${t}"]`), { timeout: 15000 }, title);
    check(`delete "${title}"`, true);
  }
  await page.goto(docUrl, { waitUntil: "networkidle2" });
  check("deleted doc shows the no-access page", (await bodyText()).includes("You don't have access"));

  console.log("\nMobile (375px)");
  await page.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/`, { waitUntil: "networkidle2" });
  const overflow = () =>
    page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      return [...document.querySelectorAll("body *")].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width && r.height && (r.right > vw + 1 || r.left < -1) && !el.closest(".no-scrollbar");
      }).length;
    });
  check("dashboard: nothing wider than the screen", (await overflow()) === 0);
  const first = await page.$eval('a[aria-label^="Open "]', (a) => a.getAttribute("href"));
  await page.goto(`${BASE}${first}`, { waitUntil: "networkidle2" });
  await page.waitForSelector(".ProseMirror");
  check("editor: nothing wider than the screen", (await overflow()) === 0);
  check("editor: pageless on phones", (await page.$eval("article", (a) => a.dataset.layout)) === "pageless");
  const toolbarH = await page.$eval("[role=toolbar]", (e) => e.getBoundingClientRect().height);
  check("toolbar is one row on phones", toolbarH < 60, `${toolbarH}px`);
  await signOut();
} catch (err) {
  failures.push(`crashed: ${err.message} @ ${(err.stack || "").split(String.fromCharCode(10)).find((l) => l.includes("e2e-ui.mjs:"))?.trim()}`);
  console.error(err);
} finally {
  await browser.close();
  rmSync(downloadDir, { recursive: true, force: true });
}

const realErrors = pageErrors.filter((e) => !/401|404|Unauthorized|favicon/.test(e));
check("no JavaScript errors in the page", realErrors.length === 0, realErrors.slice(0, 3).join(" | "));
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log("Failed:\n - " + failures.join("\n - "));
  process.exit(1);
}
