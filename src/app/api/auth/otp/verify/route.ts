import { NextResponse } from "next/server";
import { handler, parseJson } from "@/lib/api";
import { toPublicUser } from "@/lib/documents";
import { verifyOtp } from "@/lib/otp";
import { clientIp } from "@/lib/rateLimit";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "@/lib/session";
import { otpVerifySchema } from "@/lib/validation";

/**
 * POST /api/auth/otp/verify { email, code }
 * Checks the code, creates the account if needed, and sets the session cookie.
 * -> 200 { user, needsName }   400 wrong/expired code   429 too many attempts
 */
export const POST = handler(async (request: Request) => {
  const { email, code } = await parseJson(request, otpVerifySchema);
  const user = await verifyOtp(email, code, clientIp(request));

  const res = NextResponse.json({ user: toPublicUser(user), needsName: !user.name?.trim() });
  const session = await signSession({ id: String(user._id), name: user.name ?? "", email: user.email });
  res.cookies.set(SESSION_COOKIE, session, sessionCookieOptions);
  return res;
});
