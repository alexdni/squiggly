## ADDED Requirements
### Requirement: Email and Password Accounts
The hosted app SHALL let a person create an account with an email address and a password and sign in with them, alongside Google sign-in. An account SHALL NOT be usable until its email address has been confirmed from an emailed link.

#### Scenario: Sign up
- **GIVEN** a visitor on the sign-up page
- **WHEN** they submit an email address and a password of at least 8 characters, entered twice
- **THEN** a confirmation link is emailed and the page tells them to check their inbox

#### Scenario: Password too short or mistyped
- **WHEN** the password is under 8 characters or the two entries differ
- **THEN** the form says so and no account is requested

#### Scenario: Confirm the address
- **GIVEN** a confirmation email
- **WHEN** its link is opened and the button on the page is pressed
- **THEN** the address is confirmed and the user is sent to the login page, not signed in

#### Scenario: Link opened without pressing the button
- **WHEN** a confirmation or reset link is only opened, for example by a mail scanner
- **THEN** the link is not used up, nothing is confirmed and nobody is signed in

#### Scenario: Sign in
- **GIVEN** a confirmed account
- **WHEN** the correct email address and password are submitted on the login page
- **THEN** the user is signed in and taken to the page they were heading for, the dashboard by default

#### Scenario: Wrong credentials
- **WHEN** the email address is unknown or the password is wrong
- **THEN** the same "Incorrect email or password." message is shown in both cases

#### Scenario: Unconfirmed account
- **WHEN** an account that has not confirmed its address tries to sign in
- **THEN** sign-in is refused and the user can ask for the confirmation email again

#### Scenario: Address already registered
- **WHEN** a sign-up is submitted for an address that already has an account
- **THEN** the page shows the same "check your inbox" confirmation and does not reveal that the account exists

### Requirement: Password Reset
The hosted app SHALL let a user who has forgotten their password set a new one through a single-use link sent to their email address.

#### Scenario: Request a reset
- **WHEN** an email address is submitted on the forgot-password page
- **THEN** the page confirms a link was sent if the address has an account, whether or not it does

#### Scenario: Set a new password
- **GIVEN** a user who opened a valid reset link and pressed its button
- **WHEN** they enter a new password of at least 8 characters twice on a page that names the account
- **THEN** the password is changed and they are returned to the login page to sign in with it

#### Scenario: Expired or used link
- **WHEN** a reset or confirmation link that is expired, already used or malformed is opened
- **THEN** the page says the link is no longer valid and nobody is signed in

#### Scenario: Link opened later or on another device
- **WHEN** a link is opened in a different browser from the one that asked for it, within the link's lifetime
- **THEN** it works the same

#### Scenario: Reset page without a link
- **WHEN** the reset page is opened by someone who is not signed in
- **THEN** it offers to send a new link and shows no password form
