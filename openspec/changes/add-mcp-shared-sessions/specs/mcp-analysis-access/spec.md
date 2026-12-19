## ADDED Requirements
### Requirement: Shared Sessions And Projects Over MCP
The MCP tools SHALL give the connected account view-only access to the sessions and projects shared with it, when the address a share was made to equals the account's confirmed email address as the authorization server reports it. `list_projects` SHALL list a shared project with the role `shared`, and SHALL return under `shared_sessions` the sessions shared one at a time (newest first, at most 100) with ids that `get_session_summary`, `get_analysis_detail` and `compare_sessions` accept. `list_sessions` and `get_metric_trend` SHALL work on a shared project. A session shared on its own SHALL NOT give access to any other recording, analysis or listing of its project. Recordings of one project that were each shared SHALL pair into sessions by the same rule as for the project's owner. Access SHALL end when the share is removed. A request for something that is neither the account's own nor shared with it SHALL be answered `Not found`, the same as for an id that does not exist.

#### Scenario: A shared session is listed and read
- **GIVEN** a session shared with the connected account's confirmed address
- **WHEN** `list_projects` is called, then `get_session_summary` with the id it returned
- **THEN** the session is under `shared_sessions` and its summary is returned

#### Scenario: A pasted link to a shared analysis
- **GIVEN** a session shared with the connected account
- **WHEN** `get_analysis_detail` is called with the pasted link of its analysis page
- **THEN** the requested section is returned

#### Scenario: The rest of the project stays closed
- **GIVEN** only the eyes-open recording of a visit is shared with the account
- **WHEN** it requests the eyes-closed recording's analysis, or `list_sessions` or `get_metric_trend` for the project
- **THEN** each answer is `Not found`

#### Scenario: A shared project
- **GIVEN** a project shared with the connected account
- **WHEN** `list_projects`, `list_sessions` and `get_metric_trend` are called
- **THEN** the project is listed with the role `shared`, its sessions are listed and the trend is returned

#### Scenario: Another or unconfirmed address
- **WHEN** the share was made to a different address, or the account's address is not confirmed
- **THEN** nothing shared is listed and a request for it is answered `Not found`

#### Scenario: Share removed
- **GIVEN** a session that was shared with the account
- **WHEN** the share is removed and the session is requested again
- **THEN** the answer is `Not found`

### Requirement: Shared Data Disclosure
Output for a shared session or project SHALL be limited to what the tools return for the account's own data. It SHALL NOT contain who shared it, the address it was shared with, a project name, a file name or client details. The age stored for a shared recording MAY be used for the z-score comparison and SHALL NOT be returned.

#### Scenario: No sharer in the output
- **GIVEN** a session shared with the connected account
- **WHEN** it is listed, summarized, detailed and compared
- **THEN** no output contains the sharer's address, a file name or the project's name

## MODIFIED Requirements
### Requirement: Access limited to the user's projects
Every MCP tool SHALL read the authenticated user's own projects with the user's identity under RLS and the existing project permission checks, without the service-role key. The service-role key SHALL be used only to look up the shares addressed to the user's confirmed email address and to read the recordings and analyses those shares cover, and only after the share has been found.

#### Scenario: Analysis in another user's project
- **WHEN** a tool is called with an analysis id from a project the user is not a member of and that was not shared with them
- **THEN** the tool returns a not-found result indistinguishable from a nonexistent id

#### Scenario: Viewer role
- **WHEN** a project viewer calls `get_session_summary`
- **THEN** the summary is returned, because viewers hold `analysis:read`

#### Scenario: Own data never read with the service role
- **GIVEN** a user who is a member of a project that was also shared with their address
- **WHEN** they call a tool on that project
- **THEN** its recordings and analyses are read with the user's own token
