# Change: Every computed metric reachable over MCP, and brain maps in 1 Hz bins

## Why
The MCP server sent assistants only part of what an analysis computes. Coherence was missing
entirely; network metrics lacked their per-channel and per-region values; alpha peak and
complexity were limited to the 19 standard sites and one value each; spectrograms, the detector
summaries (mu rhythm, normal variants, paroxysmal slowing, periodic artifacts) and several QC,
HRV and sLORETA fields were not sent. The band power maps showed frequency bands only.

## What Changes
- `get_analysis_detail` gains the sections `coherence`, `network`, `alpha_peak`, `complexity`,
  `psd_map`, `spectrogram` and `screens`, and a `reference` filter for coherence (average,
  linked_ears, laplacian).
- `connectivity` and `coherence` list every channel pair, 200 per page, and can be limited to the
  pairs touching one channel.
- `qc` adds the cleaning steps, the rejected epochs with their reasons and the rejected seconds
  per channel; `hrv` adds its channel, sample rate and notes; `sloreta` adds its context (voxel
  count, epoch length, bands, interpolated channels, time-lapse windows).
- The band power maps on the analysis page can switch between frequency bands and 1 Hz bins
  (1 to 45 Hz), from the stored per-channel PSD. `psd_map` sends the same numbers.
- Still not sent, by design: the cleaned-file link, storage paths, engine and kernel ids, the
  processing configuration, per-event evidence, file names and client details; and the per-voxel
  sLORETA volumes, which are far larger than a tool result.

## Impact
- Affected specs: `mcp-analysis-access`, `band-power-maps` (new).
- Affected code: `lib/server/mcp/detail.ts`, `lib/server/mcp/server.ts`, `lib/psd-bins.ts`,
  `components/visuals/TopomapGrid.tsx`, `components/AnalysisDetailsClient.tsx`.
- No schema change and no re-analysis needed: everything is read from results already stored.
  Analyses run before a metric existed answer that section with a short explanation.
