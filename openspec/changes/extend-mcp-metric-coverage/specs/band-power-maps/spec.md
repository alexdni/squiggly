## ADDED Requirements
### Requirement: Brain maps in 1 Hz bins
The analysis page SHALL let the user view the band power topographic maps either by frequency band or in 1 Hz bins from 1 to 45 Hz, when the analysis has per-channel power spectra.

#### Scenario: Switch to 1 Hz bins
- **GIVEN** an analysis with per-channel PSD
- **WHEN** the user chooses "1 Hz bins"
- **THEN** one map per 1 Hz bin is shown for each condition, each bin on its own scale shared across conditions

#### Scenario: Absolute and relative
- **WHEN** the user switches between absolute and relative power in 1 Hz bins
- **THEN** absolute shows each bin's power and relative shows it as a share of the channel's 1 to 45 Hz total

#### Scenario: No spectra
- **WHEN** the analysis has no per-channel PSD
- **THEN** only the frequency band maps are offered
