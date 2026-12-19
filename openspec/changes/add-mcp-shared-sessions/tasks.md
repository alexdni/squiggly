## 1. Implementation
- [x] 1.1 Token verification carries the account's address and whether Auth has confirmed it; `getMcpUser` returns shared access only for a confirmed address
- [x] 1.2 Data loaders resolve a project or recording to the caller's own access, else to a share, and read shared rows with the service role inside that scope
- [x] 1.3 `list_projects` lists shared projects and returns `shared_sessions`; tool descriptions updated
- [x] 1.4 Unit tests: a recording share, two recordings of one visit, a project share, another address, an unconfirmed address, no service role, and no names in the output
- [ ] 1.5 Checked from a live AI client on the dev preview with a session and a project shared to a second account
