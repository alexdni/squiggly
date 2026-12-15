## Why
AI assistants connected over MCP could read microstates but not the reference-cohort z-scores, and the interpretation guidance told them the results carry no normative scores. The z-scores (band power, 1 Hz spectra, coherence, microstates and the other measures) were on the analysis page only.

## What Changes
- `get_analysis_detail` gets a `zscores` section: an overview per measure, or every feature of one measure sorted by distance from the cohort, with `measure`, `age`, `condition`, `band`, `channel` and `page` filters.
- The age stored on the recording is used for the comparison but is not returned; a caller may pass an age instead.
- The interpretation guidance explains how to use the z-scores and their limits (amplifier dependence, chance findings, provided as is).

## Impact
- Affected specs: mcp-analysis-access
- Affected code: `lib/server/mcp/zscores.ts` (new), `lib/server/mcp/server.ts`, `lib/server/mcp/data.ts`, `lib/server/mcp/detail.ts`, `lib/server/mcp/guidance.ts`
- No change to the reference model, the database or the analysis page.
