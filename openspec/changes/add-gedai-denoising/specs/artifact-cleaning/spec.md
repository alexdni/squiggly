## ADDED Requirements
### Requirement: GEDAI Cleaning Profile
The analysis SHALL offer a `gedai` cleaning profile that runs channel quality control, the zero-phase filters, GEDAI denoising and adaptive epoch rejection, and it SHALL be the default profile for analyses whose settings name no profile. The denoising strength SHALL be selectable as mild, balanced or strong, with balanced the default. The other profiles SHALL remain selectable.

#### Scenario: Default
- **WHEN** an analysis runs with no profile in its settings on a 19-channel recording
- **THEN** the `gedai` profile runs with balanced strength
- **AND** the QC report names the profile as `gedai`

#### Scenario: Chosen strength
- **WHEN** the analyst selects the strong strength and re-runs the analysis
- **THEN** GEDAI runs with the strong preset and the QC report says so

#### Scenario: Another profile chosen
- **WHEN** the analyst selects the ASR + ICA profile
- **THEN** GEDAI does not run and the QC report carries no GEDAI section

### Requirement: GEDAI Fallback
The analysis SHALL run the ASR + ICA profile instead of GEDAI, and say so in the QC warnings, when the recording has fewer than 4 EEG channels or when GEDAI's result fails its model-fit guard (the median fraction of signal removed per second exceeds the engine's limit). It SHALL NOT use a GEDAI result that failed the guard.

#### Scenario: Too few channels
- **GIVEN** a 2-channel headband recording
- **WHEN** the analysis runs with the `gedai` profile
- **THEN** the ASR + ICA profile runs
- **AND** a warning states that GEDAI needs at least 4 EEG channels

#### Scenario: Recording does not fit the head model
- **GIVEN** a recording whose channels do not behave like sensors on one head
- **WHEN** the analysis runs with the `gedai` profile
- **THEN** the GEDAI output is discarded and the ASR + ICA profile runs
- **AND** a warning states that GEDAI was not applied and why

### Requirement: GEDAI Quality Reporting
When GEDAI ran, the QC report SHALL state the strength, the number of channels processed, the fraction of signal variance removed overall, per second of the recording and per channel, and the analysis page SHALL show the method and the overall fraction removed.

#### Scenario: QC summary
- **WHEN** an analysis cleaned with GEDAI is opened
- **THEN** the QC summary shows that GEDAI ran, its strength, the channel count and the percentage of signal variance removed
- **AND** the ASR and ICA rows are not shown
