## ADDED Requirements
### Requirement: Share a Session by Email
The hosted app SHALL let an owner or collaborator of a project share a single session (a recording and its analysis) with a person identified by email address, and SHALL email that person a link to it.

#### Scenario: Share with an address
- **GIVEN** an owner or collaborator viewing a project's sessions
- **WHEN** they choose Share on a session and submit an email address
- **THEN** the session is shared with that address, an email naming the sharer and linking to the session is sent, and the address appears in the dialog's list

#### Scenario: Invalid address
- **WHEN** the submitted text is not a single valid email address
- **THEN** nothing is shared and the dialog says the address is not valid

#### Scenario: Already shared
- **WHEN** a session is shared again with an address it is already shared with
- **THEN** no second share is created and no second email is sent

#### Scenario: Own address
- **WHEN** a person submits their own address
- **THEN** nothing is shared and the dialog says they already have the session

#### Scenario: Limits
- **WHEN** a session already has 25 recipients, or the account has created 30 shares in the last 24 hours
- **THEN** the share is refused with a message stating the limit

#### Scenario: Email cannot be sent
- **WHEN** the share is created but the email provider is unavailable or not configured
- **THEN** the share stands and the dialog says the email was not sent

#### Scenario: Not allowed to share
- **WHEN** a project viewer, a recipient of a share, or anyone outside the project requests a session's shares or tries to add one
- **THEN** the request is answered as if the recording did not exist

### Requirement: Shared With Me
The dashboard SHALL list the sessions shared with the signed-in account under "Shared with me", and a recipient SHALL be able to view a shared session but not change it.

#### Scenario: Existing user opens the link
- **GIVEN** a signed-in user whose confirmed email address is the one the session was shared with
- **WHEN** they open the link from the email
- **THEN** they see the session's analysis page, marked as shared by the sharer and view only

#### Scenario: Signed-out recipient with an account
- **WHEN** the link is opened signed out and the invited address has an account
- **THEN** they are sent to sign-in and, once signed in, on to the session

#### Scenario: Recipient without an account
- **WHEN** the link is opened signed out and the invited address has no account
- **THEN** they are sent to sign-up with a note to use the invited address, and after creating and confirming the account the session is listed under "Shared with me"

#### Scenario: Listed on the dashboard
- **GIVEN** sessions shared with the account
- **WHEN** the user opens the dashboard
- **THEN** each is listed with its file name, who shared it and when, and opens its analysis

#### Scenario: View only
- **WHEN** a recipient views a shared session
- **THEN** they can see the analysis, the raw EEG and its annotations, and cannot re-run, relabel, annotate, delete or share it, nor open the project or its other sessions

### Requirement: Share a Whole Project
The hosted app SHALL let an owner or collaborator share an entire project with a person by email address, giving that person view-only access to every session in the project, including sessions added after it was shared.

#### Scenario: Share the project
- **GIVEN** an owner or collaborator on a project's page
- **WHEN** they choose Share project and submit an email address
- **THEN** the project is shared with that address and an email naming the sharer and linking to the project is sent

#### Scenario: Recipient opens the project
- **GIVEN** a signed-in user whose confirmed email address is the one the project was shared with
- **WHEN** they open the emailed link, or the project under "Shared with me"
- **THEN** they see the project's name and a list of its sessions, and can open each session's analysis view only

#### Scenario: Session added later
- **WHEN** a recording is uploaded to a project after it was shared
- **THEN** the recipient sees it in the project's list without a new share

#### Scenario: Only sessions are shared
- **WHEN** a recipient views a shared project
- **THEN** they do not see its members, client details, comparisons or reports, and cannot upload, change or delete anything

#### Scenario: Project share removed
- **WHEN** an owner or collaborator removes the address from the project's dialog
- **THEN** the recipient loses the project and its sessions, except any session shared with them individually

### Requirement: Share Access Control
Access through a share SHALL be granted only to an account whose confirmed email address equals the address the session was shared with, and SHALL end when the share is removed.

#### Scenario: Link used by someone else
- **WHEN** the link is opened by a signed-in account with a different email address
- **THEN** the session is not shown and the dashboard says it is not available to this account

#### Scenario: Share removed
- **GIVEN** a session shared with an address
- **WHEN** an owner or collaborator removes that address in the dialog
- **THEN** the recipient can no longer open the session and it leaves their "Shared with me" list

#### Scenario: Recording deleted
- **WHEN** a shared recording is deleted
- **THEN** its shares are deleted with it

#### Scenario: Direct database access
- **WHEN** a browser session or an OAuth client token queries the shares table directly
- **THEN** no rows are returned and none can be written
