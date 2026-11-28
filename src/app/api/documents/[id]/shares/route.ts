import { NextResponse } from "next/server";
import { appUrl, handler, parseJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { shareDocument } from "@/lib/documents";
import { sendShareInvite } from "@/lib/invites";
import { rateLimit } from "@/lib/rateLimit";
import { shareSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/documents/:id/shares { email, role } -> { doc, emailSent }
 * Owner only. Works for any email: people without an account get one when they first sign in.
 * emailSent: true = invitation emailed, false = couldn't send (the owner can copy the link),
 * null = no email for this change (a role change, or a demo account involved).
 */
export const POST = handler(async (request: Request, { params }: Ctx) => {
  const user = await requireUser();
  await rateLimit("share", user.id);
  const { id } = await params;
  const input = await parseJson(request, shareSchema);
  const { doc, isNewShare, isNewUser } = await shareDocument(user.id, id, input);

  let emailSent: boolean | null = null;
  if (isNewShare) {
    const result = await sendShareInvite({
      sender: user,
      to: input.email,
      docTitle: doc.title,
      role: input.role,
      url: `${appUrl(request)}/docs/${doc.id}`,
      isNewUser,
    });
    emailSent = result === "skipped" ? null : result === "sent";
  }
  return NextResponse.json({ doc, emailSent });
});
