## Why
A session or project shared with someone by email opens for them in the app, but their AI assistant connected over MCP could not see it: the connector read only the projects the account owns or belongs to, and `add-session-sharing` left the connector out.

## What Changes
- The MCP tools read what was shared with the connected account, view only, under the same rule as the app: the share's address must equal the account's confirmed email address.
- `list_projects` lists a project shared with the account with the role `shared`, and gains `shared_sessions`: the sessions shared one at a time, with the ids the other tools take.
- `get_session_summary`, `get_analysis_detail` and `compare_sessions` accept a shared session by id or pasted link. `list_sessions` and `get_metric_trend` work on a shared project.
- A session shared on its own gives no access to the rest of its project. When the EO and EC recordings of one visit were each shared, they pair into one session.
- Who shared something, and the address it was shared with, are not returned. Names, file names and client details stay out as before.
- Shared rows are read with the service role, after the share has been found. The account's own data is still read with its OAuth token under row-level security.

## Impact
- Affected specs: mcp-analysis-access
- Affected code: `lib/server/mcp/data.ts`, `lib/server/mcp/auth.ts`, `lib/server/mcp/server.ts`, `lib/server/shares.ts` (`isSharedWith`, `sharedTargetIds`)
- No schema change. The connector now needs `SUPABASE_SERVICE_ROLE_KEY` to read shares; without it, it serves the account's own projects only.
