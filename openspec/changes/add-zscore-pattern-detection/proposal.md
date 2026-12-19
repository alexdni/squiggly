## Why
The fixed-threshold `risk_patterns` (`adhd_like`, `anxiety_like`, `depression_like`, `sleep_dysregulation`, `hyper_arousal`) have no known false-positive rate, name conditions, and print "not detected" as if it were a negative finding. A benchmark of one recording against a clinical system and a neurologist's read showed that the engine computes the deviations a clinical report prints, and the summary surfaces almost none of them.

## What Changes
- A `patterns` block replaces `risk_patterns` on the analysis page, in the PDF and in the MCP session summary: descriptive EEG findings first (tier 1), phenotype screens second (tier 2), each with sites, bands, conditions, z-scores, gates, the share of healthy adults it fires in, and the studies behind it.
- New descriptive layer: deviation clusters across neighbouring electrodes and 1 Hz bins.
- New features: asymmetry for every pair of mirror-image electrodes and band (`asym.<band>.<pair>`, `asympsd.<hz>.<pair>`), vigilance staging of the eyes-closed condition, and spectral features over its awake epochs alone.
- The alpha peak is searched for over 7-14 Hz above the aperiodic background and is absent when a channel has none (it was reported as 12.00 Hz at the edge of the old 8-12 Hz window).
- Gates: suspect electrodes are left out of every rule; rules that drowsiness satisfies read awake epochs; excess fast activity is held back when temporal 30-45 Hz power points to muscle; slow activity removed by denoising is reported.
- Thresholds are calibrated on the reference cohort (97.5th percentile of each pattern's score), carried by reference model `v4`, which is a full re-analysis of the cohort with the changed pipeline.
- `depression_like` and `anxiety_like` are no longer output anywhere. `risk_patterns` stays in stored results and in the MCP summary for one release, marked deprecated, without those two.
- **BREAKING** for readers of `risk_patterns`: two keys are gone from the MCP summary and the page section is replaced.

## Decisions taken on the open questions of the brief
- Model `v4` is built now (the cohort re-analysis takes under an hour), so pair asymmetries ship with age-adjusted z-scores.
- Tier 2 screens are shown to everyone, labelled as screens, after the findings.
- A finding resting on detected events carries the review state of those events from the existing event review (`analyses.config.event_reviews`); no new review record is added.

## Impact
- Affected specs: `pattern-detection` (new), `mcp-analysis-access`
- Affected code: `lib/patterns/` (new), `lib/server/eeg/features/{alphaPeak,vigilance}.ts`, `lib/server/eeg/pipeline.ts`, `lib/server/norms/{features,model,comparison}.ts`, `scripts/norms/{fit-norms,run-cohort}.ts`, `lib/server/mcp/{patterns,server,summary,guidance}.ts`, `components/visuals/PatternsSection.tsx`, `components/AnalysisDetailsClient.tsx`, `docs/pattern-detection.md`
- Data: reference model `v4` loaded and activated in the production database; `v3` kept inactive for rollback.
- Stored analyses: the alpha peak, vigilance and awake-epoch features need Re-Analyze. Until then an analysis gets every pattern that its stored results support.
