# Architecture note

## What I optimized for

The brief asks for a coherent slice built within a timebox, not Docs feature parity. I put the depth into the parts a reviewer actually exercises:

- **an editor that feels solid**
- **sharing that is really enforced and easy to use** (by email *and* by link)
- **file import that keeps structure**
- **frictionless sign-in**
- **data that survives a refresh**

I made deliberate cuts everywhere else.

## Shape of the system

```
Browser (React 19 + TipTap 3)
   │  fetch JSON / multipart
   ▼
Next.js Route Handlers (Node.js runtime)                 src/app/api/**
   │  requireUser() → rateLimit() → zod parse → service → JSON
   │  (HttpError / ZodError → { error } + status + Retry-After)
   ▼
Services                                                  src/lib/*
   documents.ts  (access checks built in)   otp.ts   rateLimit.ts   import.ts
   │                                            │
   ▼                                            ▼
MongoDB (Mongoose)                         Nodemailer → Gmail SMTP
   users · documents{shares[], linkAccess, linkVisitors[]} · otps (TTL) · rate_limits (TTL)
```

- **One deployable.** Next.js serves both the UI and the API, and the backend is plain Node.js in route handlers. A separate Express service would add a second deploy, CORS, cross-site cookies and cold starts, without improving the product at this scope.
- **Thin routes, fat services.** Routes authenticate, rate limit, validate and translate errors. Business rules live in `lib/`, which is also what the integration tests exercise. Access checks are *inside* the document service, so a new route can't forget them.
- **Permissions are pure functions** (`lib/access.ts`): `getAccess(doc, userId)` returns `{ role, via }`, using the precedence **owner > direct share > link**.

## Data model (MongoDB, database `ajaia_docs`)

| Collection | Fields | Notes |
|---|---|---|
| `users` | email (unique), name, verifiedAt, lastLoginAt | A row may exist **before** the person ever signs in (they were invited by email). `verifiedAt` stays null until their first sign-in, and the UI shows them as "Invited". |
| `documents` | title, content (sanitized HTML), owner, `shares[{user, role}]`, `linkAccess{enabled, role}`, `linkVisitors[]`, version, importedFrom | Shares are **embedded**: they're always read together with the document, there are only a few per document, and granting or revoking is one atomic update. Indexed on `owner`, `shares.user` and `linkVisitors`. |
| `otps` | email (unique), codeHash (HMAC-SHA256), attempts, expiresAt | A **TTL index** deletes expired codes automatically. There is one live code per email. |
| `rate_limits` | key, count, expiresAt | Fixed-window counters with a TTL index, shared by every serverless instance. |

## Key decisions

| Decision | Why | Tradeoff |
|---|---|---|
| **Passwordless email OTP; sign-up and log-in are one flow** | No passwords to store or reset. Being invited by email and signing in by email fit together naturally: invite an address, and its owner proves ownership with a code. | It depends on email delivery, so OTP requests return a clear 502 if sending fails. Gmail SMTP has daily sending limits. |
| **Fixed code (`123456`) for the three `@ajaia.test` demo accounts only** | Reviewers need two or more accounts to test sharing, and those inboxes don't exist. The demo path is clearly labelled and limited to those exact addresses. | It's a known backdoor for those three accounts, which is acceptable for a demo. I would remove it for production. |
| **Share to any email, even without an account** | This removes the "user not found" dead end. A placeholder user is created and becomes theirs when they first sign in. No separate `invites` collection is needed. | Placeholder rows can pile up. A cleanup job is future work. |
| **"Anyone with the link" requires sign-in** | Every edit is attributable to a person. The document lands in the visitor's "Shared with me" list after their first visit (`linkVisitors`). Turning the link off immediately hides it again. | No anonymous viewing. |
| **Store sanitized HTML** (`sanitize-html` allow-list, applied on every write and import) | HTML is the common format across the editor, `.md` import (marked) and `.docx` import (mammoth). Shared documents render in other people's browsers, so scripts, event handlers and styles are stripped (only `text-align` survives). | The allow-list must grow along with the editor's features. |
| **Optimistic concurrency** (`version` field, 409 on a mismatch) | Two editors can't silently overwrite each other. It's one atomic `findOneAndUpdate({_id, version})`. | It detects conflicts but doesn't merge them. Real-time collaboration is the proper fix. |
| **MongoDB-backed rate limiting with an atomic pipeline upsert** | An in-memory limiter resets on every serverless instance. A first "find, then create" version let a parallel burst slip through, which a test caught. The fix is a single atomic upsert that either increments or starts a new window. | It adds one database round-trip per limited request. |
| **No access returns 404, the wrong role returns 403** | Strangers can't probe document IDs. Viewers get a clear "view-only" message. | None worth noting. |
| **Autosave pipeline** (debounce, one request in flight, edits merged, retry) | Feels like a modern editor. Edits made while a save is in flight are merged into the next save rather than dropped. | It sends the whole document on each save, which is fine at this scale. |
| **Email templates as table layout with inline styles, plus a plain-text twin** | Email clients ignore modern CSS. User-controlled text (names, titles) is HTML-escaped, which is tested. | None worth noting. |
| **Visual A4 pagination via editor decorations** | No layout engine needed: after each change we measure every block (with our spacers hidden, so measurements are stable) and insert invisible spacer widgets so a block that would cross a page edge starts on the next sheet; headings move with their text. Stored HTML never changes. Phones stay pageless. | A single paragraph taller than a page still runs across the gap. |
| **PDF built in the browser (pdfmake)** | Real, selectable text in one click, with no print dialog and no server-side Chrome (heavy on serverless). The library loads only when clicked. | The PDF uses Roboto, not the on-screen fonts. |
| **Functions in the database's region; identity in the token** | Atlas is in Mumbai, so functions run in `bom1`. Each request was crossing the Atlantic per query (~1 s). The JWT carries id/name/email, so auth needs no DB call. | Renaming yourself re-issues the cookie. |
| **Zero-setup local dev** | With no `MONGODB_URI`, the app uses in-memory MongoDB. With no Gmail credentials, emails are printed to the console. | Local data is lost when the server restarts. |
| **Original visual design, fully responsive** | Warm paper palette, iris-to-coral brand, Fraunces serif for headings. It's inspired by document tools but not a copy. On mobile, dialogs become bottom sheets, the toolbar scrolls sideways, and a floating button handles creation. | None worth noting. |

## What I deliberately did not build

- **Real-time co-editing and presence** (Yjs/CRDT over websockets). This needs a stateful server that serverless hosting doesn't provide. The 409 conflict detection is the honest stopgap.
- Comments and suggestion mode, version history, Markdown/Word export, images and attachments, folders, notifications other than invite emails, and admin or user management.

## What I'd build next (with 2–4 more hours)

1. **Version history.** Snapshot content every few saves into a `revisions` collection, with restore. The `version` counter already exists.
2. **Export to Markdown and .docx** (turndown / docx), next to the existing Print / PDF.
3. **Live presence.** A "Bob is viewing" indicator via SSE or polling on `version`, as a step toward real-time collaboration.
4. **Playwright end-to-end tests** for the invite → sign in → open flow, and a cleanup job for unclaimed invited users.
