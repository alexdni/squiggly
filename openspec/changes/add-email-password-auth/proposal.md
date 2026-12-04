# Change: Sign up and sign in with an email address and password

## Why
The hosted app only accepts Google sign-in. People without a Google account, or who may not use
one for work, cannot get in.

## What Changes
- The login page keeps "Sign in with Google" and adds an email and password form below it.
- A new `/signup` page creates an account from an email address and a password (at least 8
  characters, entered twice). The address must be confirmed from an emailed link before the
  account can sign in.
- A new `/forgot-password` page emails a single-use link; the link opens `/reset-password`, where
  a new password is set and the user continues signed in.
- `/auth/callback` accepts the emailed links as well as the Google return, and sends a failed or
  expired link back to the login page with a notice instead of on to the app.
- Messages never say whether an address has an account: a wrong email and a wrong password read
  the same, and sign-up and reset requests show the same confirmation either way.
- The Docker local mode keeps its own login; the new pages redirect to it there.

## Impact
- Affected specs: `email-password-auth` (new).
- Affected code: `app/login/page.tsx`, `app/signup/`, `app/forgot-password/`,
  `app/reset-password/`, `app/auth/callback/route.ts`, `components/auth/`,
  `lib/auth/password-policy.ts`, `lib/auth/auth-messages.ts`.
- No schema change. Accounts, password hashing, confirmation and reset tokens are Supabase Auth's.
- Supabase project settings this depends on: the Email provider on with "Confirm email" required
  (both already so), every deployed origin's `/auth/callback` in the redirect allow-list, and a
  custom SMTP sender before real use (the built-in sender is limited to a few emails an hour).
