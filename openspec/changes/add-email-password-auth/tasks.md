## 1. Implementation
- [x] 1.1 Password rules and auth error messages, with tests
- [x] 1.2 Email and password form on the login page, beside Google sign-in
- [x] 1.3 Sign-up page with email confirmation and a resend link for unconfirmed accounts
- [x] 1.4 Forgot-password page; new password set on the link page
- [x] 1.5 Callback route: a failed Google sign-in goes back to the login page
- [x] 1.6 Confirm page for emailed links, redeemed only on submit, leaving no session
- [x] 1.7 Browser check: confirm, sign in, reset, used and made-up links (temporary account)

## 2. Before production
- [ ] 2.1 Add each deployed origin to the Supabase redirect allow-list as `https://<origin>/**` (dev preview done; production origin still to add)
- [x] 2.1a Point the Confirm signup and Reset password email templates at `/auth/confirm`
- [x] 2.2 Configure a custom SMTP sender in Supabase
- [x] 2.3 End-to-end check with a real inbox: sign up, confirm, sign in, reset (done on the dev preview, 2026-12-04)
- [ ] 2.4 Once `/auth/confirm` is on production, change the email links from `{{ .RedirectTo }}` to `{{ .SiteURL }}/auth/confirm` and trim the redirect allow-list to the origins in use (no broad wildcards, no localhost)
