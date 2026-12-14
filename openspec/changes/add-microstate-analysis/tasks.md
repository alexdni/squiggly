## 1. Feasibility check
- [x] 1.1 Microstate computation (`lib/server/eeg/features/microstates.ts`) with unit tests
- [x] 1.2 GFP-peak maps for every cohort recording (`run-microstates.ts peaks`)
- [x] 1.3 Templates, retest and split-half reliability, data length, age, site, alpha overlap, Alzheimer's contrast (`microstate_check.py`)

## 2. Analysis
- [x] 2.1 Template set in `lib/microstate-templates.ts`
- [x] 2.2 Microstate step in `runAnalysis`; result types; condition relabelling
- [x] 2.3 Pipeline test

## 3. Reference model
- [x] 3.1 `msdur`, `msocc`, `mscov` features and their scales
- [x] 3.2 Cohort fit (`run-microstates.ts fit`), model v3 fitted and validated
- [x] 3.3 Model v3 loaded and activated (v2 kept inactive)

## 4. App
- [x] 4.1 Microstates section on the analysis page, with z-scores from the comparison
- [x] 4.2 MCP detail section and guidance
- [x] 4.3 Component, norms and MCP tests
- [x] 4.4 Section checked in a browser with cohort recordings and model v3 scores (a temporary preview page, since removed)
- [ ] 4.5 Checked on a signed-in analysis after re-analysing a recording on the preview deployment

## Later
- [ ] 5.1 Microstates in the two-analysis comparison view and in MCP trends
- [ ] 5.2 Re-tune or drop eyes-open z-scores if users' repeat sessions confirm the low repeatability
