import { createClient } from '@/lib/supabase-server';
import { NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { safeRedirect } from '@/lib/safe-redirect';

const EMAIL_LINK_TYPES: readonly string[] = ['signup', 'recovery', 'email', 'invite', 'magiclink', 'email_change'];
const RESET_PATH = '/reset-password';

/**
 * Where Google sign-in and emailed links (confirm address, reset password) land. A link carries
 * either a PKCE `code` or, when the email template is written that way, a `token_hash` and `type`.
 * Only a successful exchange continues to the return path; anything else goes back to the login
 * page with a notice.
 */
export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const origin = requestUrl.origin;
  const code = requestUrl.searchParams.get('code');
  const tokenHash = requestUrl.searchParams.get('token_hash');
  const type = requestUrl.searchParams.get('type');
  let redirectTo = safeRedirect(requestUrl.searchParams.get('redirect'));

  let signedIn = false;
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    signedIn = !error;
  } else if (tokenHash && type && EMAIL_LINK_TYPES.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type: type as EmailOtpType, token_hash: tokenHash });
    signedIn = !error;
    // A recovery link exists to set a new password, whatever return path it carries.
    if (type === 'recovery') redirectTo = RESET_PATH;
  }

  if (!signedIn) {
    return NextResponse.redirect(`${origin}/login?notice=link-failed`);
  }
  return NextResponse.redirect(`${origin}${redirectTo}`);
}
