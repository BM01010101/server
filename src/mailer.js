'use strict';

const nodemailer = require('nodemailer');

let transport = null;
let initialised = false;

function getTransport() {
  if (initialised) return transport;
  initialised = true;

  if (!process.env.SMTP_HOST) return transport;

  const port = Number(process.env.SMTP_PORT || 587);
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === 'true' || port === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
  return transport;
}

function confirmationEmail({ name, url }) {
  const greeting = name ? `Hi ${name},` : 'Hi,';
  const text = [
    greeting,
    '',
    'Confirm your email address to finish creating your Watch Party account:',
    url,
    '',
    'This link expires in 24 hours. If you did not sign up, you can ignore this email.',
  ].join('\n');

  const html = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#0b1020;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#e7ebf5">
  <div style="max-width:520px;margin:0 auto;background:#141b33;border:1px solid #263056;border-radius:14px;padding:28px">
    <h1 style="margin:0 0 12px;font-size:20px;color:#ffffff">Confirm your email</h1>
    <p style="margin:0 0 16px;line-height:1.6">${greeting}</p>
    <p style="margin:0 0 24px;line-height:1.6">Confirm your email address to finish creating your Watch Party account.</p>
    <p style="margin:0 0 24px">
      <a href="${url}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:9px;font-weight:600">Confirm email</a>
    </p>
    <p style="margin:0 0 8px;font-size:13px;color:#9aa4c0;line-height:1.6">Or paste this link into your browser:</p>
    <p style="margin:0 0 20px;font-size:13px;word-break:break-all"><a href="${url}" style="color:#a5b4fc">${url}</a></p>
    <p style="margin:0;font-size:13px;color:#9aa4c0;line-height:1.6">This link expires in 24 hours. If you did not sign up, you can ignore this email.</p>
  </div>
</body></html>`;

  return { subject: 'Confirm your Watch Party email', text, html };
}

/**
 * Sends the confirmation link. Without SMTP credentials the link is logged to
 * the server console and handed back to the caller so the flow still works.
 */
async function sendConfirmation({ to, name, url }) {
  const client = getTransport();

  if (!client) {
    console.log(`[mail] SMTP not configured — confirmation link for ${to}: ${url}`);
    return { delivered: false };
  }

  const message = confirmationEmail({ name, url });
  await client.sendMail({
    from: process.env.MAIL_FROM || 'Watch Party <no-reply@localhost>',
    to,
    ...message,
  });
  return { delivered: true };
}

module.exports = { sendConfirmation };
