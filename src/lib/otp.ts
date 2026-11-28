import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { connectDb } from "./db";
import { otpEmail } from "./emails";
import { HttpError, badRequest, tooManyRequests } from "./errors";
import { sendMail } from "./mailer";
import { Otp, User, type UserRecord } from "./models";
import { rateLimit } from "./rateLimit";
import { DEMO_OTP, SEED_USERS, isDemoEmail } from "./seed";
import { sessionSecret } from "./session";

/**
 * Passwordless sign-in. Sign-up and log-in are the same flow:
 * request a code for an email -> verify it -> the account exists (created if new).
 */
export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_S = 60;

const hashCode = (email: string, code: string) =>
  createHmac("sha256", sessionSecret()).update(`${email}:${code}`).digest("hex");

function codesMatch(a: string, b: string) {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function requestOtp(email: string, ip: string): Promise<{ demo: boolean; cooldown: number }> {
  // Demo accounts send no email, so the email-spam limits don't apply; reviewers switch between
  // them a lot. (Their sign-ins are still limited by the per-IP verify limit.)
  if (isDemoEmail(email)) return { demo: true, cooldown: 0 };
  await rateLimit("otpRequestPerIp", ip);
  await rateLimit("otpRequestPerEmail", email);

  await connectDb();
  const now = Date.now();
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const fresh = {
    codeHash: hashCode(email, code),
    attempts: 0,
    sentAt: new Date(now),
    expiresAt: new Date(now + OTP_TTL_MINUTES * 60_000),
  };

  // One atomic write: replace the previous code only if its resend cooldown has passed (or there
  // is none). Two simultaneous requests can't both pass the cooldown or collide on the unique key.
  const cooldownStart = new Date(now - OTP_RESEND_COOLDOWN_S * 1000);
  const replaced = await Otp.updateOne(
    { email, $or: [{ sentAt: { $lte: cooldownStart } }, { sentAt: { $exists: false } }] },
    { $set: fresh },
  );
  if (replaced.matchedCount === 0) {
    const inserted = await Otp.updateOne({ email }, { $setOnInsert: { email, ...fresh } }, { upsert: true }).catch(
      (err: { code?: number }) => (err.code === 11000 ? { upsertedCount: 0 } : Promise.reject(err)),
    );
    if (inserted.upsertedCount === 0) {
      const current = await Otp.findOne({ email }).select("sentAt").lean();
      const wait = current ? OTP_RESEND_COOLDOWN_S - (now - new Date(current.sentAt).getTime()) / 1000 : OTP_RESEND_COOLDOWN_S;
      throw tooManyRequests(`Please wait ${Math.ceil(wait)} seconds before requesting a new code.`, wait);
    }
  }

  try {
    await sendMail({ to: email, ...otpEmail({ code, minutes: OTP_TTL_MINUTES }) });
  } catch (err) {
    console.error("[otp] failed to send email", err);
    await Otp.deleteOne({ email });
    throw new HttpError(502, "We couldn't send the email right now. Please try again in a moment.");
  }
  return { demo: false, cooldown: OTP_RESEND_COOLDOWN_S };
}

export async function verifyOtp(email: string, code: string, ip: string): Promise<UserRecord> {
  await rateLimit("otpVerifyPerIp", ip);
  await connectDb();

  if (isDemoEmail(email)) {
    if (code !== DEMO_OTP) throw badRequest("Incorrect code. Demo accounts use 123456.");
  } else {
    // Spend an attempt *before* comparing, atomically. Parallel guesses each consume one, so the
    // attempt limit holds even under a burst of simultaneous requests.
    const otp = await Otp.findOneAndUpdate(
      { email, expiresAt: { $gt: new Date() }, attempts: { $lt: OTP_MAX_ATTEMPTS } },
      { $inc: { attempts: 1 } },
      { returnDocument: "after" },
    ).lean();
    if (!otp) {
      const exhausted = await Otp.exists({ email, attempts: { $gte: OTP_MAX_ATTEMPTS } });
      if (exhausted) {
        await Otp.deleteOne({ email });
        throw tooManyRequests("Too many incorrect attempts. Request a new code.", 1);
      }
      throw badRequest("This code has expired. Request a new one.");
    }
    if (!codesMatch(otp.codeHash, hashCode(email, code))) {
      const left = OTP_MAX_ATTEMPTS - otp.attempts;
      if (left <= 0) {
        await Otp.deleteOne({ email });
        throw tooManyRequests("Too many incorrect attempts. Request a new code.", 1);
      }
      throw badRequest(`Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.`);
    }
    // Single use: only the request that actually deletes this exact code signs in.
    const used = await Otp.deleteOne({ _id: otp._id, codeHash: otp.codeHash });
    if (used.deletedCount !== 1) throw badRequest("This code has already been used. Request a new one.");
  }

  // Sign-up and log-in are the same: upsert the account for this email.
  const now = new Date();
  const user = await User.findOneAndUpdate(
    { email },
    { $set: { lastLoginAt: now }, $setOnInsert: { email, name: SEED_USERS.find((u) => u.email === email)?.name ?? "" } },
    { upsert: true, returnDocument: "after" },
  ).lean<UserRecord>();
  if (!user.verifiedAt) {
    await User.updateOne({ _id: user._id }, { $set: { verifiedAt: now } });
    user.verifiedAt = now;
  }
  return user;
}
