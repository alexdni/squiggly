## ADDED Requirements
### Requirement: Calibrated Expected Values
The reference model SHALL be able to carry expected values that were moved towards an outside set of norms. The spread used for z-scores SHALL remain that of the open cohort. A comparison made with such values SHALL state in general terms that the expected values were refined against an independent set of norms; the target, condition and number of recordings and people SHALL be kept with the model's validation record. A calibration SHALL be applied only to the reference, condition and cohort it was worked out against, and measures it holds nothing for SHALL keep the cohort's own values.

#### Scenario: Calibrated condition
- **GIVEN** a model whose eyes-open linked-ears values were calibrated
- **WHEN** a linked-ears analysis is compared
- **THEN** the notes say that the expected values were refined, and that certain bands and channels are affected

#### Scenario: Cohort changed since the calibration
- **WHEN** a calibration is applied to a cohort of another size than the one it was worked out against
- **THEN** the fit stops with an error

### Requirement: Datasets With Faulty Ear Electrodes
A dataset whose ear or mastoid electrodes carry noise that linking would spread to every channel SHALL be left out of the linked-ears cohort, and SHALL remain in the average-reference cohort when its scalp channels agree with the other datasets there.

#### Scenario: Noisy ear electrodes
- **GIVEN** a dataset whose delta power on linked ears is many times that of the other datasets, and matches them on the average reference
- **WHEN** the linked-ears cohort is fitted
- **THEN** its recordings are marked as excluded with the reason
