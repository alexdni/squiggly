## 1. Implementation
- [x] 1.1 `recording_shares` table and `email_has_account` function, service role only
- [x] 1.2 Share logic: read access through a project or a share, create, list, remove, limits
- [x] 1.3 Invitation email through Resend
- [x] 1.4 API: list, add and remove shares for a recording; list sessions shared with me
- [x] 1.5 Read routes of an analysis and its recording accept a share
- [x] 1.6 Share dialog on the session list and the analysis page
- [x] 1.7 "Shared with me" on the dashboard; view-only analysis page for recipients
- [x] 1.8 Share link page: signed-in recipient to the session, others to sign-in or sign-up
- [x] 1.9 Unit tests for access, limits and the email
- [x] 1.10 Share a whole project: `project_shares`, API, dialog, recipient's project page

## 2. Rollout
- [x] 2.1 Apply `supabase/migrations/add_recording_shares.sql` to the Supabase project (applied 2026-12-04)
- [x] 2.2 Confirm `RESEND_API_KEY` is available to the deployment (Preview and Production)
- [x] 2.3 End-to-end check on the dev preview: share, email, open as an existing user, open as a new user, remove (2026-12-04, temporary accounts)
- [x] 2.4 Apply `supabase/migrations/add_project_shares.sql` (applied 2026-12-04)
- [x] 2.5 End-to-end check of a project share on the dev preview (2026-12-04, temporary accounts)
