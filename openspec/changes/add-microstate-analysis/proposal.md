# Change: EEG microstates (four fixed maps, compared with the reference cohort)

## Why
Everything Squiggly reports is in the frequency domain or pairwise. Microstates describe something
else: which whole-scalp map the resting EEG is in from moment to moment, and for how long. The
measure is widely published and, with fixed maps, repeatable. A feasibility check on the reference
cohort (2,075 recordings, 19 channels, this app's cleaning) decided whether it holds up here:

- Four maps clustered from the healthy cohort match the published maps A-D (spatial correlation
  0.96-0.995) and are the same in two halves of the cohort (0.99 or more).
- Eyes closed, duration, occurrence and coverage repeat between sessions: ICC 0.78-0.96 about
  90 minutes apart, 0.55-0.78 a month apart (60 people, three sessions).
- Eyes open they repeat less: 0.34-0.68 and 0.12-0.53. Every eyes-open feature is less
  repeatable in that dataset (alpha peak 0.62, complexity 0.60, coherence 0.40); microstates sit
  in the middle of that range.
- Within one recording the two halves agree (ICC 0.85-0.94); 60 seconds of data agrees with the
  whole recording at 0.94, 120 seconds at 0.98.
- Age explains up to 17% of the variance (states get shorter and more frequent with age), site
  under 5%, and posterior alpha power between 1% and 50% beyond those, so the measure is not a
  restatement of alpha power.
- In the Alzheimer's dataset, map B lasts longer than in its controls (d = 1.2) and map D covers
  less time (d = -1.1), the direction the published meta-analysis reports.

## What Changes
- **Templates**: one fixed set of four maps over the 19 channels, derived from the healthy cohort
  (`lib/microstate-templates.ts`). No map is ever derived from the recording being analysed.
- **Analysis**: a microstate step in `runAnalysis`, on the cleaned average-referenced signal,
  2-20 Hz: per condition and class, mean duration, occurrence rate, coverage and explained
  variance. Needs all 19 channels and 60 seconds of usable data; otherwise the reason is stored.
- **Reference model v3**: duration, occurrence and coverage per class and condition join the age
  model. The cohort's values come from the same cleaning and templates.
- **Analysis page**: a Microstates section after coherence with the four maps and a table per
  condition, z-scores when the cohort comparison has an age.
- **MCP**: `get_analysis_detail` section `microstates`, and a paragraph of reading guidance.
- Not included: transition probabilities (poor retest reliability in the literature), more than
  four classes (a fifth cohort cluster matches no published map, 0.44), microstates in the
  two-analysis comparison view and in trends, recordings without the full 10-20 montage.

## Impact
- Affected specs: `microstates` (new), `reference-comparison`, `mcp-analysis-access`
- Affected code: `lib/server/eeg/features/microstates.ts`, `lib/microstate-templates.ts`,
  `lib/server/eeg/pipeline.ts`, `lib/analysis-results.ts`, `lib/server/relabel.ts`,
  `lib/server/norms/{features,model}.ts`, `components/visuals/MicrostatesSection.tsx`,
  `components/AnalysisDetailsClient.tsx`, `lib/server/mcp/{detail,server,guidance}.ts`,
  `scripts/norms/{run-microstates.ts,microstate_check.py,fit-norms.ts,build.mjs}`
- Data: reference model `v3` in `reference_norm_models` (v2 kept, inactive). No schema change:
  microstates live in `analyses.results`.
- Existing analyses have no microstates until re-analysed.
