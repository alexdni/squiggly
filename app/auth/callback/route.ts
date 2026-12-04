import { createClient } from '@/lib/supabase-server';
import { NextResponse } from 'next/server';
import { safeRedirect } from '@/lib/safe-redirect';

/**
 * Where Google sign-in returns, carrying a PKCE `code` that only exchanges in the browser that
 * started the sign-in. Emailed links do not come here: they open /auth/confirm (see
 * lib/auth/email-links.ts). Do not redeem a `token_hash` in this GET handler; it would sign in
 * whoever opens the link. Only a successful exchange continues to the return path.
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
