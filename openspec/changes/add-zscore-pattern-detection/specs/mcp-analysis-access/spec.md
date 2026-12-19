## ADDED Requirements
### Requirement: Patterns In The Session Summary
`get_session_summary` SHALL return the session's `patterns` block, reading eyes-open and eyes-closed recordings of one session together, at the age stored for the recording or the `age` the caller passes. The stored age SHALL NOT be returned. References SHALL be given as citation and finding, without links. `risk_patterns` SHALL be marked deprecated and SHALL NOT contain `depression_like` or `anxiety_like`.

#### Scenario: Stored age
- **GIVEN** a session whose recording has a stored age
- **WHEN** `get_session_summary` is called
- **THEN** `patterns` holds the findings, screens and clusters with their citations, and no output contains the age or a link

#### Scenario: No age
- **WHEN** the recording has no stored age and none is passed
- **THEN** `patterns.not_assessed` says an age is needed, and the patterns that need no cohort are still evaluated
