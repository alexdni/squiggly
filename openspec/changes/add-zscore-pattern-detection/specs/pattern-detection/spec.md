## ADDED Requirements
### Requirement: Patterns Block
The analysis SHALL report what a recording shows against the reference cohort as a `patterns` block holding the patterns that fired, the patterns assessed, the patterns that could not be assessed with the reason, rules held back by a gate, deviation clusters, notices and the vigilance state. Each fired pattern SHALL carry its tier, sites, bands, conditions, the features and z-scores it rests on, the gates it passed, the share of the healthy reference cohort it fires in, and its references. The block SHALL NOT state that a pattern was "not detected", and SHALL NOT name a pattern as a condition or a diagnosis.

#### Scenario: A recording inside the cohort range
- **WHEN** no rule holds for a recording
- **THEN** `fired` is empty, `assessed` lists every pattern evaluated, and nothing is reported as absent

#### Scenario: No age
- **WHEN** the recording has no age and none is given
- **THEN** the patterns that need no cohort (vigilance, alpha reactivity, slowing bursts on one side) are evaluated, and every other pattern is listed as not assessed with that reason

#### Scenario: Epileptiform activity
- **WHEN** no time-domain sharp-wave detector ran
- **THEN** epileptiform activity is listed as not assessed, and no count of zero is reported

### Requirement: Evidence Tiers
Tier 1 patterns SHALL be descriptive EEG findings (generalized slowing, lateralized slowing or attenuation, slow posterior rhythm, reduced alpha reactivity, excess fast activity, reduced posterior alpha, low alpha coherence, vigilance instability, deviation clusters). Tier 2 patterns SHALL be screens composed from tier 1 findings (cognitive-decline-like, inattentive-like, hyperarousal-like) and SHALL be labelled "screen, not a diagnosis". Frontal alpha asymmetry as a depression marker, an anxiety marker and microstate patterns SHALL NOT be evaluated, and SHALL be listed as not reported with the reason and its sources. Every pattern, reported or not, SHALL list at least two verified sources, each with a statement of what it shows.

#### Scenario: Order
- **WHEN** a recording fires a vigilance finding, tier 1 findings and a tier 2 screen
- **THEN** the vigilance finding comes first, then tier 1 by size of deviation, then the screen

#### Scenario: Depression and anxiety
- **WHEN** any analysis is summarized on the page, in the PDF or over MCP
- **THEN** no depression-like or anxiety-like line appears, fired or not

### Requirement: Cohort Calibration
Each pattern SHALL have a continuous score, and SHALL fire when the score reaches the larger of its default threshold and the 97.5th percentile of that score over the healthy recordings of the reference cohort. The reference model SHALL carry the thresholds and the share of the cohort each pattern fires in. A deviation cluster SHALL be a finding only when at most 5% of cohort recordings have a cluster as large over the same conditions. A test SHALL fail when a pattern fires in more than 5% of the cohort.

#### Scenario: A default that is too loose
- **GIVEN** a default threshold that more than 2.5% of the cohort exceeds
- **WHEN** the model is fitted
- **THEN** the pattern's threshold is the cohort's 97.5th percentile, and its fire rate is stored with the model

#### Scenario: Model without calibration
- **WHEN** the installed model carries no calibration
- **THEN** the defaults are used and the findings say they are not calibrated

### Requirement: Gates
Pattern rules SHALL leave out a channel that was interpolated, that accounts for 40% or more of the coherence pairs beyond 2 SD, or that was rejected in a quarter or more of the recording and three times the median channel, and SHALL report the exclusion. Rules that drowsiness satisfies SHALL read the awake epochs of the eyes-closed condition when the analysis has them, and SHALL be held back when most of the condition was drowsy and under a minute was awake. Excess fast activity SHALL be held back when the temporal sites carry 30-45 Hz power 2 SD or more above the cohort. A rule that held and was held back SHALL be reported under `suppressed` with the reason.

#### Scenario: One bad electrode
- **GIVEN** 25 of the 52 coherence pairs beyond 2 SD include P8
- **THEN** P8 is marked suspect, left out of every rule and named in a notice

#### Scenario: Muscle
- **WHEN** fast activity is in excess at six channels and 30-45 Hz power at T7 is 2 SD above the cohort
- **THEN** no excess-beta finding is reported, and the rule appears under `suppressed`

### Requirement: Lateralized Slowing
Lateralized slowing SHALL be found by either of two routes. Spectral: theta or delta asymmetry 2 SD or more from the cohort in two neighbouring electrode pairs on the same side, or 2.5 SD in one pair in both conditions, with a temporal, central or parietal pair among them and the larger side itself at least 1 SD slow; when instead the smaller side is 2 SD below the cohort the finding SHALL be a lateralized attenuation. Events: three or more detected slowing bursts on one side, at least 75% of the lateralized bursts, across two or more minutes. The finding SHALL name the side, the sites, the route, the bursts with their times, and whether the analyst has reviewed them.

#### Scenario: Bursts on one side
- **GIVEN** four left-sided slowing bursts at F7/T7 in three different minutes and one bilateral burst
- **THEN** lateralized slowing fires, left, maximal temporal, route `events`, marked not yet reviewed

#### Scenario: Frontal pairs alone
- **WHEN** only Fp1-Fp2 and F7-F8 are asymmetric
- **THEN** the spectral route does not fire

### Requirement: Vigilance Staging
The analysis SHALL stage the eyes-closed condition per kept epoch from posterior alpha (alpha present, alpha dropped, theta/delta dominant) and report the share of epochs awake, the onset of the first 20 s without alpha, and the number of transitions. A condition that never shows a sustained posterior alpha rhythm SHALL be reported as not assessable. When part of the condition was drowsy and at least 60 s of it was awake, band power, spectra and the alpha peak SHALL also be computed over the awake epochs alone.

#### Scenario: Early drowsiness
- **GIVEN** continuous alpha for 110 s and none after
- **THEN** drowsy onset is about 110 s, and reduced alpha reactivity in that recording is labelled state-related

### Requirement: Alpha Peak Estimation
The alpha peak SHALL be searched for over 7-14 Hz above an aperiodic fit that leaves out 6-15 Hz, and SHALL be reported only when the smoothed spectrum has a local maximum there that stands above the background. A channel without one SHALL have no alpha peak.

#### Scenario: A peak above 12 Hz
- **WHEN** a channel's alpha peak is at 12.4 Hz
- **THEN** 12.4 Hz is reported, not 12.00

#### Scenario: No peak
- **WHEN** a channel's spectrum has no alpha peak
- **THEN** the channel has no alpha peak frequency and no z-score for it
