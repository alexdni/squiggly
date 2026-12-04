## ADDED Requirements
### Requirement: Full metric coverage in analysis detail
The MCP server SHALL make every metric an analysis computes reachable through `get_analysis_detail`, in bounded, allowlisted sections, without exposing identifying data or engine internals.

#### Scenario: Coherence
- **WHEN** an assistant requests the `coherence` section for a band and a reference (average, linked_ears or laplacian)
- **THEN** it receives the magnitude-squared coherence of every channel pair, strongest first, with the number of epochs, the chance level and the references available

#### Scenario: Reference not computed
- **WHEN** the requested coherence reference was not computed for the analysis
- **THEN** the answer says so and lists the references that are available

#### Scenario: Network metrics
- **WHEN** an assistant requests the `network` section
- **THEN** it receives, per band, the global metrics with clustering and node strength per channel and connectivity per region

#### Scenario: Alpha peak and complexity
- **WHEN** an assistant requests `alpha_peak` or `complexity`
- **THEN** it receives every channel of the analysis, with peak frequency and peak power, or raw and normalized complexity

#### Scenario: Spectra for brain maps
- **WHEN** an assistant requests `psd_map`
- **THEN** it receives every channel's power in 1 Hz bins from 1 to 45 Hz, identical to the per-channel `psd` section

#### Scenario: Spectrogram
- **WHEN** an assistant requests `spectrogram` for a channel
- **THEN** it receives that channel's power over time in 1 Hz bins and at most 40 time steps

#### Scenario: Detector screens
- **WHEN** an assistant requests `screens`
- **THEN** it receives the mu rhythm, normal-variant, paroxysmal slowing and periodic artifact summaries, the EO/EC segments, the reference and the detection coverage

#### Scenario: Long pair lists
- **WHEN** a pair list has more than 200 pairs
- **THEN** the answer gives the total, one page of 200 and the next page number, and a channel filter limits it to pairs touching that channel

#### Scenario: Metric absent from an older analysis
- **WHEN** a section's metric was not computed for the analysis
- **THEN** the answer is a short explanation, not an error without cause

#### Scenario: Internals stay private
- **WHEN** any section is returned
- **THEN** it contains no file name, storage path or link, engine or kernel id, processing configuration or event evidence
