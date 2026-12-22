# Reference cohort

Builds the model behind the "Reference Cohort Comparison" section: public resting-state datasets,
cut to the 19 channels of the 10-20 system, run through this app's own analysis, then an age
curve fitted per feature. See `openspec/changes/add-reference-cohort-comparison/design.md` for
why it is built this way.

Raw data and results live outside the repository, in a data directory (`~/data/squiggly-norms`
below; about 105 GB raw, 9 GB of 19-channel EDF).

| Step | Command | Output |
| --- | --- | --- |
| File lists | `python3 -I scripts/norms/make_lists.py $D/tools` | `*.list` (url, path) |
| Download | `scripts/norms/fetch.sh $D/tools/<name>.list 8` | `$D/raw/` |
| 19-channel EDF | `python scripts/norms/convert19.py <dataset> 12` (needs `mne`) | `$D/edf19/<dataset>/`, `<dataset>.manifest.jsonl` |
| Analyse | `node scripts/norms/build.mjs`, then `node .norms/run-cohort.mjs $D/edf19/<dataset>.manifest.jsonl $D/results/<dataset> <shard>/<of>` | one `.json.gz` per recording and condition |
| Microstates | `node .norms/run-microstates.mjs fit $D/edf19/<dataset>.manifest.jsonl $D/microstates/fit/<dataset> <shard>/<of>` | one `.json` per recording and condition |
| Fit | `node .norms/fit-norms.mjs $D v4 results-v4` | `$D/model/{model.json, recordings.jsonl, validation.json, pattern-calibration.json}` |
| Load | `node --env-file=.env.local .norms/load-db.mjs $D --activate` | rows in `reference_norm_models`, `reference_cohort_recordings` |

Datasets: `lemon`, `ds004148`, `ds004504`, `ds005385`. The scripts expect the data directory at
`~/data/squiggly-norms`.

Things to know:

- LEMON's raw EEG is mirrored at `fcp-indi.s3.amazonaws.com` under INDI ids (`name_match.csv`
  maps them); its header files name the original ids, so the data and marker files are linked
  under those names. Five LEMON participants have no raw resting EEG at either source.
- LEMON alternates one-minute eyes-closed (marker S210) and eyes-open (S200) blocks. Each
  condition is analysed over the span of its blocks with the other blocks marked as artifact.
- The cohort runner replaces the periodic-artifact detector with a stub (`periodic-stub.ts`): the
  engine's detector does not return on some recordings (long ones especially). It feeds no
  modelled feature.
- Each recording runs in its own process with a 4-minute limit; a failure leaves an
  `.error.txt` beside the results and is skipped on the next run until that file is removed.
- A new engine version or new preprocessing defaults need a new model version: analyse again
  into a fresh results directory, fit, load, activate.
- `v6` is `v5` with the linked-ears cohort refitted: ds004504 is left out of it (slow noise
  on the ear electrodes), and with `--calibration=<file>` the eyes-open expected values are moved
  towards an independent set of norms. The file is a `NormCalibration` (`lib/server/norms/calibration.ts`); it is
  worked out from client recordings, so it is kept outside this public repository, and it holds only
  for the cohort it was worked out against (the fit checks the size). It has no entry for relative delta,
  which keeps the cohort's own values. Fit into a directory holding a
  copy of the `v5` model:
  `node .norms/fit-norms.mjs <dir> v6 results-v5-le --reference=linked_ears --manifests=edf19-le --calibration=<file>`.
- `v5` is `v4` with the cohort on linked ears added (`references.linked_ears` in the model), for
  analyses computed on that reference. Steps, after the average model is in `$D/model`:
  `python scripts/norms/convert19.py <dataset> 12 --le` for `ds005385`, `ds004148` and `ds004504`
  (writes `$D/edf19-le/`: the 19 channels against the mean of TP9 and TP10; ds004504 as recorded,
  against A1 and A2; LEMON has no mastoid or ear electrode), then
  `node .norms/run-cohort.mjs $D/edf19-le/<dataset>.manifest.jsonl $D/results-v5-le/<dataset> <shard>/<of> linked_ears`,
  then `node .norms/fit-norms.mjs $D v5 results-v5-le --reference=linked_ears --manifests=edf19-le`.
  The fit leaves the average fits untouched, leaves out recordings with a noisy mastoid, and
  writes `pattern-calibration.linked_ears.json` (copy it to
  `lib/patterns/cohort-calibration.linked-ears.json`). The `v4` files are in `$D/model-v4`.
- `v4` is a full re-analysis (`$D/results-v4`): the alpha peak estimator changed and vigilance staging
  was added, both of which the stored `v3` results do not hold. The `v3` files are in `$D/model-v3`.
- The fit also calibrates the pattern layer (`lib/patterns/calibrate.ts`): its thresholds and the
  share of the cohort each pattern fires in travel inside the model as `patterns`. Copy
  `$D/model/pattern-calibration.json` to `lib/patterns/cohort-calibration.json` and run
  `npx vite-node scripts/patterns/gen-docs.ts`; a test fails when a pattern fires in more than 5%
  of the cohort or the documentation page is out of date. The cohort runner keeps the slowing
  events of each recording for this.
- Adding a feature to `normFeatures` needs no re-analysis when the stored results already hold
  what it reads: fit again under a new version and load it. `v2` added coherence this way; the
  `v1` files are kept in `$D/model-v1`.
- The dataset names, links, files used and citations shown in the app's Sources list are the
  `DATASETS` table in `fit-norms.ts`; they travel inside the model.
- Microstates were added after the cohort was analysed. The stored results hold no signal, so
  `run-microstates.ts` cleans each recording again (same engine and defaults, and the cleaning is
  deterministic) and runs only the microstate step; `fit-norms.ts` reads its output from
  `$D/microstates/fit/` as if it were part of the stored results. A full re-analysis with the
  current app would write the same values into the results themselves.
- The microstate templates (`lib/microstate-templates.ts`) were derived from the cohort:
  `run-microstates.mjs peaks ... $D/microstates/peaks/<dataset>` writes the map at every
  field-strength peak, and `python scripts/norms/microstate_check.py $D [published.json] 4`
  clusters them, writes `$D/microstates/{templates.json, check.json, templates-k4.ts.txt}` and
  reports the reliability figures quoted in `openspec/changes/add-microstate-analysis`. The
  optional `published.json` holds the Koenig et al. 2023 meta-microstate maps
  (`{channels, sets: {"4": {labels, maps}}}`, exported from the MICROSTATELAB template file); it
  only names the clusters A-D and is not kept in the repository. New templates need a new
  `MICROSTATE_TEMPLATE_ID`, the cohort fitted again and a new model version.
