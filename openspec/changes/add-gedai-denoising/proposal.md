# Change: GEDAI denoising as the default cleaning method, and a full-window EEG Viewer mode

## Why
Cleaning today is ASR plus ICA with a heuristic component classifier. GEDAI (Generalized
Eigenvalue De-Artifacting Instrument, https://github.com/neurotuning/gedai) removes eye, muscle
and movement artifacts by comparing the recording with what a brain source looks like at the
scalp, without component picking. On the genuine 19-channel recordings tried locally it kept
posterior alpha, reduced frontal eye artifact and rejected fewer epochs than ASR + ICA.

The EEG viewer is a card inside the analysis page: about 28 px per channel, with the page's
other content above and below. Reviewing traces needs the whole window.

## What Changes
- **`gedai` cleaning profile**, the new default: channel QC, filter, GEDAI, adaptive epoch
  rejection. It runs in `@divergentneuro/biofeedback-core` (0.35.0-beta.1, experimental), adapted
  from the MIT-licensed GEDAIviewer engine (GEDAI v1.9). Strength is selectable: mild, balanced
  (default), strong.
- **Fallback to ASR + ICA, with a warning**, when GEDAI does not suit the recording: fewer than 4
  EEG channels, or its model-fit guard trips (it would remove a median of more than 40% of the
  signal per second).
- **QC report** says which method ran and how much it removed (ENOVA: removed variance over
  input variance), per second and per channel.
- The existing profiles stay selectable. Analyses already stored are unchanged until re-run.
- **EEG Viewer mode**: a full-window workspace for the traces, opened from the viewer card or by
  `?view=eeg`. Four views (overlay, denoised, noise, original), a channel drawer, keyboard and
  wheel controls, and an overview strip of the whole recording.

## Impact
- Affected specs: `artifact-cleaning`, `eeg-viewer`
- Affected code: `lib/server/eeg/pipeline.ts`, `lib/server/eeg/gedaiAssets.ts`,
  `lib/server/eeg/theraqJob.ts`, `lib/constants.ts`, `components/analysis-settings.ts`,
  `components/AnalysisDetailsClient.tsx`, `components/eeg-viewer/*`, `lib/server/mcp/*`
- Dependency: `@divergentneuro/biofeedback-core` 0.34.0-beta.3 → 0.35.0-beta.1. The package grows
  by about 6 MB of leadfield assets, read from `node_modules` at run time on the server only.
- Licensing: the GEDAI algorithm is patent pending and its reference implementation is
  non-commercial; Squiggly's use is non-commercial. See the core package's `docs/gedai.md`.
- **Behaviour change**: new and re-run analyses use GEDAI unless another profile is chosen, so
  their numbers can differ from an earlier ASR + ICA run of the same recording.

## Open questions
- The 40% model-fit limit comes from the 102 analysable 19-channel recordings in storage: the
  score has no natural gap, and the alpha GEDAI takes from already-clean EEG passes 1 dB at the
  median above it. About half of those recordings fall back to ASR + ICA at this limit. The mild
  strength has not been evaluated as an alternative.
- The "strong" preset is markedly more aggressive in GEDAI v1.9 than in the Python package and can
  remove brain signal; it is offered with that warning.
