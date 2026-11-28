# AI workflow note

## Tools used

- **Claude Code** (desktop app) acted as a pair programmer. It helped with scoping, writing code and tests, reading framework docs, and driving a built-in browser to click through the app on desktop and mobile screen sizes.

## Where AI materially sped things up

- **Turning the brief into a checklist.** It mapped every line of the assignment to "done / partial / missing". This is how gaps surfaced, such as reviewers needing two inboxes once sign-in became OTP-only.
- **Boilerplate and glue code:** Mongoose schemas, zod validators, route handlers, the toolbar, the share dialog, and the HTML email templates. These take a long time to type but are quick to review.
- **New framework versions.** Next.js 16 and TipTap 3 both have breaking changes. The AI read the docs bundled in `node_modules/next/dist/docs` and the TipTap type definitions, rather than relying on outdated memory. This surfaced that `middleware` is now `proxy`, that route `params` are Promises, and that underline and link are now built into StarterKit.
- **Test scaffolding,** including a `.docx` file generated inside the test and an in-memory MongoDB for each test file.

## What I changed or rejected

- **I set the scope; I didn't accept it.** The first version used password login and email sharing only for existing accounts, and it never sent any email. I rejected that. I asked for **email OTP** (sign-up and login as one flow), **Nodemailer** with proper branded templates, **"anyone with the link"** sharing, **rate limiting**, and a **complete, original, mobile-responsive UI redesign**. I also made it plan first, and build only after I approved the plan.
- **Stack choices were mine:** MongoDB instead of the Postgres that was first suggested, and Node.js inside Next.js route handlers after comparing it with a separate Express backend.
- **Reviewer access with OTP:** the AI pointed out that OTP-only sign-in would block reviewers. We agreed on a fixed code limited to the three `@ajaia.test` demo accounts, and no invite emails to those fake inboxes (which would otherwise bounce into my Gmail).
- **A concurrency bug caught by a test:** the first rate limiter did "find, then create", and a parallel burst of requests bypassed it. It was rewritten as a single atomic MongoDB pipeline upsert.
- **Problems found in review and in the browser, then fixed:**
  - a hydration mismatch caused by locale-formatted timestamps
  - menus nested inside links, which is invalid HTML and made the "…" menu open the document
  - dropdowns clipped by `overflow-hidden`
  - stale CSS served from the Turbopack cache
  - a TypeScript out-of-memory error caused by a generic Mongoose helper
  - `setState` called inside effects (flagged by the React Compiler lint rules)
- **Configuration slip:** my `.env` contained `MONGODB_URI=MONGO_URI=...`. The server log made it obvious, and it was fixed at the source.

## How correctness and quality were verified

- **Automated:** 28 Vitest tests against a real in-memory MongoDB. They cover the OTP lifecycle (hash only, single use, attempt cap, cooldown), rate-limit 429s, the full permission matrix, link-access precedence, sharing to brand-new emails, revoking access, 409 conflicts, XSS sanitization, `.docx`/`.md`/`.txt` import, and HTML escaping in email templates. `tsc`, ESLint and `next build` all pass.
- **Email:** Gmail SMTP credentials were checked with `transporter.verify()`, which logs in without sending anything. Both templates were rendered and inspected visually.
- **Manual, in a browser at 1366 px and at 375 px (mobile):**
  - demo sign-in, and the OTP screen with paste and auto-submit
  - creating, formatting and autosaving a document
  - sharing by email
  - switching general access to "Anyone with the link"
  - the mobile bottom sheet and floating action button
  - the console checked for errors
- **Print / PDF, checked in a real browser engine:** a PDF was generated with headless Chrome and its text extracted. The check confirmed A4 pages (595×842 pt), page numbers on every page, the title block, and the hidden app UI. This also surfaced that the dev server was serving stale CSS from Turbopack's cache. The production build had the rules all along, so the check was rerun against `next start`.
- **End-to-end smoke script:** `scripts/smoke.mjs` signs in as the demo users and checks 52 behaviours across every endpoint against a running server. It is reused after deploy.
- **Bugs a user found, then fixed:** delete didn't work because `window.confirm()` is silently blocked in embedded browsers and webviews. That was replaced with an in-app dialog, along with `window.prompt()` for links. The same pass found the 404 page crashing (a server component calling a client-module function), demo accounts locking out after 5 sign-ins, and the toolbar taking 3 rows on phones.
- **Code review:** I reviewed the generated code as I would a teammate's pull request, especially the access checks in `lib/documents.ts`, the HTML allow-list, the OTP handling, and the autosave pipeline.
