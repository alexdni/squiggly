## ADDED Requirements
### Requirement: Reference Cohort
The system SHALL hold a reference cohort of healthy adults built from public resting-state EEG datasets, each recording reduced to the 19 channels of the 10-20 system and analysed with the application's own analysis pipeline at its default preprocessing settings. Each cohort recording SHALL be stored with its dataset, age, sex where known, condition, quality figures, whether it entered the model and, if not, why. No user's recording SHALL be added to the cohort.

#### Scenario: Excluded recordings are kept and explained
- **GIVEN** a cohort recording from a patient group, a repeat session, or with fewer than 30 clean epochs
- **WHEN** the model is fitted
- **THEN** the recording is stored with `in_norm` false and the reason, and does not contribute to the model

### Requirement: Age Model
The system SHALL model each compared feature, per channel and per condition, as a function of age across the cohort, and SHALL score a recording's value as the number of standard deviations from the value expected at the subject's age. The standard deviation SHALL include the spread between recording sites as well as between people. Models SHALL be versioned, and exactly one version SHALL be active at a time.

#### Scenario: Older subject
- **GIVEN** a model in which the expected alpha peak at O1 falls with age
- **WHEN** the same alpha peak value is scored at age 30 and at age 70
- **THEN** the z-score at age 70 is higher than at age 30

### Requirement: Comparison Availability
The system SHALL compare a recording with the cohort only when the subject's age is known and inside the model's age range, the analysis has exactly the 19 channels of the 10-20 system, and its metrics are on the average reference. Otherwise it SHALL say which of these is not met instead of showing scores. When no model is installed, the comparison SHALL not be shown at all.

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

### Requirement: Subject Age and Sex
The system SHALL store the age (in years) and optionally the sex of the person recorded with the recording, editable by members who may add recordings to the project: per recording in the project's recordings list and in the comparison section, and for several selected recordings at once. A viewer without that permission SHALL be able to try an age in the comparison section without it being stored.

#### Scenario: Saved age
- **WHEN** an editor enters an age for a recording and leaves the field
- **THEN** the age is stored on the recording with the source `manual` and the comparison is shown for it on later visits

#### Scenario: Several sessions of one person
- **GIVEN** three recordings selected in the recordings list
- **WHEN** the editor chooses a sex and applies it, leaving the age empty
- **THEN** the three recordings have that sex and their ages are unchanged

### Requirement: Subject Detection
On upload the system SHALL read the age and sex from the file when it states them, and store them with the recording: from the EDF/BDF header's patient field (sex, and birthdate against the recording date) and from an explicit age in the file name (such as `AGE 58` or `34yo`). It SHALL record where a detected age came from and show that beside the value. It SHALL NOT infer an age or sex from bare numbers or letters in a name. When a file name states an age and the header birthdate gives an age more than a year from it, the file name's age SHALL be used. A value entered by a member SHALL never be replaced by detection.

#### Scenario: Birthdate in the header
- **GIVEN** an EDF whose patient field is `X F 02-MAY-1951 X` and whose recording date is 10 November 2025
- **WHEN** it is uploaded
- **THEN** the recording has age 74.5, sex F and age source `file header`

#### Scenario: Age in the file name
- **GIVEN** a file named `QEEG 01.000.02 AGE 58  EC.edf` with an anonymised header
- **WHEN** it is uploaded
- **THEN** the recording has age 58 with source `filename` and no sex

#### Scenario: Default birthdate left by the recording software
- **GIVEN** a file named `... AGE 61 EC.edf` whose header birthdate would make the person 44
- **WHEN** it is uploaded
- **THEN** the recording has age 61 with source `filename`

#### Scenario: Nothing stated
- **GIVEN** a file named `Jamo-15m-EC.edf` with an anonymised header
- **WHEN** it is uploaded
- **THEN** the recording has no age and no sex

### Requirement: Comparison Views
The analysis page SHALL show, for the selected condition: z-score scalp maps for each frequency band in relative or absolute power on a fixed scale of -3 to +3; one channel's power spectrum drawn over the cohort's median and 5th to 95th percentile band at the subject's age; that channel's alpha peak frequency on the cohort's curve across age; and a table of band ratios, asymmetry and alpha peak with the recording's value, the cohort median, the 5th to 95th percentile range and the z-score. The section SHALL name the datasets with their licences and citations, state how many recordings the cohort has, and state that the comparison is not a diagnosis.

#### Scenario: Spectrum against the cohort
- **GIVEN** a comparable analysis with an age
- **WHEN** the analyst selects channel O1
- **THEN** the chart shows O1's spectrum, the cohort median and a shaded 5th to 95th percentile band for that age
