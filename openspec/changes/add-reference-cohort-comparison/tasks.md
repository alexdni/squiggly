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
- [ ] 4.5 Apply the backfill to production (needs the owner's go-ahead)

## 5. Later
- [ ] 5.1 Expose the comparison over MCP
- [ ] 5.2 Fix the periodic-artifact detector on long recordings (engine)
