// Microstates for the reference cohort. The stored cohort results hold features, not the cleaned
// signal, so each recording is cleaned again exactly as run-cohort.ts cleans it (same engine, same
// defaults, so the same signal) and only the microstate step runs on it.
//
//   node scripts/norms/build.mjs
//   node .norms/run-microstates.mjs peaks <manifest.jsonl> <outDir> [shard/of]
//       the map at every GFP peak (<id>.<cond>.maps.f32 + .json), for deriving templates
//   node .norms/run-microstates.mjs fit <manifest.jsonl> <outDir> [shard/of]
//       the app's microstate result per recording and condition (<id>.<cond>.json), for the model

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  buildPipelineConfig,
  cleanWithProfile,
  eventInputsFor,
  keptSampleMask,
  resolvePreprocessing,
} from '@/lib/server/eeg/pipeline';
import { loadRecording } from '@/lib/server/eeg/io/loadRecording';
import { fitMicrostates, gfpPeaks, microstateSignal } from '@/lib/server/eeg/features/microstates';
import { MICROSTATE_TEMPLATES } from '@/lib/microstate-templates';
import type { Condition } from '@/lib/analysis-results';

interface ManifestRow {
  id: string;
  file: string;
  line_freq: 50 | 60;
  segments: Partial<Record<Condition, [number, number][]>>;
  error?: string;
}

type Mode = 'peaks' | 'fit';
const TIMEOUT_MS = 4 * 60 * 1000;

function run(mode: Mode, row: ManifestRow, cond: Condition, out: string): string {
  const blocks = row.segments[cond]!;
  const segment = { start: blocks[0][0], end: blocks[blocks.length - 1][1] };
  const eeg = loadRecording(new Uint8Array(readFileSync(row.file)), 'edf');
  const cfg = resolvePreprocessing({ line_freq: row.line_freq });
  const { cleaned, profile } = cleanWithProfile(eeg, cfg, (c) => buildPipelineConfig(c, eeg.sampleRate), eventInputsFor(eeg));
  const fs = cleaned.result.recording.sampleRate;
  const keep = keptSampleMask(cleaned.result, cleaned.result.recording.nSamples);
  for (let i = 1; i < blocks.length; i++) {
    keep.fill(0, Math.max(0, Math.floor(blocks[i - 1][1] * fs)), Math.min(keep.length, Math.ceil(blocks[i][0] * fs)));
  }
  const signal = microstateSignal(cleaned.labels, cleaned.data, fs, keep, segment);
  if (!signal) {
    writeFileSync(out, JSON.stringify({ skipped: 'a 10-20 channel is missing', labels: cleaned.labels }));
    return 'skipped (channel missing)';
  }
  if (mode === 'fit') {
    const result = fitMicrostates(signal, MICROSTATE_TEMPLATES);
    writeFileSync(out, JSON.stringify(result ?? { skipped: 'no usable data' }));
    return `seconds=${result?.seconds.toFixed(0) ?? 0}`;
  }
  const peaks = gfpPeaks(signal);
  const nCh = signal.data.length;
  const maps = new Float32Array(peaks.index.length * nCh);
  for (let p = 0; p < peaks.index.length; p++) {
    for (let c = 0; c < nCh; c++) maps[p * nCh + c] = signal.data[c][peaks.index[p]];
  }
  writeFileSync(out.replace(/\.json$/, '.maps.f32'), Buffer.from(maps.buffer));
  writeFileSync(
    out,
    JSON.stringify({ fs, profile, runs: signal.runs, peak_index: Array.from(peaks.index), peak_run: Array.from(peaks.run) })
  );
  return `peaks=${peaks.index.length} runs=${signal.runs.length} profile=${profile}`;
}

if (process.argv[2] === '--one') {
  const { mode, row, cond, out } = JSON.parse(process.argv[3]) as { mode: Mode; row: ManifestRow; cond: Condition; out: string };
  console.log(run(mode, row, cond, out));
} else {
  const [mode, manifestPath, outDir, shard = '0/1'] = process.argv.slice(2) as [Mode, string, string, string?];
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
      const out = path.join(outDir, `${row.id}.${cond}.json`);
      const errOut = path.join(outDir, `${row.id}.${cond}.error.txt`);
      if (existsSync(out) || existsSync(errOut)) continue;
      const t0 = Date.now();
      const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--one', JSON.stringify({ mode, row, cond, out })], {
        encoding: 'utf8',
        timeout: TIMEOUT_MS,
        maxBuffer: 16 * 1024 * 1024,
      });
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      if (child.status === 0) {
        console.log(`${row.id} ${cond} ok ${secs}s ${child.stdout.trim()}`);
      } else {
        const why = child.error ? `timed out after ${secs}s` : (child.stderr ?? '').split('\n').slice(0, 12).join('\n');
        writeFileSync(errOut, why);
        console.log(`${row.id} ${cond} FAILED ${why.split('\n')[0]}`);
      }
    }
  }
}
