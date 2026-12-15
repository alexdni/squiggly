## ADDED Requirements
### Requirement: Reference Z-Scores Detail Section
`get_analysis_detail` SHALL accept the section `zscores` and return the analysis compared with the active reference cohort at one age. Without `measure` it SHALL return, per condition, a count of features, the number beyond 2 standard deviations, the mean z and the largest deviations for each measure, and the largest deviations overall. With `measure` (band power absolute or relative, 1 Hz spectra absolute or relative, coherence on the average or Laplacian reference, alpha peak, complexity, asymmetry, ratios, network, microstates) it SHALL return every feature of that measure for one condition with its value, z-score and the cohort's 5th, 50th and 95th percentiles, largest absolute z first, at most 200 per page, optionally narrowed by `band` and `channel`. The response SHALL name the cohort's sources by citation and state that the comparison depends on the amplifier and is provided as is.

#### Scenario: Overview
- **GIVEN** an analysis whose recording has a stored age inside the cohort's range
- **WHEN** `get_analysis_detail` is called with section `zscores` and no measure
- **THEN** each condition lists its measures with counts and the largest deviations

#### Scenario: One measure
- **WHEN** `get_analysis_detail` is called with section `zscores` and measure `microstates`
- **THEN** the duration, occurrence and coverage z-scores of each map are returned for one condition

#### Scenario: No reference model
- **GIVEN** a server without a reference cohort installed
- **WHEN** the `zscores` section is requested
- **THEN** the response says the comparison is not available and gives the reason

### Requirement: Age For The Z-Score Comparison
The `zscores` section SHALL compare at the `age` the caller passes, or else at the age stored on the recording. The stored age SHALL NOT appear in any MCP output. When neither age is available, or the age is outside the cohort's range, the response SHALL say so and give the range.

#### Scenario: Stored age is used but not disclosed
- **GIVEN** a recording with a stored age
- **WHEN** the `zscores` section is requested without `age`
- **THEN** z-scores are returned and the response does not contain the stored age

#### Scenario: No age known
- **GIVEN** a recording without a stored age
- **WHEN** the `zscores` section is requested without `age`
- **THEN** the response asks for an age and gives the cohort's age range
