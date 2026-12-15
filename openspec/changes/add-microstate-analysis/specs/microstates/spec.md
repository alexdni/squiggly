## ADDED Requirements
### Requirement: Microstate Templates
The system SHALL hold one fixed set of four microstate template maps (A, B, C, D) over the 19 channels of the 10-20 system, derived from the healthy reference cohort after it was cleaned by the application's own pipeline. Every recording SHALL be fitted with this same set; the system SHALL NOT derive maps from the recording being analysed. The set SHALL carry an identifier that is stored with each result.

#### Scenario: Two recordings
- **GIVEN** two recordings analysed with the same template set
- **WHEN** their microstate numbers are read
- **THEN** class A refers to the same scalp map in both

### Requirement: Microstate Fit
For each condition of an analysis the system SHALL band-pass the cleaned, average-referenced signal at 2-20 Hz, find the peaks of global field power inside the stretches the cleaning kept and the analyst did not mark as artifact, label each peak with the template it correlates with most strongly regardless of polarity, and give every other sample the label of its nearest peak. It SHALL report, per class, the mean duration in milliseconds, the occurrences per second, the share of analysed time and the share of variance explained, together with the seconds analysed and the variance explained by all classes. It SHALL NOT report transition probabilities. The fit SHALL use the average reference whatever reference the other metrics are on, and SHALL not change any other metric.

#### Scenario: Rejected data is not used
- **GIVEN** a recording in which ten seconds were rejected as artifact
- **WHEN** microstates are fitted
- **THEN** no sample of those ten seconds, nor of the half second either side of them, is labelled or counted

#### Scenario: Polarity
- **GIVEN** a scalp map and the same map with every sign flipped
- **WHEN** each is labelled
- **THEN** both get the same class

### Requirement: Microstate Availability
The system SHALL compute microstates only for a condition that has all 19 channels of the 10-20 system (interpolated channels count) and at least 60 seconds of usable data, and SHALL otherwise store the reason in place of the numbers. An analysis run before microstates existed SHALL be shown without a microstate section.

#### Scenario: Headband recording
- **GIVEN** a four-channel recording
- **WHEN** it is analysed
- **THEN** the microstate result for each condition says the full 10-20 montage is needed, and the rest of the analysis is unaffected

#### Scenario: Short condition
- **GIVEN** a condition with 40 seconds of clean data
- **WHEN** it is analysed
- **THEN** the microstate result says at least 60 seconds are needed

### Requirement: Microstate Section
The analysis page SHALL show a Microstates section with the four template maps and, for each condition, a table of duration, occurrence and coverage per class with the seconds analysed and the variance explained. When the reference-cohort comparison has scores for the recording, each value SHALL carry its z-score, with the cohort's median and 5th-95th percentile range available on the value. The maps SHALL be drawn as the band power maps are (the same cards, colours and legend). The section SHALL explain what microstates and the three numbers are, and how to use them: z-scores first, eyes closed over eyes open, patterns over single values, like-for-like sessions. The section SHALL warn when fewer than 120 seconds were analysed, and SHALL state that the numbers vary with alertness and do not identify a condition in one person.

#### Scenario: Age known
- **GIVEN** a 19-channel analysis on the average reference whose recording has an age inside the cohort's range
- **WHEN** the analysis page is opened
- **THEN** each duration, occurrence and coverage is followed by its z-score

#### Scenario: Age unknown
- **GIVEN** the same analysis with no age stored
- **WHEN** the page is opened
- **THEN** the table shows the values without z-scores and points to the age field of the comparison section
