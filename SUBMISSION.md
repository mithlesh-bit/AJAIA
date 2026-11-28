# Submission

## Links

- **Live app:** _add Vercel URL here_
- **Walkthrough video:** _add link here_ (also in `VIDEO_URL.txt`)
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
- **Print / Save as PDF** (stretch: "Export to PDF"). The editor is pageless on screen; printing paginates onto A4 with page numbers, and the PDF is named after the document.
- MongoDB persistence. Rate limiting on every sensitive endpoint. Fully responsive, original UI with no sideways scrolling down to 320 px.
- `npm run smoke` runs 52 end-to-end API checks against a running server, local or deployed.

**Intentionally not built:** real-time co-editing and presence, comments, version history, Markdown/Word export, images and attachments, on-screen page boundaries. The reasons are in ARCHITECTURE.md.

**Next 2–4 hours:** version history with restore, Markdown export, live presence, and Playwright end-to-end tests.
