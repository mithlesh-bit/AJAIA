import { connectDb } from "./db";
import { tooManyRequests } from "./errors";
import { RateLimit } from "./models";

/**
 * Fixed-window rate limiting backed by MongoDB, so limits hold across every
 * serverless instance (an in-memory Map would reset per instance on Vercel).
 * Expired windows are cleaned up by a TTL index.
 */
export const LIMITS = {
  otpRequestPerEmail: { limit: 5, windowMs: 60 * 60_000, message: "Too many codes requested for this email" },
  otpRequestPerIp: { limit: 20, windowMs: 60 * 60_000, message: "Too many sign-in attempts from your network" },
  otpVerifyPerIp: { limit: 30, windowMs: 10 * 60_000, message: "Too many verification attempts" },
  createDocument: { limit: 30, windowMs: 10 * 60_000, message: "You're creating documents too quickly" },
  importFile: { limit: 20, windowMs: 10 * 60_000, message: "Too many uploads" },
  writeDocument: { limit: 180, windowMs: 60_000, message: "Too many saves" },
  share: { limit: 30, windowMs: 10 * 60_000, message: "Too many sharing changes" },
} as const;

export type LimitName = keyof typeof LIMITS;

/** Counts one hit for `name:subject`; throws a 429 (with Retry-After) once over the limit. */
export async function rateLimit(name: LimitName, subject: string): Promise<void> {
  const { limit, windowMs, message } = LIMITS[name];
  const key = `${name}:${subject}`;
  await connectDb();
  const now = new Date();
  const live = { $gt: ["$expiresAt", now] };

  // One atomic upsert: increment inside an open window, or start a new window.
  // (Doing "find, then create" in two steps lets a burst of parallel requests all slip through.)
  const hit = () =>
    RateLimit.findOneAndUpdate(
      { key },
      [
        {
          $set: {
            count: { $cond: [live, { $add: ["$count", 1] }, 1] },
            expiresAt: { $cond: [live, "$expiresAt", new Date(now.getTime() + windowMs)] },
          },
        },
      ],
      { upsert: true, returnDocument: "after", updatePipeline: true },
    ).lean();

  // Two first-ever hits can race on the unique key; the loser simply retries once.
  const counter = await hit().catch((err: { code?: number }) => {
    if (err.code === 11000) return hit();
    throw err;
  });

  if (counter && counter.count > limit) {
    const retryAfter = (new Date(counter.expiresAt).getTime() - now.getTime()) / 1000;
    throw tooManyRequests(`${message}. Try again in ${formatWait(retryAfter)}.`, retryAfter);
  }
}

function formatWait(seconds: number): string {
  if (seconds < 60) return `${Math.ceil(seconds)} seconds`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

/** Best-effort client IP behind Vercel / proxies. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}
