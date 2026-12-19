## 1. Prerequisites
- [x] 1.1 Alpha peak estimator: 7-14 Hz, aperiodic background, local maximum, no peak when none
- [x] 1.2 Channel-quality gate (coherence share, interpolation, per-channel rejection)
- [x] 1.3 Deviation clusters over `psdrel` and `psd` z-scores
- [x] 1.4 Pair asymmetry features for every band and for 1-12 Hz
- [x] 1.5 Vigilance staging of the eyes-closed condition and features over awake epochs
- [x] 1.6 Before/after denoising check from the cleaning report

## 2. Pattern layer
- [x] 2.1 Tier 1 catalog: generalized slowing, lateralized slowing (spectral and event routes) and attenuation, slow posterior rhythm, reduced alpha reactivity, excess beta, reduced posterior alpha, low alpha coherence, vigilance instability, deviation clusters
- [x] 2.2 Tier 2 screens: cognitive-decline-like, inattentive-like, hyperarousal-like
- [x] 2.3 Tier 3 left out with reasons: depression-like, anxiety-like, microstate patterns
- [x] 2.4 Verified references and supporting evidence for every pattern; generated `docs/pattern-detection.md`

## 3. Calibration
- [x] 3.1 Cohort re-analysed with the changed pipeline; model `v4` fitted
- [x] 3.2 Pattern scores calibrated on the cohort; thresholds and fire rates carried by the model
- [x] 3.3 Test: no pattern fires in more than 5% of the cohort

## 4. Output
- [x] 4.1 `patterns` in `GET /api/analyses/[id]/reference`
- [x] 4.2 Analysis page section and PDF (replaces Risk Pattern Detection)
- [x] 4.3 MCP session summary and guidance; `risk_patterns` deprecated
- [x] 4.4 Benchmark recording as a table-driven test of the rule layer

## 5. Rollout
- [x] 5.1 Model `v4` loaded and activated in production (2026-12-19; `v3` kept inactive for rollback)
- [ ] 5.2 Benchmark recording re-analysed in the app and its patterns checked against the neurologist's read
