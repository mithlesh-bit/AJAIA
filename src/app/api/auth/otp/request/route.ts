import { NextResponse } from "next/server";
import { handler, parseJson } from "@/lib/api";
import { requestOtp } from "@/lib/otp";
import { clientIp } from "@/lib/rateLimit";
import { otpRequestSchema } from "@/lib/validation";

/**
 * POST /api/auth/otp/request { email }
 * Emails a 6-digit code. Works for new and existing emails alike (sign-up == log-in).
 * -> 200 { sent: true, demo, cooldown }   429 if rate limited   502 if the email can't be sent
 */
export const POST = handler(async (request: Request) => {
  const { email } = await parseJson(request, otpRequestSchema);
  const { demo, cooldown } = await requestOtp(email, clientIp(request));
  return NextResponse.json({ sent: true, demo, cooldown });
});
