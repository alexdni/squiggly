## Why
A comparison with an independent set of norms on the same linked-ears segments (47 eyes-open recordings, 30 adults) found the linked-ears cohort off in two ways. The eyes-closed delta spread was about three times too wide, because ds004504 carries slow noise on its ear electrodes; through total power that also moved every relative measure by up to 1 SD. The eyes-open expected values differ from those norms by band, region and age (theta and alpha up to about 1 SD at the back of the head, 25-30 Hz about 0.7 SD the other way).

## What Changes
- ds004504 is left out of the linked-ears cohort (eyes closed 692 to 663 recordings). It stays in the average-reference cohort, where it matches the other datasets.
- `fit-norms.mjs --calibration=<file>` moves the eyes-open linked-ears expected values below 30 Hz towards those norms: one shift per band and mirror-image channel pair, plus an age curve per band. The spread stays the open cohort's own. Relative delta is left out of the adjustment.
- The model's note, shown with the comparison, says in general terms that the expected values were refined.
- Not calibrated: relative delta (it moved away from those norms over whole recordings), eyes closed (4 adult recordings), the average reference, power from 30 Hz up, alpha peak, coherence, complexity and network measures. No norms under 18: there is no open cohort there to adjust.

## Impact
- Affected specs: `reference-comparison`
- Affected code: `lib/server/norms/calibration.ts`, `scripts/norms/fit-norms.ts`, `lib/patterns/{docs.ts,cohort-calibration.linked-ears.json}`, `lib/server/mcp/guidance.ts`
- Data: model `v6`, active in production from 2026-12-22 (rollback: `v5`). The calibration table comes from client recordings and is not in the repository.
- Held-out difference from the independent norms (person left out), seven bands: absolute power 0.65 to 0.39 SD, relative 0.68 to 0.43 SD.
- Costs: the healthy cohort no longer centres on 0 in eyes-open relative alpha (about 0.55 SD) and theta (about 0.43 SD).
