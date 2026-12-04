// Links in the emails Supabase sends for sign-up confirmation and password reset.
//
// The email templates in the Supabase project must build the link as
//   {{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email      (Confirm signup)
//   {{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery   (Reset password)
// so it opens CONFIRM_PATH on the origin that asked for the email. That page does nothing until
// the user submits it: a link opened by a mail scanner, or sent by someone else, is not redeemed
// on arrival. The link is not tied to a browser, so the page never leaves a session behind. The default template's PKCE link is not used because its sign-in step
// expires a few minutes after the email is requested.

export const CONFIRM_PATH = '/auth/confirm';

export type EmailLinkType = 'email' | 'recovery';

export function emailLinkType(value: string | null | undefined): EmailLinkType | null {
  return value === 'email' || value === 'recovery' ? value : null;
}

/** A token hash as Supabase issues it: hex, with a `pkce_` prefix when the request used PKCE. */
export function isTokenHash(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^(pkce_)?[0-9a-f]{32,128}$/i.test(value);
}

/** The address to put in `emailRedirectTo` / `redirectTo`. It carries no query string. */
export function confirmUrl(origin: string): string {
  return `${origin}${CONFIRM_PATH}`;
}
