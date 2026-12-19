## 1. Cohort
- [x] 1.1 `convert19.py --le`: 19 channels against the mean of TP9 and TP10, with a mastoid quality figure per recording
- [x] 1.2 `run-cohort.mjs ... linked_ears`: the app's own linked-ears analysis path
- [x] 1.3 `fit-norms.mjs --reference=linked_ears`: fits and pattern calibration added to the model, average fits untouched

## 2. App
- [x] 2.1 `normsFor`: the cohort on the analysis reference; comparison, patterns and MCP z-scores read it
- [x] 2.2 Linked-ears coherence z-scores (`cohle.*`)
- [x] 2.3 Page and MCP say which cohort was used; tests

## 3. Rollout
- [x] 3.1 Model `v5` loaded in production, inactive
- [x] 3.2 Numbers reviewed; `v5` activated (2026-12-19; `v4` kept inactive for rollback)
- [ ] 3.3 A real linked-ears recording checked against its average-reference analysis
