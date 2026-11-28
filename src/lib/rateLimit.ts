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
  // Email budget: protects the sending account's reputation and daily quota from abuse.
  mailGlobal: { limit: 400, windowMs: 24 * 60 * 60_000, message: "The app's daily email limit has been reached" },
  inviteEmailPerSender: { limit: 25, windowMs: 24 * 60 * 60_000, message: "Daily invitation email limit reached" },
  inviteEmailPerRecipient: { limit: 3, windowMs: 24 * 60 * 60_000, message: "This person has received enough invitations today" },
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

/**
 * Client IP for rate limiting. Prefers the headers Vercel sets itself (clients can't spoof them),
 * and groups IPv6 addresses by /64, the block one subscriber controls, so rotating addresses
 * inside it doesn't reset the limits.
 */
export function clientIp(request: Request): string {
  const raw =
    request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  return raw.includes(":") ? ipv6Prefix64(raw) : raw;
}

function ipv6Prefix64(ip: string): string {
  const [head, tail = ""] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const full = [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${full.slice(0, 4).map((h) => h.toLowerCase().replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
