# Auth email templates

Paste these into Supabase → Authentication → Emails → Templates. Supabase does not read them from the repo.

| File | Template | Suggested subject |
|---|---|---|
| `confirm-signup.html` | Confirm signup | Confirm your Squiggly email address |
| `reset-password.html` | Reset password | Reset your Squiggly password |

The link must keep the form `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=…`; see `lib/auth/email-links.ts`.
The logo is loaded from the production site (`/squiggly-logo.png`).

`{{ .RedirectTo }}` is used so the dev preview can be tested; it sends the token to whichever allow-listed origin the request named. After `/auth/confirm` ships to production, switch both links to `{{ .SiteURL }}/auth/confirm?...` and keep the Supabase redirect allow-list tight.
