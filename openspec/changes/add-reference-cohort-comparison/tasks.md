## 1. Cohort
- [x] 1.1 Download LEMON, ds004148, ds004504, ds005385 resting-state files
- [x] 1.2 Convert to 19-channel EDF with a manifest of ages, groups and condition spans
- [x] 1.3 Run every recording and condition through `runAnalysis` with default preprocessing
- [x] 1.4 Fit the age model; write validation (tail rates, leave-one-site-out, test-retest)

## 2. Database
- [x] 2.1 Migration: `reference_norm_models`, `reference_cohort_recordings`, `recordings.subject_age`, `recordings.subject_sex`
- [x] 2.2 Docker schema
- [x] 2.3 Loader script

## 3. App
- [x] 3.1 `normFeatures`, model maths, model store
- [x] 3.2 `GET /api/analyses/[id]/reference`
- [x] 3.3 `PATCH /api/recordings/[id]` accepts age and sex
- [x] 3.4 Reference Cohort Comparison section on the analysis page
- [x] 3.5 Unit tests

## 4. Subject age and sex
- [x] 4.1 Detector: EDF/BDF patient field and file name (`lib/subject-info.ts`), with tests
- [x] 4.2 Detection at upload; `recordings.subject_age_source`
- [x] 4.3 Selector in the recordings list, set-for-selected, and in the comparison section
- [x] 4.4 Backfill script for existing recordings (`scripts/backfill-recording-subject.ts`), dry run
- [x] 4.5 Apply the backfill to production (applied 2026-12-14 with the owner's go-ahead)

## 5. Coherence, map layout and sources
- [x] 5.1 `coh.*` and `cohlap.*` features (pairs with an interpolated channel left out); model `v2` fitted from the stored cohort results and loaded
- [x] 5.2 Z-score view in the coherence section, at the comparison section's age
- [x] 5.3 Z-score maps share the band power maps' layout and options (bands or 1 Hz bins, absolute or relative, EO beside EC)
- [x] 5.4 Section placed directly after the band power maps
- [x] 5.5 Sources list: dataset link, files used, counts, licence, citation with DOI link
- [x] 5.6 Unit tests

## 6. Later
- [ ] 6.1 Expose the comparison over MCP
- [ ] 6.2 Fix the periodic-artifact detector on long recordings (engine)
- [ ] 6.3 Coherence z-scores in the two-analysis comparison view
