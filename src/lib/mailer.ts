import nodemailer, { type Transporter } from "nodemailer";
import { rateLimit } from "./rateLimit";

export interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Mails "sent" without SMTP configured (local dev / tests). Tests read OTPs from here. */
export const devOutbox: Mail[] = [];

let transporter: Transporter | null = null;

function smtpConfigured() {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

function getTransporter(): Transporter {
  transporter ??= nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.GMAIL_USER,
      // Google shows app passwords as "abcd efgh ijkl mnop"; spaces aren't part of it.
      pass: process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, ""),
    },
  });
  return transporter;
}

/**
 * Sends an email through Gmail SMTP. Without credentials, it logs the mail
 * (dev/test only) so the app still works with zero setup.
 */
export async function sendMail(mail: Mail): Promise<void> {
  // Global daily budget across every kind of email (sign-in codes and invitations).
  await rateLimit("mailGlobal", "all");
  if (!smtpConfigured()) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Email is not configured: set GMAIL_USER and GMAIL_APP_PASSWORD");
    }
    devOutbox.push(mail);
    if (process.env.NODE_ENV !== "test") {
      console.info(`[mail:dev] to=${mail.to} subject="${mail.subject}"\n${mail.text}`);
    }
    return;
  }
  await getTransporter().sendMail({
    from: { name: "Ajaia Docs", address: process.env.GMAIL_USER! },
    to: mail.to,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
  });
}
