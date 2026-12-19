## Why
The reference cohort exists on the average reference only, so an analysis computed on linked ears gets no z-scores and no patterns: it is told to re-analyze on the average reference.

## What Changes
- A second cohort on linked ears, inside the same reference model (`references.linked_ears`, model `v5`): 692 eyes-closed and 662 eyes-open recordings, ages 18 to 70. The average-reference fits of `v4` are unchanged.
- Built from the three datasets that can be put on that reference: Dortmund and ds004148 re-referenced to the mean of the mastoid electrodes TP9 and TP10, ds004504 as recorded (A1 and A2). LEMON has no mastoid or ear electrode and is not part of it. A recording whose mastoid signal is more than 2.5 times the median scalp channel is left out (7 recordings).
- An analysis is compared with the cohort on the reference it was computed on, with that cohort's own age range, sources and pattern calibration. The comparison says which cohort was used.
- Linked-ears coherence gets z-scores (`cohle.*`) for analyses on linked ears.
- Microstates, detected events and the main coherence family are computed on the average reference whatever the analysis reference, as before.

## Impact
- Affected specs: `reference-comparison`
- Affected code: `scripts/norms/{convert19.py,run-cohort.ts,fit-norms.ts}`, `lib/server/norms/{model,features,comparison}.ts`, `lib/reference-comparison.ts`, `lib/server/mcp/{zscores,patterns,guidance}.ts`, `components/visuals/{CoherenceSection,ReferenceComparison}.tsx`, `lib/patterns/cohort-calibration.linked-ears.json`
- Data: model `v5` loaded in the production database, inactive until the numbers are reviewed; `v4` stays active.
- Limits: linked mastoids stand in for linked ears; the linked-ears cohort stops at age 70 (the average cohort at 80) and has 29 people over 60 from outside Dortmund.
