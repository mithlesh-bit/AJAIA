import { beforeEach, describe, expect, it } from "vitest";
import { escapeHtml, shareInviteEmail } from "@/lib/emails";
import { HttpError } from "@/lib/errors";
import { devOutbox } from "@/lib/mailer";
import { Otp, RateLimit, User } from "@/lib/models";
import { OTP_MAX_ATTEMPTS, requestOtp, verifyOtp } from "@/lib/otp";
import { LIMITS, rateLimit } from "@/lib/rateLimit";
import { sendShareInvite } from "@/lib/invites";
import { updateDisplayName } from "@/lib/profile";
import { DEMO_OTP } from "@/lib/seed";
import { status, setupTestDb } from "./helpers";

/** Passwordless sign-in, rate limiting and email templates, against a real (in-memory) MongoDB. */
setupTestDb();

let ip = 0;
const freshIp = () => `10.0.0.${++ip}`;

/** The code from the most recent email sent to `email` (dev outbox, no SMTP in tests). */
function lastCode(email: string) {
  const mail = devOutbox.filter((m) => m.to === email).at(-1);
  return mail?.text.match(/\b(\d{6})\b/)?.[1];
}

beforeEach(async () => {
  await Promise.all([Otp.deleteMany({}), RateLimit.deleteMany({})]);
});

describe("email OTP sign-in", () => {
  it("emails a code, stores only its hash, and creates the account on first verify", async () => {
    const email = "new.person@example.com";
    expect(await requestOtp(email, freshIp())).toEqual({ demo: false, cooldown: 60 });

    const code = lastCode(email)!;
    expect(code).toMatch(/^\d{6}$/);
    const stored = await Otp.findOne({ email }).lean();
    expect(stored?.codeHash).not.toContain(code);
    expect(await User.findOne({ email })).toBeNull(); // no account until verified

    const user = await verifyOtp(email, code, freshIp());
    expect(user).toMatchObject({ email, name: "" });
    expect(user.verifiedAt).toBeInstanceOf(Date);
    expect(await Otp.findOne({ email })).toBeNull(); // single use
    expect(await status(verifyOtp(email, code, freshIp()))).toBe(400);
  });

  it("signs an existing user into the same account (sign-up == log-in)", async () => {
    const email = "returning@example.com";
    await requestOtp(email, freshIp());
    const first = await verifyOtp(email, lastCode(email)!, freshIp());
    await Otp.deleteMany({}); // skip the resend cooldown
    await requestOtp(email, freshIp());
    const second = await verifyOtp(email, lastCode(email)!, freshIp());
    expect(String(second._id)).toBe(String(first._id));
  });

  it("counts wrong guesses and burns the code after the limit", async () => {
    const email = "guesser@example.com";
    await requestOtp(email, freshIp());
    const real = lastCode(email)!;
    const wrong = real === "000000" ? "111111" : "000000";

    const err = await verifyOtp(email, wrong, freshIp()).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.message).toContain(`${OTP_MAX_ATTEMPTS - 1} attempts left`);
    for (let i = 1; i < OTP_MAX_ATTEMPTS; i++) await verifyOtp(email, wrong, freshIp()).catch(() => {});
    // Even the right code no longer works: the code was deleted.
    expect(await status(verifyOtp(email, real, freshIp()))).toBe(400);
  });

  it("enforces a resend cooldown", async () => {
    await requestOtp("impatient@example.com", freshIp());
    expect(await status(requestOtp("impatient@example.com", freshIp()))).toBe(429);
  });

  it("demo accounts use the fixed code and never send email", async () => {
    const before = devOutbox.length;
    expect(await requestOtp("bob@ajaia.test", freshIp())).toEqual({ demo: true, cooldown: 0 });
    expect(devOutbox.length).toBe(before);
    expect(await status(verifyOtp("bob@ajaia.test", "999999", freshIp()))).toBe(400);
    expect((await verifyOtp("bob@ajaia.test", DEMO_OTP, freshIp())).name).toBe("Bob Mehta");
  });
});

describe("abuse resistance", () => {
  it("parallel wrong guesses can't exceed the attempt limit", async () => {
    const email = "burst@example.com";
    await requestOtp(email, freshIp());
    const real = lastCode(email)!;
    const wrong = real === "000000" ? "111111" : "000000";
    // 20 simultaneous guesses: only OTP_MAX_ATTEMPTS may ever be compared.
    const results = await Promise.all(
      Array.from({ length: 20 }, () => verifyOtp(email, wrong, freshIp()).then(() => "signed in", (e: Error) => e.message)),
    );
    expect(results.filter((m) => m.startsWith("Incorrect code")).length).toBeLessThanOrEqual(OTP_MAX_ATTEMPTS);
    expect(results).not.toContain("signed in");
    expect(await status(verifyOtp(email, real, freshIp()))).not.toBe(200); // code is burned
  });

  it("simultaneous code requests don't crash (one wins, the other waits)", async () => {
    const results = await Promise.all([1, 2, 3].map(() => requestOtp("race@example.com", freshIp()).then(() => 200, (e) => e.status)));
    expect(results.filter((s) => s === 200)).toHaveLength(1);
    expect(results.filter((s) => s === 429)).toHaveLength(2);
  });

  it("demo accounts can't be renamed (no impersonation in invites)", async () => {
    const bob = await User.findOne({ email: "bob@ajaia.test" }).lean();
    expect(await status(updateDisplayName({ id: String(bob!._id), email: bob!.email }, "Google Security"))).toBe(403);
  });

  it("invitations: never from or to demo accounts, and capped per recipient", async () => {
    const alice = { id: "a1", name: "Alice", email: "alice@ajaia.test" };
    const real = { id: "r1", name: "Riya", email: "riya@example.com" };
    const base = { docTitle: "Plan", role: "viewer" as const, url: "https://x.test/docs/1", isNewUser: true };
    expect(await sendShareInvite({ ...base, sender: alice, to: "victim@example.com" })).toBe("skipped");
    expect(await sendShareInvite({ ...base, sender: real, to: "bob@ajaia.test" })).toBe("skipped");
    const sent = [];
    for (let i = 0; i < 5; i++) sent.push(await sendShareInvite({ ...base, sender: real, to: "friend@example.com" }));
    expect(sent).toEqual(["sent", "sent", "sent", "failed", "failed"]);
  });
});

describe("rate limiting", () => {
  it("allows up to the limit, then answers 429 with a Retry-After", async () => {
    const { limit } = LIMITS.share;
    for (let i = 0; i < limit; i++) await rateLimit("share", "user-1");
    const err = await rateLimit("share", "user-1").catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(429);
    expect(err.retryAfter).toBeGreaterThan(0);
    await rateLimit("share", "user-2"); // other subjects are unaffected
  });

  it("caps OTP requests per email", async () => {
    await Promise.all(
      Array.from({ length: LIMITS.otpRequestPerEmail.limit }, () => rateLimit("otpRequestPerEmail", "spam@example.com")),
    );
    expect(await status(requestOtp("spam@example.com", freshIp()))).toBe(429);
  });
});

describe("email templates", () => {
  it("escapes user-controlled text in the share invite", () => {
    const mail = shareInviteEmail({
      inviterName: "<img src=x onerror=alert(1)>",
      inviterEmail: "a@b.c",
      docTitle: 'Plan "Q4" <script>',
      role: "editor",
      url: "https://app.example/docs/1",
      isNewUser: true,
    });
    expect(mail.html).not.toMatch(/<script>|<img src=x/);
    expect(mail.html).toContain(escapeHtml('Plan "Q4" <script>'));
    expect(mail.html).toContain("https://app.example/docs/1");
    expect(mail.text).toContain("https://app.example/docs/1");
  });
});
