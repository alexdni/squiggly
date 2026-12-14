## ADDED Requirements
### Requirement: Microstate Comparison
The reference model SHALL include, per condition and microstate class, the mean duration, the occurrence rate and the coverage, each modelled across age like every other feature (duration and occurrence on a log scale, coverage on a logit scale). The cohort's microstates SHALL come from the same cleaning and the same template set as an uploaded recording's. A cohort recording with less than 60 seconds of usable data SHALL not contribute microstate values.

#### Scenario: Scored with the other features
- **GIVEN** a model that includes microstate features and an analysis with microstates
- **WHEN** the comparison is requested at an age inside the model's range
- **THEN** the response includes a value, z-score and percentile range for each class's duration, occurrence and coverage

#### Scenario: Older analysis
- **GIVEN** an analysis run before microstates existed
- **WHEN** the comparison is requested
- **THEN** every other feature is scored as before and no microstate feature is returned
