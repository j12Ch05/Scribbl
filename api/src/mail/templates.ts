import { isReminderPayload, renderReminder } from './reminder-template';
import type { ReminderPayload } from './reminder-template';

export type Rendered = { subject: string; text: string; html: string };

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

const esc = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const safeUrl = (v: unknown): string | null => {
  try {
    const u = new URL(str(v));
    return u.protocol === 'https:' || u.protocol === 'http:'
      ? u.toString()
      : null;
  } catch {
    return null;
  }
};

const wrap = (title: string, body: string): string =>
  `<!doctype html><html><body style="margin:0;padding:24px;background:#f5f5f7;font-family:Arial,Helvetica,sans-serif;color:#1b1b1f">` +
  `<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:8px;padding:24px">` +
  `<h1 style="font-size:20px;margin:0 0 16px">${esc(title)}</h1>${body}` +
  `<p style="color:#6b6b76;font-size:12px;margin:24px 0 0">Scribbl Week</p></div></body></html>`;

/** Keep only what is safe to store after an email was sent or given up on: never the link or the code. */
export const scrub = (
  payload: Record<string, unknown>,
): Record<string, string> => {
  const handle = str(payload.handle);
  return handle ? { handle } : {};
};

/** Returns null for an unknown type or a payload that cannot be rendered safely. */
export function render(
  type: string,
  payload: Record<string, unknown>,
): Rendered | null {
  const handle = str(payload.handle) || 'there';

  if (type === 'verify') {
    const link = safeUrl(payload.link);
    if (!link) return null;
    return {
      subject: 'Confirm your email - Scribbl Week',
      text:
        `Hi ${handle},\n\nConfirm your email address to finish creating your Scribbl Week account:\n\n${link}\n\n` +
        `The link works for 15 minutes. If you did not create an account, you can ignore this message.\n`,
      html: wrap(
        'Confirm your email',
        `<p>Hi ${esc(handle)},</p><p>Confirm your email address to finish creating your account.</p>` +
          `<p><a href="${esc(link)}" style="display:inline-block;padding:10px 16px;background:#6a00ff;color:#ffffff;text-decoration:none;border-radius:6px">Confirm email</a></p>` +
          `<p style="font-size:13px">Or open this link:<br>${esc(link)}</p>` +
          `<p style="font-size:13px">The link works for 15 minutes. If you did not create an account, you can ignore this message.</p>`,
      ),
    };
  }

  if (type === 'otp') {
    const code = str(payload.code);
    if (!/^[A-Z0-9]{6,16}$/.test(code)) return null;
    const shown =
      code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
    return {
      subject: 'Your Scribbl Week reset code',
      text:
        `Hi ${handle},\n\nYour password reset code is:\n\n${shown}\n\n` +
        `It works for 15 minutes and allows 3 attempts. If you did not ask for a reset, ignore this message: your password has not changed.\n`,
      html: wrap(
        'Your reset code',
        `<p>Hi ${esc(handle)},</p><p>Your password reset code is:</p>` +
          `<p style="font-size:26px;letter-spacing:3px;font-family:Consolas,Menlo,monospace;margin:16px 0"><strong>${esc(shown)}</strong></p>` +
          `<p style="font-size:13px">It works for 15 minutes and allows 3 attempts. If you did not ask for a reset, ignore this message: your password has not changed.</p>`,
      ),
    };
  }

  if (type === 'reminder') {
    if (!isReminderPayload(payload)) return null;
    // same rule as the verify link: only http(s) links reach the email
    const p: ReminderPayload = {
      ...payload,
      appUrl: safeUrl(payload.appUrl) ?? '',
    };
    const m = renderReminder(p);
    return {
      subject: m.subject,
      text: m.text,
      html: wrap('Event reminder', m.html),
    };
  }

  return null;
}
