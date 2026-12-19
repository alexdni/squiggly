// Runs reference-cohort recordings (19-channel EDFs from convert19.py) through the same analysis
// the app runs on an upload, with the default preprocessing, one condition per run. Writes one
// gzipped results JSON per recording and condition.
//
//   node scripts/norms/build.mjs && node .norms/run-cohort.mjs <manifest.jsonl> <outDir> [shard/of] [linked_ears]
//
// With `linked_ears` the recordings (from convert19.py --le) are declared as recorded on linked
// ears and analysed on that reference, as an upload on linked ears is: the detectors, microstates
// and the main coherence family still run on the average reference inside the pipeline.
//
// A recording whose condition is split into blocks (LEMON alternates eyes open and closed) is
// analysed over the span of those blocks with the stretches between them marked as artifact, so
// the cleaning still sees the continuous recording.
//
// Each recording runs in its own process with a time limit: the analysis is synchronous, and a
// recording the cleaning cannot get through would otherwise hold up its whole shard.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runAnalysis } from '@/lib/server/eeg/pipeline';
import { engineId } from '@/lib/server/eeg/jobRunner';
import type { Condition } from '@/lib/analysis-results';

interface ManifestRow {
  id: string;
  file: string;
  line_freq: 50 | 60;
  segments: Partial<Record<Condition, [number, number][]>>;
  error?: string;
}

type CohortReference = 'average' | 'linked_ears';

const TIMEOUT_MS = 4 * 60 * 1000;

function analyse(row: ManifestRow, cond: Condition, out: string, reference: CohortReference): string {
  const blocks = row.segments[cond]!;
  const start = blocks[0][0];
  const end = blocks[blocks.length - 1][1];
  const gaps = blocks.slice(1).map((b, i) => ({ start: blocks[i][1], end: b[0] }));
  const { results } = runAnalysis(
    {
      bytes: new Uint8Array(readFileSync(row.file)),
      format: 'edf',
      segments: { [cond]: { start, end } },
      preprocessing: reference === 'linked_ears' ? { line_freq: row.line_freq, recorded_reference: 'LE', reference: 'linked_ears' } : { line_freq: row.line_freq },
      manualArtifacts: gaps,
      engine: engineId(),
    },
    (stage) => process.stderr.write(`stage ${stage}\n`)
  );
  if ((results.reference?.applied ?? 'average') !== reference) throw new Error(`analysed on ${results.reference?.applied}, not ${reference}`);
  const r = results as Record<string, unknown>;
  delete r.spectrograms;
  // Only the slowing events are kept: the pattern calibration counts them per side
  r.events = (results.events ?? []).filter((e) => e.category === 'slowing');
  delete r.rejected_epochs;
  delete (results.qc_report as Record<string, unknown>).timeline;
  writeFileSync(out, gzipSync(JSON.stringify(results)));
  return `epochs=${cond === 'eo' ? results.qc_report.final_epochs_eo : results.qc_report.final_epochs_ec} profile=${results.qc_report.profile}`;
}

if (process.argv[2] === '--one') {
  const { row, cond, out, reference } = JSON.parse(process.argv[3]) as { row: ManifestRow; cond: Condition; out: string; reference: CohortReference };
  console.log(analyse(row, cond, out, reference));
} else {
  const [manifestPath, outDir, shard = '0/1', referenceArg = 'average'] = process.argv.slice(2);
  const reference: CohortReference = referenceArg === 'linked_ears' ? 'linked_ears' : 'average';
  const [k, n] = shard.split('/').map(Number);
  mkdirSync(outDir, { recursive: true });
  const rows = readFileSync(manifestPath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as ManifestRow)
    .filter((r) => !r.error)
    .sort((a, b) => a.id.localeCompare(b.id))
    .filter((_, i) => i % n === k);

  for (const row of rows) {
    for (const cond of ['eo', 'ec'] as Condition[]) {
      if (!row.segments[cond]?.length) continue;
      const out = path.join(outDir, `${row.id}.${cond}.json.gz`);
      const errOut = path.join(outDir, `${row.id}.${cond}.error.txt`);
      if (existsSync(out) || existsSync(errOut)) continue;
      const t0 = Date.now();
      const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--one', JSON.stringify({ row, cond, out, reference })], {
        encoding: 'utf8',
        timeout: TIMEOUT_MS,
        maxBuffer: 16 * 1024 * 1024,
      });
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      if (child.status === 0) {
        console.log(`${row.id} ${cond} ok ${secs}s ${child.stdout.trim()}`);
      } else {
        const lastStage = (child.stderr ?? '').match(/stage (\w+)\n(?![\s\S]*stage )/)?.[1] ?? 'unknown';
        const why = child.error ? `timed out after ${secs}s in stage "${lastStage}"` : (child.stderr ?? '').split('\n').filter((l) => !l.startsWith('stage ')).slice(0, 12).join('\n');
        writeFileSync(errOut, why);
        console.log(`${row.id} ${cond} FAILED ${why.split('\n')[0]}`);
      }
    }
  }
}
