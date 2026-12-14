## ADDED Requirements
### Requirement: Microstates Detail Section
`get_analysis_detail` SHALL accept the section `microstates` and return, per condition, the seconds analysed, the variance explained and each class's duration, occurrence, coverage and variance explained, or the reason a condition has none. The optional `condition` filter SHALL limit the answer to one condition. For an analysis without microstates it SHALL say that re-analyzing computes them.

#### Scenario: Both conditions
- **GIVEN** an analysis with microstates for eyes open and eyes closed
- **WHEN** `get_analysis_detail` is called with section `microstates` and no condition
- **THEN** both conditions are returned, each with classes A to D
