# Change: Share a session with someone by email

## Why
A recording and its analysis can only be seen by the project's owner and members, and there is no
working way to add a member. People want to show one session to a colleague without handing over
the whole project.

## What Changes
- Each session (recording) in a project's list, and its analysis page, gets a **Share** action for
  the project's owner and collaborators. It opens a dialog with an email field and the list of
  people the session is already shared with, each removable.
- Sharing sends the recipient an email (through the same Resend sender as the auth emails) that
  names who shared and links to the session. The email carries no file name and no free text.
- The link opens the session for a signed-in recipient. A signed-out recipient is sent to sign-in,
  or to sign-up when the invited address has no account yet, and returns to the session afterwards.
- The dashboard gains a **Shared with me** section listing the sessions shared with the account.
- A shared session is view only: the recipient sees the analysis page, raw EEG viewer and
  annotations of that one recording, and cannot re-run, relabel, annotate, delete or re-share it,
  nor see anything else in the project.
- Access follows the account's confirmed email address, so a share made before the recipient signs
  up takes effect once they have an account with that address. Holding the link grants nothing.
- A project's page also gets **Share project**, which shares every session in the project at
  once, including sessions added later. The recipient sees the project under "Shared with me" and
  opens a view-only list of its sessions; they do not see members, client details, comparisons or
  reports.
- Limits: 25 recipients per session or project, 30 new shares per account per day.
- Not included: sharing through the MCP connector (shared sessions do not appear there), and the
  Docker local mode, which has no confirmed addresses.

## Impact
- Affected specs: `session-sharing` (new).
- Schema: new tables `recording_shares` and `project_shares` and function `email_has_account`
  (`supabase/migrations/add_recording_shares.sql`, `add_project_shares.sql`), reachable only with
  the service role. No
  existing table or policy changes.
- Affected code: `lib/server/shares.ts`, `lib/server/shareEmail.ts`,
  `lib/server/shareRoutes.ts`, `app/api/recordings/[id]/shares/`, `app/api/projects/[id]/shares/`,
  `app/api/shared-with-me/`, `app/shared/[id]/`, `app/shared/projects/[id]/`,
  `components/ShareSessionModal.tsx`, `components/DashboardClient.tsx`,
  `components/ProjectDetailsClient.tsx`, `components/AnalysisDetailsClient.tsx`, the read routes
  for an analysis and its recording (`app/analyses/[id]/page.tsx`, `app/api/analyses/[id]/` GET,
  `sloreta`, `sloreta/frames`, `spectrograms`, `app/api/recordings/[id]/download` and
  `annotations` GET), `lib/rbac.ts` (`recording:share`), `lib/auth/index.ts` (confirmed-email flag).
- Depends on `RESEND_API_KEY` in the deployment's environment; without it a share is still created
  and the dialog says the email was not sent.
