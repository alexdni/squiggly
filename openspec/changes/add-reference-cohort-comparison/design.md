## Context
A z-score is only meaningful when the reference values were produced the same way as the value
being scored. Filter edges, the reference, the cleaning method, epoch length and the band limits
all move EEG power by amounts comparable to the differences a norm is meant to show.

## Decisions
- **Same code on both sides.** `normFeatures()` (`lib/server/norms/features.ts`) reads the
  compared values out of `analyses.results`. The cohort fit and the API route both call it, and
  the cohort results come from `runAnalysis` itself.
- **19 channels before cleaning.** The 62- and 64-channel datasets are cut to the 10-20 channels
  first, so cleaning and the average reference see what they see on a 19-channel upload.
- **Average reference only.** It is the default, and with all 19 channels present it does not
  depend on what the amplifier was referenced to (FCz, linked ears, unknown).
- **One model row per version, as JSON.** About 2,000 features per condition with seven numbers
  each. PostgREST caps a response at 1,000 rows, so one document is simpler than one row per
  feature. The server caches it for ten minutes.
- **z-scores are computed on the server** per request and for a given age; the model is not sent
  to the browser.
- **Site spread is part of the SD.** A new upload comes from an amplifier the cohort has not seen.
  The between-site variance of the fitted intercepts (DerSimonian-Laird) is added to the
  within-site variance, and the cohort mean is the random-effects mean of the site intercepts so
  the 608-person dataset does not define it alone.
- **Robust fit.** Residuals beyond 4 robust SDs are dropped once and the SD is 1.4826 × MAD, so a
  few badly cleaned cohort recordings do not widen every range.
- **LEMON's alternating blocks** are analysed over their whole span with the other condition's
  blocks passed as manual artifacts, so cleaning runs on the continuous recording.
- **LEMON ages are 5-year bins**; the midpoint is used.

- **Coherence is modelled per pair on the logit scale**, on the average reference and the Laplacian
  (the two the cohort has; none of its recordings is on linked ears). Pairs with an interpolated
  channel are left out of the cohort fit and of a recording's scores: an interpolated channel is a
  mix of its neighbours and reads near 1 with them. Added as model `v2` from the stored cohort
  results, with no re-analysis; every `v1` fit is unchanged in `v2`.
- **Coherence depends on the number of epochs** (unrelated signals read about 1 / epochs). All but
  four cohort recordings per condition have 60 or more; a recording with fewer gets a note beside
  its coherence z-scores rather than a correction.

## Risks
- Four sites is a weak estimate of between-site spread. Leave-one-site-out z-scores are stored
  with the model (`reference_norm_models.validation`) so the bias for an unseen site is on record.
- Ages 36-55 rest almost entirely on one dataset (Dortmund).
- Many values are shown at once; a few beyond 2 SD are expected by chance, and the page says so.
- Reads as clinical. The wording stays "reference cohort", with a not-a-diagnosis statement.

## Rebuilding
`scripts/norms/README.md` has the commands. A new engine or new preprocessing defaults need a new
model version: re-run the cohort, fit, load, activate.
