# Ajaia Docs

**Write together, beautifully.** Ajaia Docs is a lightweight collaborative document editor. You can create and format documents, import files, and share them by email or by link, as an **editor** or a **viewer**. Sign-in is passwordless, using a one-time code sent by email.

**Live app:** https://ajaia-five.vercel.app · **Walkthrough video:** https://drive.google.com/file/d/1GDVDZDb5gC-3yw1IcUrkwDlH6PEgzwm1/view?usp=sharing · **API:** [`API.md`](API.md)

## Reviewing in 2 minutes

On the sign-in page, click **Alice**, **Bob** or **Carol** under "Reviewing? Use a demo account". This signs you in with one click, with no inbox needed. Demo accounts always use the code **`123456`**.

| Demo account | Email |
|---|---|
| Alice Sharma | `alice@ajaia.test` |
| Bob Mehta | `bob@ajaia.test` |
| Carol Iyer | `carol@ajaia.test` |

1. **As Alice:** create a document. Try the toolbar: a heading, bold, underline, highlight, alignment and lists. It autosaves.
2. Click **Share**, invite `bob@ajaia.test` as **Can view**, and set General access to **Anyone with the link**. Click **Copy link**.
3. **As Bob** (open the avatar menu and choose Sign out): the document appears under **Shared with me** with a "View only" badge. It opens read-only.
4. **As Carol:** open the copied link. Carol gets view access through the link, and the document now appears in her list.
5. **Real email:** sign in with your own email address. You'll receive a code. Then share a document with another real address, and that person receives a branded invite email.

## Features

| Area | What works |
|---|---|
| **Sign-in** | Passwordless email OTP (6 digits, valid for 10 minutes, single use, 5 attempts). Signing up and logging in are the same flow, and the user is asked for their name on first sign-in. Emails are sent through Gmail SMTP using Nodemailer, with branded HTML templates and plain-text fallbacks. |
| **Documents** | Create, rename (inline title), edit, delete (owner only), search, sort, and grid or list view. Each card shows a live preview of the content. |
| **Editor** | Title / Heading / Subheading, bold, italic, underline, strikethrough, highlight, links, left/center/right alignment, bulleted and numbered lists, quotes, undo/redo, clear formatting, markdown shortcuts, word count. |
| **Pages & downloads** | On desktop the editor shows **A4 pages** with page numbers; a block that won't fit moves to the next page and headings stay with their text. Phones are pageless. **Download → PDF** gives an A4 PDF with selectable text and page numbers; **Download → Word** gives a .docx with native headings, lists, links and formatting. Both are named after the document. |
| **Saving** | Autosaves about 0.8 s after you stop typing, with a live status ("Edited", "Saving…", "Saved 2m ago"). `Ctrl/Cmd+S` saves immediately, and you're warned before leaving with unsaved changes. If someone else saved in the meantime, you get a **409 conflict** message instead of silently overwriting their work. |
| **File import** | **`.txt`, `.md`, `.docx` up to 2 MB** become new editable documents, keeping headings, emphasis and lists. Use the button or **drag and drop a file anywhere on the dashboard**. |
| **Sharing** | Invite **any email** as Can edit or Can view. People without an account get an invite email, and an account is created when they first sign in (shown as "Invited" until then). You can change roles or remove people. **General access:** Restricted, or Anyone with the link (view or edit, sign-in required). The dashboard separates **Owned by me** from **Shared with me**. |
| **Security** | Every access rule is enforced on the server (403 wrong role, 404 no access). CSRF protection: cross-site `Origin` is rejected on writes and bodies must be JSON. Same-origin-only post-login redirects. Sanitized HTML everywhere. OTPs stored as HMACs, single-use, attempt limit enforced atomically (parallel guesses can't bypass it). MongoDB-backed rate limits (IPv6 grouped by /64) plus per-sender, per-recipient and global daily email budgets. Demo accounts can't send email or be renamed. .docx zip-bomb guard. Security headers (frame-deny, nosniff, HSTS, referrer and permissions policy). |
| **UI** | An original design system (warm "paper" palette with an iris-to-coral gradient, Plus Jakarta Sans and Fraunces fonts). Fully responsive: on mobile, the share dialog becomes a bottom sheet, the toolbar scrolls sideways, and creating documents uses a floating button. |

**Supported upload types:** `.txt`, `.md` / `.markdown`, `.docx`. Other files (PDF, images, `.doc`) are rejected with a clear message. Images inside `.docx` files are dropped.

## Tech stack

Next.js 16 (App Router, API routes on the Node.js runtime) · React 19 · TypeScript · TipTap 3 · MongoDB + Mongoose · Nodemailer (Gmail SMTP) · Tailwind CSS 4 · zod · Vitest.

## Run locally

Requirements: **Node.js 20+** and npm.

```bash
npm install
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
npm run dev                 # http://localhost:3000
```

The app runs **with an empty `.env`**:
- With no `MONGODB_URI`, an in-memory MongoDB starts automatically. Data resets when the server restarts.
- With no Gmail credentials, emails (OTP codes and invites) are **printed to the server console** instead of being sent.
- Demo accounts (code `123456`) work either way.

| Variable | Needed for | Notes |
|---|---|---|
| `MONGODB_URI` | Production | MongoDB Atlas free M0 works. The app uses the database `ajaia_docs` (override with `MONGODB_DB`). |
| `SESSION_SECRET` | Production | 32+ random characters. Signs sessions and keys the OTP hashes. |
| `GMAIL_USER` | Real emails | The Gmail address that sends mail. |
| `GMAIL_APP_PASSWORD` | Real emails | A Google **App password** (Google Account → Security → 2-Step Verification → App passwords). This is not your normal Gmail password. |
| `APP_URL` | Optional | Base URL for links in emails. Defaults to the request's origin. |

## Tests

```bash
npm test            # 39 unit/integration tests against a real in-memory MongoDB (~12 s)
npm run smoke       # 52 API checks against a running server (add a URL to test the live app)
npm run e2e         # 43 browser checks that click through the real UI in Chrome (dev server running)
npm run typecheck
npm run lint
```

`npm run e2e` drives your installed Chrome with puppeteer-core (set `CHROME_PATH` if needed). It covers every toolbar button, links, the dropdowns, A4 page view, PDF download (and reads the PDF back), sharing, viewer and link access, import, search, sort, delete, the 404 page, and the 375 px mobile layout.

| Suite | Covers |
|---|---|
| `tests/auth.test.ts` | The OTP lifecycle (only the hash is stored, single use, attempt limit, resend cooldown), the same account on re-login, demo accounts, rate-limit 429s with Retry-After, and escaping in email templates |
| `tests/documents.test.ts` | Create, edit and reopen with formatting; the 409 conflict; XSS sanitization; the full owner/editor/viewer/stranger matrix; sharing to a brand-new email; revoking access; link access (grant, list after first visit, turn off, direct share wins) |
| `tests/import.test.ts` | `.txt`, `.md` and `.docx` conversion (the `.docx` is generated in the test), script stripping, rejection of wrong, empty, oversized or fake files |
| `tests/access.test.ts` | The pure role and permission rules, including link precedence |

The first run downloads a MongoDB binary (about 100 MB) for `mongodb-memory-server`.

## Performance

The database is MongoDB Atlas in Mumbai (`ap-south-1`), so `vercel.json` pins the functions to Vercel's Mumbai region (`bom1`); before that, every query crossed to Washington and back (~1 s per request). The session token carries the user's id, name and email, so pages don't need a database call to know who is signed in. The dashboard is rendered with its data, and loading skeletons make every click respond immediately.

## Deploy (Vercel + MongoDB Atlas + Gmail, all free)

1. **MongoDB Atlas:** create a free M0 cluster. Create a database user that has access **only** to the `ajaia_docs` database. Under Network Access, allow `0.0.0.0/0`, because Vercel's IP addresses aren't fixed.
2. **Vercel:** import the repository (Next.js is detected automatically). Add `MONGODB_URI`, `SESSION_SECRET`, `GMAIL_USER` and `GMAIL_APP_PASSWORD`, then deploy.

## Project structure

```
src/
  app/
    api/auth/…           OTP request/verify, me, logout
    api/documents/…      CRUD, import, shares, link access
    login/  docs/[id]/   pages (server components check the session, then hand off to client UI)
  components/            AuthScreen, Dashboard, DocumentEditor, Toolbar, ShareDialog, ui kit, icons, toasts
  lib/
    access.ts            pure permission rules (owner > direct share > link)
    documents.ts         document service: every read and write, plus access checks
    otp.ts               passwordless sign-in
    rateLimit.ts         MongoDB-backed rate limiter
    mailer.ts emails.ts  Nodemailer transport and HTML email templates
    import.ts sanitize.ts  file import to sanitized HTML
    auth.ts session.ts   session cookie (JWT) and the current user
    db.ts models.ts seed.ts  Mongo connection, schemas, demo users
    validation.ts        zod schemas for every request body
tests/                   Vitest suites and helpers
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for design decisions, [API.md](API.md) for every endpoint, and [AI_WORKFLOW.md](AI_WORKFLOW.md) for how AI tools were used.
