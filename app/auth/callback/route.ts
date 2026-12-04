import { createClient } from '@/lib/supabase-server';
import { NextResponse } from 'next/server';
import { safeRedirect } from '@/lib/safe-redirect';

/**
 * Where Google sign-in and emailed links (confirm address, reset password) land, each carrying a
 * PKCE `code`. The code only exchanges in the browser that started the flow, which holds the
 * verifier cookie, so a link made by someone else cannot sign this browser into their account.
 * Do not add a `token_hash` branch here: it has no such binding. Only a successful exchange
 * continues to the return path; anything else goes back to the login page with a notice.
 */
export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const origin = requestUrl.origin;
  const code = requestUrl.searchParams.get('code');
  const redirectTo = safeRedirect(requestUrl.searchParams.get('redirect'));

  let signedIn = false;
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    signedIn = !error;
  }

  if (!signedIn) {
    return NextResponse.redirect(`${origin}/login?notice=link-failed`);
  }
  return NextResponse.redirect(`${origin}${redirectTo}`);
}
