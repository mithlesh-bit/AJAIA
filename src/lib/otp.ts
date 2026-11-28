import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { connectDb } from "./db";
import { otpEmail } from "./emails";
import { HttpError, badRequest, tooManyRequests } from "./errors";
import { sendMail } from "./mailer";
import { Otp, User, type UserRecord } from "./models";
import { rateLimit } from "./rateLimit";
import { DEMO_OTP, isDemoEmail } from "./seed";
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
  const existing = await Otp.findOne({ email }).lean();
  if (existing) {
    const age = (Date.now() - new Date(existing.createdAt).getTime()) / 1000;
    if (age < OTP_RESEND_COOLDOWN_S) {
      const wait = OTP_RESEND_COOLDOWN_S - age;
      throw tooManyRequests(`Please wait ${Math.ceil(wait)} seconds before requesting a new code.`, wait);
    }
  }

  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  // Replace any previous code: only the newest one is valid.
  await Otp.deleteOne({ email });
  await Otp.create({
    email,
    codeHash: hashCode(email, code),
    attempts: 0,
    expiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60_000),
  });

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
    const otp = await Otp.findOne({ email }).lean();
    if (!otp || new Date(otp.expiresAt).getTime() < Date.now()) {
      throw badRequest("This code has expired. Request a new one.");
    }
    if (otp.attempts >= OTP_MAX_ATTEMPTS) {
      await Otp.deleteOne({ email });
      throw tooManyRequests("Too many incorrect attempts. Request a new code.", 1);
    }
    if (!codesMatch(otp.codeHash, hashCode(email, code))) {
      const { attempts } = (await Otp.findOneAndUpdate(
        { email },
        { $inc: { attempts: 1 } },
        { returnDocument: "after" },
      ).lean()) ?? { attempts: OTP_MAX_ATTEMPTS };
      const left = OTP_MAX_ATTEMPTS - attempts;
      if (left <= 0) {
        await Otp.deleteOne({ email });
        throw tooManyRequests("Too many incorrect attempts. Request a new code.", 1);
      }
      throw badRequest(`Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.`);
    }
    await Otp.deleteOne({ email }); // single use
  }

  // Sign-up and log-in are the same: upsert the account for this email.
  const now = new Date();
  const user = await User.findOneAndUpdate(
    { email },
    { $set: { lastLoginAt: now }, $setOnInsert: { email, name: "" } },
    { upsert: true, returnDocument: "after" },
  ).lean<UserRecord>();
  if (!user.verifiedAt) {
    await User.updateOne({ _id: user._id }, { $set: { verifiedAt: now } });
    user.verifiedAt = now;
  }
  return user;
}
