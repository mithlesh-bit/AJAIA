import type { ShareRole } from "./access";

/**
 * Transactional email templates. Email clients ignore <style> blocks and modern CSS,
 * so this uses table layout + inline styles, a hidden preheader, and a plain-text twin.
 */

const BRAND = "#5B4FE9";
const INK = "#18181B";
const MUTED = "#6B6B76";
const LINE = "#ECEAF3";
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function layout(opts: { preheader: string; body: string; footer: string }): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>Ajaia Docs</title>
</head>
<body style="margin:0;padding:0;background:#F4F2FB;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(opts.preheader)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F2FB;">
  <tr><td align="center" style="padding:40px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
      <tr><td style="padding:0 4px 20px;font-family:${FONT};">
        <table role="presentation" cellpadding="0" cellspacing="0"><tr>
          <td style="width:36px;height:36px;border-radius:10px;background:${BRAND};background-image:linear-gradient(135deg,#5B4FE9,#A64BE0 60%,#F26B5B);color:#fff;font-weight:700;font-size:18px;text-align:center;vertical-align:middle;">a</td>
          <td style="padding-left:10px;font-size:17px;font-weight:700;color:${INK};letter-spacing:-0.2px;">Ajaia Docs</td>
        </tr></table>
      </td></tr>
      <tr><td style="background:#FFFFFF;border-radius:18px;border:1px solid ${LINE};padding:36px 32px;font-family:${FONT};color:${INK};">
        ${opts.body}
      </td></tr>
      <tr><td style="padding:20px 8px 0;font-family:${FONT};font-size:12px;line-height:18px;color:${MUTED};text-align:center;">
        ${opts.footer}<br>Ajaia Docs &middot; Write together, beautifully.
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

function button(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 8px;"><tr>
  <td style="border-radius:12px;background:${BRAND};">
    <a href="${escapeHtml(href)}" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:12px;">${escapeHtml(label)}</a>
  </td></tr></table>`;
}

export function otpEmail({ code, minutes }: { code: string; minutes: number }) {
  const spaced = code.split("").join("&#8202;");
  const html = layout({
    preheader: `${code} is your Ajaia Docs sign-in code`,
    body: `
      <h1 style="margin:0 0 8px;font-size:22px;line-height:30px;font-weight:700;">Your sign-in code</h1>
      <p style="margin:0 0 24px;font-size:15px;line-height:24px;color:${MUTED};">Enter this code to sign in to Ajaia Docs. If you're new, we'll set up your account right away.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td align="center" style="background:#F6F5FF;border:1px dashed #C9C3F7;border-radius:14px;padding:22px 12px;">
          <div style="font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:36px;line-height:40px;font-weight:700;letter-spacing:10px;color:${BRAND};">${spaced}</div>
        </td>
      </tr></table>
      <p style="margin:22px 0 0;font-size:14px;line-height:22px;color:${MUTED};">This code expires in <strong style="color:${INK};">${minutes} minutes</strong> and can only be used once. Never share it with anyone.</p>`,
    footer: "Didn't try to sign in? You can safely ignore this email.",
  });
  const text = `Your Ajaia Docs sign-in code is ${code}\n\nIt expires in ${minutes} minutes. If you didn't try to sign in, ignore this email.`;
  return { subject: `${code} is your Ajaia Docs code`, html, text };
}

export function shareInviteEmail(opts: {
  inviterName: string;
  inviterEmail: string;
  docTitle: string;
  role: ShareRole;
  url: string;
  isNewUser: boolean;
}) {
  const access = opts.role === "editor" ? "edit" : "view";
  const inviter = escapeHtml(opts.inviterName);
  const title = escapeHtml(opts.docTitle);
  const html = layout({
    preheader: `${opts.inviterName} shared "${opts.docTitle}" with you`,
    body: `
      <p style="margin:0 0 6px;font-size:13px;font-weight:600;letter-spacing:0.6px;text-transform:uppercase;color:${BRAND};">Document shared with you</p>
      <h1 style="margin:0 0 16px;font-size:22px;line-height:30px;font-weight:700;">${inviter} invited you to ${access} a document</h1>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-radius:14px;">
        <tr><td style="padding:18px 18px;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="width:40px;height:48px;border-radius:8px;background:#F1EFFE;text-align:center;vertical-align:middle;font-size:20px;">&#128196;</td>
            <td style="padding-left:14px;">
              <div style="font-size:16px;font-weight:600;color:${INK};line-height:22px;">${title}</div>
              <div style="font-size:13px;color:${MUTED};line-height:20px;">Shared by ${inviter} &middot; ${escapeHtml(opts.inviterEmail)}</div>
            </td>
          </tr></table>
        </td></tr>
      </table>
      ${button(opts.url, "Open document")}
      <p style="margin:16px 0 0;font-size:14px;line-height:22px;color:${MUTED};">${
        opts.isNewUser
          ? "You don't need a password. Sign in with this email address and we'll send you a one-time code."
          : "Sign in with this email address to open it. It's also waiting in your <strong>Shared with me</strong> list."
      }</p>`,
    footer: "You received this because someone shared a document with this email address.",
  });
  const text = `${opts.inviterName} (${opts.inviterEmail}) invited you to ${access} "${opts.docTitle}" on Ajaia Docs.\n\nOpen it: ${opts.url}\n\nSign in with this email address; we'll send you a one-time code.`;
  return { subject: `${opts.inviterName} shared "${opts.docTitle}" with you`, html, text };
}
