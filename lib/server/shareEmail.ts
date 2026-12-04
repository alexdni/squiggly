import 'server-only';
// The invitation email for a shared session or project, sent through Resend (the same sender Supabase Auth
// uses for confirmation and reset mail). It names who shared and links to the share; it carries
// no free text from the sharer and no file name, since file names often contain a person's name.

const RESEND_URL = 'https://api.resend.com/emails';
const DEFAULT_FROM = 'Squiggly <noreply@squiggly.alexni.ai>';
const LOGO_URL = 'https://squiggly.alexni.ai/squiggly-logo.png';
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/**
 * The site an emailed link points at. The request's own origin is used only when it is one of this
 * deployment's known addresses (so a share made on a preview opens that preview); anything else,
 * such as a forged Host header behind a proxy, falls back to the configured site.
 */
export function shareLinkOrigin(requestUrl: string, env: Record<string, string | undefined> = process.env): string {
  const toOrigin = (value: string | undefined): string | null => {
    if (!value) return null;
    try {
      return new URL(/^https?:\/\//.test(value) ? value : `https://${value}`).origin;
    } catch {
      return null;
    }
  };
  // Vercel sets the VERCEL_* host names itself; NEXT_PUBLIC_APP_URL is the operator's
  const canonical = toOrigin(env.VERCEL_PROJECT_PRODUCTION_URL) ?? toOrigin(env.NEXT_PUBLIC_APP_URL);
  const known = [canonical, toOrigin(env.NEXT_PUBLIC_APP_URL), toOrigin(env.VERCEL_BRANCH_URL), toOrigin(env.VERCEL_URL)];
  const requested = toOrigin(requestUrl);
  if (requested && known.includes(requested)) return requested;
  return canonical ?? 'http://localhost:3000';
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export type ShareKind = 'session' | 'project';

export function shareEmail(sharerEmail: string, link: string, kind: ShareKind = 'session'): { subject: string; html: string; text: string } {
  const what = kind === 'project' ? 'an EEG project' : 'an EEG session';
  const detail = kind === 'project' ? 'You can view its sessions and their analyses.' : 'You can view the recording and its analysis.';
  const who = escapeHtml(sharerEmail);
  const href = escapeHtml(link);
  const subject = `${sharerEmail} shared ${what} with you on Squiggly`;
  const text = [
    `${sharerEmail} shared ${what} with you on Squiggly. ${detail}`,
    '',
    `View it: ${link}`,
    '',
    'Sign in with this email address to see it under "Shared with me". If you do not have a Squiggly account yet, the link takes you to sign-up first.',
    '',
    'Squiggly is for educational and research use only. It is not a diagnostic tool.',
  ].join('\n');
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>A ${kind} was shared with you</title>
</head>
<body style="margin:0; padding:0; background-color:#f8f6ff;">
<div style="display:none; max-height:0; overflow:hidden; opacity:0; color:#f8f6ff;">${who} shared ${what} with you on Squiggly.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f8f6ff" style="background-color:#f8f6ff;">
  <tr>
    <td align="center" style="padding:40px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
        <tr>
          <td align="center" style="padding:0 0 28px 0;">
            <img src="${LOGO_URL}" width="232" height="32" alt="Squiggly" style="display:block; border:0; width:232px; height:32px; font-family:Arial,Helvetica,sans-serif; font-size:26px; font-weight:bold; color:#1e004b;">
          </td>
        </tr>
        <tr>
          <td bgcolor="#773dff" style="height:6px; line-height:6px; font-size:0; border-radius:12px 12px 0 0; background-color:#773dff; background-image:linear-gradient(90deg,#773dff 0%,#fc8ac8 100%);">&nbsp;</td>
        </tr>
        <tr>
          <td bgcolor="#ffffff" style="background-color:#ffffff; border-radius:0 0 12px 12px; padding:36px 36px 32px 36px; font-family:${FONT};">
            <h1 style="margin:0 0 14px 0; font-size:22px; line-height:30px; font-weight:700; color:#1e004b;">A ${kind} was shared with you</h1>
            <p style="margin:0 0 26px 0; font-size:16px; line-height:25px; color:#3d3552;"><strong style="color:#1e004b;">${who}</strong> shared ${what} with you on Squiggly. ${detail}</p>
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" bgcolor="#773dff" style="border-radius:8px; background-color:#773dff;">
                  <a href="${href}" style="display:inline-block; padding:13px 28px; font-family:${FONT}; font-size:16px; line-height:20px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">View the ${kind}</a>
                </td>
              </tr>
            </table>
            <p style="margin:26px 0 6px 0; font-size:13px; line-height:20px; color:#6b6480;">If the button does not work, copy this link into your browser:</p>
            <p style="margin:0; font-size:13px; line-height:20px; word-break:break-all;"><a href="${href}" style="color:#5b1fe0;">${href}</a></p>
            <p style="margin:26px 0 0 0; padding:18px 0 0 0; border-top:1px solid #ebe5fb; font-size:13px; line-height:20px; color:#6b6480;">Sign in with this email address to find it under &ldquo;Shared with me&rdquo;. No Squiggly account yet? The link takes you to sign-up first. If you were not expecting this, you can ignore this email.</p>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:22px 12px 0 12px; font-family:${FONT}; font-size:12px; line-height:18px; color:#8a83a0;">
            Squiggly &middot; EEG Assessment Platform<br>
            For educational and research use only. Not a diagnostic tool.
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>
`;
  return { subject, html, text };
}

/** Sends the invitation. False when mail is not configured or the provider refuses; never throws. */
export async function sendShareEmail(to: string, sharerEmail: string, link: string, kind: ShareKind = 'session'): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.warn('RESEND_API_KEY is not set; share invitation not emailed');
    return false;
  }
  try {
    const res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.SHARE_EMAIL_FROM || DEFAULT_FROM,
        to: [to],
        reply_to: sharerEmail,
        ...shareEmail(sharerEmail, link, kind),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error('Share invitation email refused:', res.status, (await res.text()).slice(0, 300));
    return res.ok;
  } catch (err) {
    console.error('Share invitation email failed:', err);
    return false;
  }
}
