import type { ShareRole } from "./access";
import { shareInviteEmail } from "./emails";
import { HttpError } from "./errors";
import { sendMail } from "./mailer";
import { rateLimit } from "./rateLimit";
import { isDemoEmail } from "./seed";

export type InviteResult = "sent" | "skipped" | "failed";

/**
 * Emails a share invitation, within the anti-abuse rules:
 *  - demo accounts never send email (anyone can sign in as them, so they'd be a spam relay);
 *  - demo inboxes don't exist, so nothing is sent to them either;
 *  - per-sender and per-recipient daily caps, plus the global mail budget in sendMail.
 * Never throws: the share itself already succeeded; the owner can still copy the link.
 */
export async function sendShareInvite(opts: {
  sender: { id: string; name: string; email: string };
  to: string;
  docTitle: string;
  role: ShareRole;
  url: string;
  isNewUser: boolean;
}): Promise<InviteResult> {
  if (isDemoEmail(opts.sender.email) || isDemoEmail(opts.to)) return "skipped";
  try {
    await rateLimit("inviteEmailPerSender", opts.sender.id);
    await rateLimit("inviteEmailPerRecipient", opts.to);
    await sendMail({
      to: opts.to,
      ...shareInviteEmail({
        inviterName: opts.sender.name,
        inviterEmail: opts.sender.email,
        docTitle: opts.docTitle,
        role: opts.role,
        url: opts.url,
        isNewUser: opts.isNewUser,
      }),
    });
    return "sent";
  } catch (err) {
    if (!(err instanceof HttpError)) console.error("[invite] email failed", err);
    return "failed";
  }
}
