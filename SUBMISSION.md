# Submission

## Links

- **Live app:** https://ajaia-five.vercel.app
- **Walkthrough video:** https://drive.google.com/file/d/1GDVDZDb5gC-3yw1IcUrkwDlH6PEgzwm1/view?usp=sharing (also in `VIDEO_URL.txt`)
- **Test accounts:** on the sign-in page, click **Alice**, **Bob** or **Carol** for one-click sign-in. Their emails are `alice@ajaia.test`, `bob@ajaia.test` and `carol@ajaia.test`, and their code is **`123456`**. Any real email address also works: a code is emailed to it.

## What's included

| Item | Location |
|---|---|
| Source code | `src/` (pages, API routes, components, lib), `tests/` |
| Setup and run instructions | [README.md](README.md) |
| Architecture note | [ARCHITECTURE.md](ARCHITECTURE.md) |
| API reference (every endpoint, error and rate limit) | [API.md](API.md) |
| AI workflow note | [AI_WORKFLOW.md](AI_WORKFLOW.md) |
| Walkthrough video URL | [VIDEO_URL.txt](VIDEO_URL.txt) |
| Automated tests | `tests/*.test.ts`, run with `npm test` (28 tests) |
| Environment template | `.env.example` |

## Status

**Working end to end:**

- Passwordless **email OTP** sign-in (sign-up and log-in are the same flow), sent through Nodemailer and Gmail with branded HTML templates.
- Create, rename, edit, delete, search and reopen documents. Formatting: headings, bold, italic, underline, strikethrough, highlight, links, alignment, lists and quotes. Autosave, plus a **409** when two people's saves conflict.
- `.txt`, `.md` and `.docx` import, using a button or drag and drop (2 MB limit; supported types are listed in the UI).
- Sharing by email to **anyone** (an invite email is sent, and the account is created on first sign-in), with **Can edit / Can view** roles, changing roles and revoking access. **Anyone with the link** (view or edit). Dashboard filters separate "Owned by me" from "Shared with me". Every rule is enforced on the server.
- **A4 page-by-page view** on desktop (pageless on phones) and **one-click download as **PDF or Word (.docx)** (stretch: "Export").
- MongoDB persistence. Rate limiting on every sensitive endpoint. Fully responsive, original UI with no sideways scrolling down to 320 px.
- Security hardening: CSRF protection, same-origin redirects, race-safe OTP attempts, email abuse budgets, zip-bomb guard, security headers (details in README).
- Automated checks: 39 unit/integration tests, 52 API smoke checks (`npm run smoke`), 43 browser end-to-end checks (`npm run e2e`).

**Intentionally not built:** real-time co-editing and presence, comments, version history, Markdown export, images and attachments. The reasons are in ARCHITECTURE.md.

**Next 2–4 hours:** version history with restore, Markdown export, live presence, and Playwright end-to-end tests.
