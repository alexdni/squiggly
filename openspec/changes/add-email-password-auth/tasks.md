## 1. Implementation
- [x] 1.1 Password rules and auth error messages, with tests
- [x] 1.2 Email and password form on the login page, beside Google sign-in
- [x] 1.3 Sign-up page with email confirmation and a resend link for unconfirmed accounts
- [x] 1.4 Forgot-password page; new password set on the link page
- [x] 1.5 Callback route: a failed Google sign-in goes back to the login page
- [x] 1.6 Confirm page for emailed links, redeemed only on submit, leaving no session
- [x] 1.7 Browser check: confirm, sign in, reset, used and made-up links (temporary account)

## 2. Before production
- [ ] 2.1 Add each deployed origin to the Supabase redirect allow-list as `https://<origin>/**`
- [ ] 2.1a Point the Confirm signup and Reset password email templates at `/auth/confirm`
- [ ] 2.2 Configure a custom SMTP sender in Supabase
- [ ] 2.3 End-to-end check with a real inbox: sign up, confirm, sign in, reset
