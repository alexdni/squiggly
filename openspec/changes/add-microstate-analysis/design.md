## Context
Microstate numbers depend on choices that differ between toolboxes: the band, how maps are
obtained, how samples between field-strength peaks are labelled. The choices below follow the
most common practice and the reliability literature, and were checked on the reference cohort
(`scripts/norms/microstate_check.py`; figures in `proposal.md`).

## Decisions
- **Fixed templates, derived from our own cohort.** Fitting one shared set of maps is what makes
  two recordings comparable and is markedly more repeatable than clustering each recording
  (Khanna et al. 2014; Kleinert et al. 2023). The published template files (Koenig et al. 2023)
  carry no licence, and this repository is public, so they are not shipped: the maps are
  clustered from the healthy cohort (CC0 / CC BY data) and the published ones are used only to
  name the clusters and to report how closely they match.
- **Four classes.** Four is the canonical set and each cohort cluster matches a published map.
  With five, the fifth cluster does not correspond to the published E (0.44), and retest
  reliability is no better.
- **2-20 Hz, GFP peaks, nearest-peak labelling, polarity ignored.** The conventional recipe; it
  needs no smoothing parameter.
- **Average reference always**, like the detectors and sLORETA: the templates are
  average-referenced maps.
- **Cleaned stretches only, half a second trimmed at each boundary**, because the band-pass rings
  from whatever adjoins the stretch.
- **All 19 channels required** (interpolated ones count). Templates on a subset of channels would
  be different maps.
- **60 seconds minimum, a warning under 120.** The first 60 s agree with the whole recording at
  ICC 0.94, the first 30 s at 0.87.
- **No transitions.** Their retest reliability is poor (Kleinert et al. 2023).
- **Cohort values without re-running the cohort analysis.** The stored cohort results hold no
  signal, so `run-microstates.ts` cleans each recording again with the same engine and settings
  (the cleaning is deterministic) and writes the microstate result beside the stored results;
  `fit-norms.ts` reads it as `results.microstates`.

## Risks
- **Eyes open is less repeatable between sessions** (ICC 0.3-0.7 against 0.8-0.96 eyes closed).
  The section says the numbers vary with alertness; the z-score is still a fair statement about
  this session against other people's sessions.
- **19 channels.** Values are not comparable with high-density studies. The cohort is on the same
  19 channels, so the comparison shown is like for like.
- **Templates are part of the model.** A new template set or engine version needs the cohort
  fitted again under a new model version.
