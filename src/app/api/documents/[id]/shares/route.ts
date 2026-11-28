import { NextResponse } from "next/server";
import { appUrl, handler, parseJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { shareDocument } from "@/lib/documents";
import { shareInviteEmail } from "@/lib/emails";
import { sendMail } from "@/lib/mailer";
import { rateLimit } from "@/lib/rateLimit";
import { isDemoEmail } from "@/lib/seed";
import { shareSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/documents/:id/shares { email, role } -> { doc, emailSent }
 * Owner only. Works for any email: people without an account get one when they first sign in.
 * New invitees get an email; a failed email never fails the share (the owner can copy the link).
 */
export const POST = handler(async (request: Request, { params }: Ctx) => {
  const user = await requireUser();
  await rateLimit("share", user.id);
  const { id } = await params;
  const input = await parseJson(request, shareSchema);
  const { doc, isNewShare, isNewUser } = await shareDocument(user.id, id, input);

  // null = no email needed: a role change, or a demo account whose @ajaia.test inbox doesn't exist.
  let emailSent: boolean | null = null;
  if (isNewShare && !isDemoEmail(input.email)) {
    try {
      await sendMail({
        to: input.email,
        ...shareInviteEmail({
          inviterName: user.name,
          inviterEmail: user.email,
          docTitle: doc.title,
          role: input.role,
          url: `${appUrl(request)}/docs/${doc.id}`,
          isNewUser,
        }),
      });
      emailSent = true;
    } catch (err) {
      console.error("[share] invite email failed", err);
      emailSent = false;
    }
  }
  return NextResponse.json({ doc, emailSent });
});
