# Change: Sign up and sign in with an email address and password

## Why
The hosted app only accepts Google sign-in. People without a Google account, or who may not use
one for work, cannot get in.

## What Changes
- The login page keeps "Sign in with Google" and adds an email and password form below it.
- A new `/signup` page creates an account from an email address and a password (at least 8
  characters, entered twice). The address must be confirmed from an emailed link before the
  account can sign in.
- A new `/forgot-password` page emails a single-use link. The link opens a form for the new
  password; submitting it changes the password and returns to the login page.
- Emailed links open a new `/auth/confirm` page that redeems nothing until it is submitted, so a
  link opened by a mail scanner, or sent by someone else, has no effect on arrival. The links are
  valid for Supabase's email-link lifetime and work in any browser. Because a link is not tied to
  a browser, neither confirming an address nor resetting a password leaves the browser signed in.
- `/auth/callback` stays the Google return only, and sends a failed sign-in back to the login page
  with a notice instead of on to the app.
- Messages never say whether an address has an account: a wrong email and a wrong password read
  the same, and sign-up and reset requests show the same confirmation either way.
- The Docker local mode keeps its own login; the new pages redirect to it there.

## Impact
- Affected specs: `email-password-auth` (new).
- Affected code: `app/login/page.tsx`, `app/signup/`, `app/forgot-password/`,
  `app/auth/confirm/`, `app/auth/callback/route.ts`, `components/auth/`,
  `lib/auth/password-policy.ts`, `lib/auth/auth-messages.ts`, `lib/auth/email-links.ts`,
  `lib/supabase-middleware.ts`, `next.config.js` (no framing of the link page).
- No schema change. Accounts, password hashing, confirmation and reset tokens are Supabase Auth's.
- Supabase project settings this depends on: the Email provider on with "Confirm email" required
  (both already so); every deployed origin in the redirect allow-list as `https://<origin>/**`;
  the Confirm signup and Reset password email templates linking to
  `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email` and `...&type=recovery`; and a custom
  SMTP sender before real use (the built-in sender is limited to a few emails an hour).
