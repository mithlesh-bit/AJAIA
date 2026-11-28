# API reference

All endpoints are Next.js Route Handlers running on the Node.js runtime, under `/api`.

- **Auth:** an httpOnly cookie `ajaia_session` holds a signed JWT (HS256, 7 days). It is set by `POST /api/auth/otp/verify`.
- **Bodies:** JSON, except file import, which is `multipart/form-data`.
- **Errors:** always returned as `{ "error": "<human-readable message>" }` with a meaningful status code.

| Status | Meaning |
|---|---|
| 400 | Validation failed, wrong or expired code, malformed JSON |
| 403 (CSRF) | A state-changing request came from another site's `Origin` |
| 415 | Body isn't `application/json` (all JSON endpoints require it; this blocks form-based CSRF) |
| 401 | Not signed in |
| 403 | Signed in, but your role doesn't allow this (for example, a viewer editing) |
| 404 | Not found, **or you have no access**. This is deliberate, so document IDs can't be probed. |
| 409 | Stale save: someone else saved since you loaded the document |
| 413 / 415 | Upload too large / unsupported file type |
| 429 | Rate limited. Includes a `Retry-After` header in seconds. |
| 502 | The email provider failed (the OTP wasn't sent) |

## Rate limits

Limits use fixed windows stored in MongoDB (`rate_limits` collection with a TTL index), so they hold across all serverless instances. Each window is updated with a single atomic upsert, so a burst of parallel requests can't slip past the limit.

| Limit | Per | Max |
|---|---|---|
| OTP requests | email | 5 per hour |
| OTP requests | IP | 20 per hour |
| OTP resend cooldown | email | 1 per 60 s |
| OTP verification | IP | 30 per 10 min |
| Wrong guesses per code | code | 5, after which the code is destroyed |
| Create document | user | 30 per 10 min |
| Import file | user | 20 per 10 min |
| Save (PATCH) | user | 180 per min (autosave runs about once a second at most) |
| Sharing changes (invite, revoke, link) | user | 30 per 10 min |
| Invitation emails | sender | 25 per day |
| Invitation emails | recipient | 3 per day |
| All emails (codes + invitations) | whole app | 400 per day |

---

## Auth (passwordless, email OTP)

Sign-up and log-in are the same flow. Request a code, then verify it. A new email gets an account on first verification.

### `POST /api/auth/otp/request`
```json
{ "email": "you@company.com" }
```
→ `200 { "sent": true, "demo": false, "cooldown": 60 }`

Emails a 6-digit code that is valid for 10 minutes. Only an HMAC of the code is stored. Requesting a new code invalidates the previous one.
For the seeded demo accounts (`*@ajaia.test`), no email is sent and the response has `"demo": true`. Their code is always `123456`. Demo accounts can't be renamed and never send invitation emails (anyone can sign in as them).
Errors: 400 (invalid email), 429 (rate limit or cooldown), 502 (email couldn't be sent).

### `POST /api/auth/otp/verify`
```json
{ "email": "you@company.com", "code": "123456" }
```
→ `200 { "user": PublicUser, "needsName": true }` and sets the session cookie.

Each code is single-use. A wrong code returns `400` with "N attempts left". After 5 wrong attempts the code is destroyed (`429`).

### `GET /api/auth/me`
→ `200 { "user": { id, name, email, verified, needsName } }`. Returns 401 when signed out.

### `PATCH /api/auth/me`
```json
{ "name": "Priya Kapoor" }
```
Sets the display name (asked on first sign-in). 1–60 characters.

### `POST /api/auth/logout`
Clears the session cookie. → `200 { "ok": true }`

---

## Documents

### `GET /api/documents`
→ `200 { "owned": DocumentSummary[], "shared": DocumentSummary[] }`

`shared` includes documents shared with you directly, plus documents with link access that you have opened at least once.

### `POST /api/documents`
```json
{ "title": "Optional title" }
```
→ `201 DocumentDetail`

### `POST /api/documents/import` (multipart, field `file`)
Accepts `.txt`, `.md` / `.markdown` or `.docx`, up to **2 MB**. Creates a new document with the converted, sanitized content.
→ `201 DocumentDetail`. Errors: 400 (empty file, or a corrupt or fake `.docx`), 413, 415.

### `GET /api/documents/:id`
→ `200 DocumentDetail`, or 404. The first visit through "anyone with the link" adds the document to your "Shared with me" list.

### `PATCH /api/documents/:id`
```json
{ "title": "New title", "content": "<p>…</p>", "version": 7 }
```
Send `title`, `content`, or both. `version` must be the latest version you saw.
→ `200 DocumentDetail` with `version` incremented. Errors: 403 (viewer), 409 (stale version).
The content is sanitized server-side to an allow-list of tags. Scripts, event handlers and inline styles are removed, except `text-align`.

### `DELETE /api/documents/:id`
Owner only. → `204`

---

## Sharing (owner only)

### `POST /api/documents/:id/shares`
```json
{ "email": "teammate@company.com", "role": "editor" }
```
`role` is `"viewer"` or `"editor"`. This works for **any** email. If nobody has an account with that email yet, a placeholder account is created and becomes theirs on first sign-in (it shows as "Invited" until then). Calling this again for the same person changes their role.
→ `200 { "doc": DocumentDetail, "emailSent": true | false | null }`

- `true`: an invite email was sent.
- `false`: the share worked but the email failed. The owner can copy the link instead.
- `null`: no email was needed (a role change, or a demo account).

### `DELETE /api/documents/:id/shares/:userId`
Revokes that person's access, including any access they had through the link. → `200 DocumentDetail`

### `PUT /api/documents/:id/link`
```json
{ "enabled": true, "role": "viewer" }
```
Turns "Anyone with the link" on or off and sets its role. Link visitors must still be signed in. A direct share always takes priority over the link role. → `200 DocumentDetail`

---

## Shapes

```ts
type Role = "owner" | "editor" | "viewer";

interface PublicUser { id: string; name: string; email: string; verified: boolean }

interface DocumentSummary {
  id: string;
  title: string;
  role: Role;                         // your role on this document
  via: "owner" | "direct" | "link";   // how you got access
  owner: PublicUser;
  shareCount: number;
  linkEnabled: boolean;
  preview: string;                    // plain-text excerpt, up to 220 characters
  updatedAt: string;                  // ISO date
}

interface DocumentDetail extends DocumentSummary {
  content: string;                    // sanitized HTML
  version: number;
  shares: { user: PublicUser; role: "viewer" | "editor" }[];
  linkAccess: { enabled: boolean; role: "viewer" | "editor" };
  importedFrom: string | null;
  createdAt: string;
}
```
