## ADDED Requirements

### Requirement: sLORETA Maps From Cleaned EEG
The system SHALL compute sLORETA standardized current density per voxel for each analysis band and each EO/EC condition, using only epochs the artifact pipeline kept, and SHALL never compute it from uncleaned data.

#### Scenario: Full 19-channel recording
- **GIVEN** a recording with all 19 standard 10-20 channels and kept EO and EC epochs
- **WHEN** the analysis completes
- **THEN** `results.sloreta` lists both conditions and five bands with the number of epochs used, and a values file holds one voxel map per condition and band

#### Scenario: Missing channel
- **GIVEN** a recording whose cleaned channel set lacks a kernel channel (for example a bad channel that was not interpolated)
- **WHEN** the analysis runs
- **THEN** the analysis succeeds without sLORETA and a QC warning names the missing channels

#### Scenario: Recording not at 250 Hz
- **GIVEN** a 256 Hz recording
- **WHEN** sLORETA is computed
- **THEN** the cleaned data is resampled to exactly 250 Hz for this step and `results.sloreta.resampled_from_hz` is 256

#### Scenario: Kernel unavailable
- **GIVEN** the kernel cannot be loaded or fails checksum verification
- **WHEN** the analysis runs
- **THEN** the analysis succeeds without sLORETA and a QC warning says so

### Requirement: sLORETA Time Lapse
The system SHALL animate sLORETA maps over the whole cleaned recording in 2 s windows with a 1 s hop, marking windows that overlap rejected data as rejected and never localizing them.

#### Scenario: Playing the time lapse
- **GIVEN** a completed analysis with a time lapse
- **WHEN** the user plays it for a band
- **THEN** slices or the 3D cloud animate on one colour scale fixed across the recording, with a transport showing EO/EC segments, rejected windows, and whole-brain and network mean traces

#### Scenario: Rejected window
- **GIVEN** a window overlapping data the artifact pipeline rejected
- **WHEN** playback reaches it
- **THEN** it is marked as rejected and the display holds the neighbouring clean windows instead of a flat brain

#### Scenario: Large recording
- **GIVEN** a 14-minute recording
- **WHEN** a band is opened
- **THEN** frames arrive in chunks under the 4.5 MB response limit and playback can start with the first chunk

### Requirement: Kernel Stays Server-Side
The sLORETA kernel matrix SHALL be loaded and applied only on the server; only voxel coordinates, low-sensitivity flags and computed values SHALL be sent to the browser.

#### Scenario: Browser bundle
- **WHEN** the app is built
- **THEN** no client chunk contains biofeedback-core or the kernel matrix

### Requirement: Source Map View
The analysis page SHALL show sLORETA maps as orthogonal MNI slices and a 3D voxel cloud, with band, condition and network selection, dimmed low-sensitivity voxels, a dimensionless colour scale, and a banner stating the template head model and method limits.

#### Scenario: Viewing a map
- **GIVEN** a completed analysis with `results.sloreta`
- **WHEN** the user selects EC and Alpha
- **THEN** the slices and the cloud show that map on one fixed scale, the crosshair starts at the peak voxel, and the legend reports the peak's MNI coordinate

#### Scenario: Opening the section
- **WHEN** a completed analysis with a time lapse is opened
- **THEN** the 3D view is shown first, with each frame on its own scale ("Autoscale each frame" checked)

#### Scenario: Slices over anatomy
- **WHEN** the slices are shown
- **THEN** the map is drawn over the template head's MRI at the same MNI coordinates, values below 35% of the scale are left out so the anatomy shows, voxels keep their 5 mm size without smoothing, and a caption says the MRI is the template's and not the person's

#### Scenario: Channel labels
- **WHEN** the 3D view or the slices are shown
- **THEN** the 19 channels are labelled at their 10-20 positions on the template head, in 3D only on the side facing the camera and on a slice only within 3 cm of it, and a caption says they are template positions

#### Scenario: Analysis without sLORETA
- **GIVEN** an analysis run before this change or on a recording with fewer than 19 channels
- **WHEN** the page loads
- **THEN** no source localization section is shown
