## 1. Implementation
- [x] 1.1 Password rules and auth error messages, with tests
- [x] 1.2 Email and password form on the login page, beside Google sign-in
- [x] 1.3 Sign-up page with email confirmation and a resend link for unconfirmed accounts
- [x] 1.4 Forgot-password and reset-password pages
- [x] 1.5 Callback route: emailed links, and failed links back to the login page
- [x] 1.6 Browser check of validation, wrong credentials, expired links and callback failures

## 2. Before production
- [ ] 2.1 Add each deployed origin's `/auth/callback` to the Supabase redirect allow-list
- [ ] 2.2 Configure a custom SMTP sender in Supabase
- [ ] 2.3 End-to-end check with a real inbox: sign up, confirm, sign in, reset
