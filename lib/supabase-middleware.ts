// Middleware helper for auth (supports both Supabase and local auth)
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from '@/types/database';
import { safeRedirect } from '@/lib/safe-redirect';
import { CONFIRM_PATH } from '@/lib/auth/email-links';

// Check if we're in local auth mode
function isLocalAuthMode(): boolean {
  return process.env.AUTH_MODE === 'local';
}

// Local auth session check
async function updateSessionLocal(request: NextRequest) {
  const supabaseResponse = NextResponse.next({
    request,
  });

  // Check for local session cookie
  const sessionCookie = request.cookies.get('squiggly_session');
  let isAuthenticated = false;

  if (sessionCookie) {
    try {
      const sessionData = JSON.parse(sessionCookie.value);
      // Check if session is not expired
      if (sessionData.expires && new Date(sessionData.expires) > new Date()) {
        isAuthenticated = true;
      }
    } catch {
      // Invalid session cookie
      isAuthenticated = false;
    }
  }

  // Protect authenticated routes
  const isAuthRoute =
    request.nextUrl.pathname.startsWith('/dashboard') ||
    request.nextUrl.pathname.startsWith('/projects') ||
    request.nextUrl.pathname.startsWith('/analyses');

  if (isAuthRoute && !isAuthenticated) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('redirect', request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  // If the page itself says the session is expired (?expired=1), clear the cookie
  // This breaks the redirect loop: middleware thinks cookie is valid → dashboard → getCurrentUser fails → redirect /login?expired=1
  if (request.nextUrl.pathname === '/login' && request.nextUrl.searchParams.get('expired') === '1') {
    const response = NextResponse.redirect(new URL('/login', request.url));
    response.cookies.delete('squiggly_session');
    return response;
  }

  // Redirect authenticated users away from login/signup
  if (
    (request.nextUrl.pathname === '/login' ||
      request.nextUrl.pathname === '/signup') &&
    isAuthenticated
  ) {
    // Honor the login return path (e.g. back to the OAuth consent page)
    const target = new URL(
      safeRedirect(request.nextUrl.searchParams.get('redirect')),
      request.url
    );
    return NextResponse.redirect(target);
  }

  return supabaseResponse;
}

// Supabase auth session check (original implementation)
async function updateSessionSupabase(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Refresh session if needed
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Protect authenticated routes
  const isAuthRoute =
    request.nextUrl.pathname.startsWith('/dashboard') ||
    request.nextUrl.pathname.startsWith('/projects') ||
    request.nextUrl.pathname.startsWith('/analyses');

  if (isAuthRoute && !user) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('redirect', request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  // Redirect authenticated users away from login/signup
  if (
    (request.nextUrl.pathname === '/login' ||
      request.nextUrl.pathname === '/signup') &&
    user
  ) {
    // Honor the login return path (e.g. back to the OAuth consent page)
    const target = new URL(
      safeRedirect(request.nextUrl.searchParams.get('redirect')),
      request.url
    );
    return NextResponse.redirect(target);
  }

  return supabaseResponse;
}

export async function updateSession(request: NextRequest) {
  // An emailed link whose return address was not on Supabase's allow-list is built on the site
  // root instead: pass it on to the page that handles it.
  if (request.nextUrl.pathname === '/' && request.nextUrl.searchParams.has('token_hash')) {
    const url = request.nextUrl.clone();
    url.pathname = CONFIRM_PATH;
    return NextResponse.redirect(url);
  }
  if (isLocalAuthMode()) {
    return updateSessionLocal(request);
  }
  return updateSessionSupabase(request);
}
