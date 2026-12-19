## ADDED Requirements
### Requirement: Cohort Per Reference
The reference model SHALL be able to carry the cohort on linked ears beside the cohort on the average reference, each with its own fits, age range, sources and pattern calibration. An analysis SHALL be compared with the cohort on the reference its metrics were computed on, and the comparison SHALL state which cohort that was. Cohort recordings SHALL be brought to linked ears by re-referencing to the mean of the two mastoid electrodes, or used as recorded when they were recorded against the two ears; a dataset without such electrodes SHALL NOT be part of the linked-ears cohort, and a recording whose mastoid signal is far larger than its scalp channels SHALL be left out.

#### Scenario: Analysis on linked ears
- **GIVEN** a model with a linked-ears cohort and an analysis computed on linked ears
- **WHEN** the comparison is requested with an age inside that cohort's range
- **THEN** z-scores and patterns come from the linked-ears cohort, and the comparison names it and how it was built

#### Scenario: Same recording, two references
- **WHEN** one recording is analysed on the average reference and on linked ears
- **THEN** each analysis is scored against the cohort on its own reference

#### Scenario: Age covered by one cohort only
- **GIVEN** a linked-ears cohort covering ages 18 to 70
- **WHEN** a linked-ears analysis is compared at age 75
- **THEN** the section states the ages that cohort covers and shows no scores

#### Scenario: Linked-ears coherence
- **WHEN** the coherence section of a linked-ears analysis is set to linked ears
- **THEN** the pairs beyond the threshold are shown with z-scores from the linked-ears cohort

## MODIFIED Requirements
### Requirement: Comparison Availability
The system SHALL compare a recording with the cohort only when the subject's age is known and inside the age range of the cohort used, the analysis has exactly the 19 channels of the 10-20 system, and its metrics are on a reference the installed model has a cohort for (the average reference, and linked ears when the model carries that cohort). Otherwise it SHALL say which of these is not met instead of showing scores. When no model is installed, the comparison SHALL not be shown at all.

#### Scenario: No age
- **GIVEN** a recording with no age stored
- **WHEN** the analysis page is opened
- **THEN** the comparison section asks for the age and shows no scores

#### Scenario: Different montage
- **GIVEN** an analysis of a 32-channel recording
- **WHEN** the comparison is requested with an age
- **THEN** the section explains that the cohort was analysed on 19 channels and shows no scores

#### Scenario: Age outside the cohort
- **WHEN** the comparison is requested for age 12
- **THEN** the section states the ages the cohort covers and shows no scores

#### Scenario: Reference without a cohort
- **GIVEN** a model without a linked-ears cohort, or an analysis left on its recorded reference
- **WHEN** the comparison is requested
- **THEN** the section says which references have a cohort and shows no scores
