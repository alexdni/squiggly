## 1. Fit
- [x] 1.1 Leave ds004504 out of the linked-ears cohort
- [x] 1.2 `applyCalibration` with tests; `--calibration` in `fit-norms.mjs`
- [x] 1.3 Model `v6` built; average-reference fits identical to `v5`
- [x] 1.4 Checked through the app's comparison code with each person left out of their own calibration
- [x] 1.5 Relative delta taken out of the calibration table and `v6` rebuilt; no other fit changed

## 2. Rollout
- [x] 2.1 General note on the update with linked-ears comparisons
- [x] 2.2 Linked-ears pattern calibration, docs page and MCP guidance follow `v6`
- [x] 2.3 `v6` loaded and activated in production (rollback: reactivate `v5`)
