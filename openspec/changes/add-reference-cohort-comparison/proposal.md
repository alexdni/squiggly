# Change: Reference-cohort comparison (age-matched z-scores from public resting-state datasets)

## Why
Every number Squiggly reports is within-subject: eyes open against eyes closed, one session
against another. An analyst cannot tell from the page whether 9.1 Hz is a slow alpha peak for a
68-year-old or an ordinary one. Commercial normative databases answer that, but they are closed
and were built with other pipelines, so their norms do not transfer to Squiggly's numbers.

Four public resting-state datasets with ages, between them covering 18 to 80, can be run through
Squiggly's own pipeline, which makes the comparison like for like.

## What Changes
- **Reference cohort**, built offline (`scripts/norms/`): LEMON, OpenNeuro ds004148 (session 1),
  the healthy controls of ds004504 and the Dortmund Vital Study (ds005385, first session, before
  the tasks). Each recording is cut to the 19 channels of the 10-20 system before anything else,
  then analysed by `runAnalysis` with the default preprocessing, one condition at a time.
- **Age model** per feature, channel and condition: a quadratic in age with a site intercept, on
  a scale where the feature is roughly normal. The spread used for z-scores combines the spread
  between people with the spread between sites.
- **Database**: `reference_cohort_recordings` (one row per cohort recording and condition, with
  its features) and `reference_norm_models` (the fitted model per version, one active).
  `recordings` gains `subject_age` and `subject_sex`.
- **Analysis page**: a "Reference Cohort Comparison" section directly after the band power maps,
  with an age field, z-score head maps laid out as the band power maps (per band or per 1 Hz bin,
  absolute or relative, eyes open beside eyes closed), a channel's spectrum over the cohort's
  5th-95th percentile band, the alpha peak on the cohort's age curve, tables of ratios and the
  largest differences, and a list of the source datasets with the files used and their citations.
- **Coherence**: magnitude-squared coherence per channel pair and band is part of the model
  (average reference and Laplacian), and the coherence section can show z-scores against the
  cohort instead of the coherence itself.
- **API**: `GET /api/analyses/[id]/reference?age=`; `PATCH /api/recordings/[id]` accepts
  `subject_age` and `subject_sex`.
- **Age and sex of the person recorded**: read from the file at upload (EDF/BDF header birthdate
  and sex, or an age written in the file name), stored with where the age came from
  (`recordings.subject_age_source`), and editable per recording, or for several at once, in the
  project's recordings list.
- Not compared: recordings without exactly the 19 channels, analyses on a reference other than
  the average, ages outside 18-80, wPLI pairs, linked-ears coherence, sLORETA.

## Impact
- Affected specs: `reference-comparison` (new)
- Affected code: `lib/server/norms/*`, `lib/reference-comparison.ts`,
  `app/api/analyses/[id]/reference/route.ts`, `app/api/recordings/[id]/route.ts`,
  `components/visuals/ReferenceComparison.tsx`, `components/visuals/CoherenceSection.tsx`,
  `components/visuals/TopomapGrid.tsx`, `components/AnalysisDetailsClient.tsx`,
  `lib/subject-info.ts`, `components/SubjectInfoEditor.tsx`, `components/ProjectDetailsClient.tsx`,
  `app/api/recordings/route.ts`, `scripts/backfill-recording-subject.ts`, `scripts/norms/*`,
  `supabase/migrations/add_reference_norms.sql`, `supabase/migrations/add_recording_subject_source.sql`,
  `scripts/schema-docker.sql`
- Data: the cohort's raw files stay outside the repository and the database; the database holds
  derived features of public research data and the fitted model. No user recording is ever added
  to the cohort.
- Licences: ds004148, ds004504 and ds005385 are CC0. LEMON is listed as CC BY 4.0 by the
  WorldChangers catalog; the citation is shown wherever the comparison is.
- The page states that the comparison is for research and education and is not a diagnosis.

## Open questions
- Sex is stored but not modelled. Should the model have a sex term?
- The MCP server does not expose the comparison yet.
- The engine's periodic-artifact detector does not return on some recordings (most of those
  longer than about 11 minutes); the cohort runs bypass it (it feeds no modelled feature). It needs fixing in the engine.
