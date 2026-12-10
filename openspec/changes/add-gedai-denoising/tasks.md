## 1. Engine (biofeedback-core, branch feature/gedai)
- [x] 1.1 Adapt the GEDAI v1.9 engine and channel matching from GEDAIviewer (MIT) as `src/gedai`
- [x] 1.2 Ship the leadfield template under `assets/gedai`; `parseGedaiAssets`, `gedaiDenoise`
- [x] 1.3 `gedai` stage and profile in the artifact pipeline; ENOVA in the QC report
- [x] 1.4 Model-fit guard (`gedai.maxMedianEnova`)
- [x] 1.5 Tests on GEDAIviewer's demo recording; parity with the upstream engine; cross-check against the Python package
- [x] 1.6 Publish 0.35.0-beta.0, then 0.35.0-beta.1 with the output high-pass (dist-tag `experimental`)

## 2. Squiggly pipeline
- [x] 2.1 `gedai` profile and `gedai_strength` setting; default profile
- [x] 2.2 Load the assets from the core package on the server
- [x] 2.3 Fall back to ASR + ICA with a warning (too few channels, model-fit guard)
- [x] 2.4 `qc_report.gedai`; TheraQ cleaning uses the same profile
- [x] 2.5 Settings form (profile, strength) and QC summary
- [x] 2.6 MCP quality and cleaning blocks report GEDAI
- [x] 2.7 Tests
- [x] 2.8 Pin the published core version; local production build and client-bundle check pass
- [ ] 2.9 Verify the Vercel preview build and one real analysis there

## 3. EEG Viewer mode
- [x] 3.1 Full-window layout, opened from the card or `?view=eeg`
- [x] 3.2 Overlay, denoised, noise and original views
- [x] 3.3 Keyboard, wheel and overview-strip navigation
- [x] 3.4 Tests for the pure helpers; checked in a browser on the demo recording
- [ ] 3.5 Check on the Vercel preview with a real analysed recording
