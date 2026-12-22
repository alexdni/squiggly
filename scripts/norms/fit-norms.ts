// Fits the reference-cohort model from the per-recording results written by run-cohort.ts.
//
//   node scripts/norms/build.mjs && node .norms/fit-norms.mjs <dataDir> <version> [resultsDir]
//
// <dataDir> holds edf19/<dataset>.manifest.jsonl and <resultsDir>/<dataset>/<id>.<cond>.json.gz
// (resultsDir defaults to `results`).
// Writes <dataDir>/model/{model.json, recordings.jsonl, validation.json}.
//
// Per feature and condition, on the feature's model scale:
//   y = site intercept + b1·a + b2·a²          (a = centred, scaled age)
// fitted by least squares, refitted once without residuals beyond 4 robust SDs. The cohort mean is
// the random-effects mean of the site intercepts, and the SD used for z-scores is
// sqrt(within-site² + between-site²).
//
// With --reference=linked_ears --manifests=edf19-le the cohort on linked ears (convert19.py --le,
// run-cohort.mjs ... linked_ears) is fitted the same way and added to the model already in
// <dataDir>/model as `references.linked_ears`, under the new version: the average-reference fits
// are kept as they are. A recording whose mastoid signal is far larger than the scalp channels is
// left out, since the reference is in every channel, and so is a whole dataset listed in
// LINKED_EARS_LEFT_OUT.
//
// --calibration=<file> (a NormCalibration, see lib/server/norms/calibration.ts) moves the expected
// values of one condition towards an outside set of norms, on top of the fits. Without it the
// model is the open cohort alone.
//
// The pattern layer is then calibrated on the same recordings (lib/patterns/calibrate.ts): the
// model carries its thresholds and the share of the cohort each pattern fires in.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import type { AnalysisResults, Condition, MicrostateFit } from '@/lib/analysis-results';
import { MICROSTATE_TEMPLATE_ID } from '@/lib/microstate-templates';
import { MICROSTATE_MIN_SECONDS } from '@/lib/server/eeg/features/microstates';
import { awakeNormFeatures, normFeatures, NORM_CHANNELS } from '@/lib/server/norms/features';
import { applyCalibration, type NormCalibration } from '@/lib/server/norms/calibration';
import { AGE_CENTER, AGE_SCALE, compare, expectedAt, forward, type FeatureFit, type NormDataset, type NormModel } from '@/lib/server/norms/model';
import { calibratePatterns, type CohortCase } from '@/lib/patterns/calibrate';
import { PATTERN_CONFIG } from '@/lib/patterns/config';
import type { ComparedFeature } from '@/lib/reference-comparison';
import { DEFAULT_PREPROCESSING_CONFIG } from '@/lib/constants';

const [dataDir, version = 'v1', resultsDir = 'results'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const flag = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const reference = flag('reference') === 'linked_ears' ? 'linked_ears' : 'average';
const manifestsDir = flag('manifests') ?? 'edf19';
const calibrationPath = flag('calibration');
const calibration = calibrationPath ? (JSON.parse(readFileSync(calibrationPath, 'utf8')) as NormCalibration) : null;
if (calibration && calibration.reference !== reference) throw new Error(`the calibration is for ${calibration.reference}, not ${reference}`);
/** A mastoid this many times the median scalp channel (1-40 Hz), or the two differing by as much, is a bad reference. */
const MASTOID_MAX = 2.5;
const LINKED_EARS_NOTE =
  'cohort recordings with mastoid electrodes were re-referenced to the mean of TP9 and TP10 (linked mastoids, which stand in for linked ears). Datasets without mastoid electrodes are not part of it.';
/** Its ear channels carry slow noise that linking spreads to every channel: about 25 times the
 *  delta power of the other datasets, where on the average reference it matches them. Total power
 *  and so every relative measure goes with it. */
const LINKED_EARS_LEFT_OUT: Record<string, string> = { ds004504: 'slow noise on the ear electrodes' };
const LINKED_EARS_FILES: Record<string, string> = {
  ds004148: ' For the linked-ears cohort: re-referenced to the mean of TP9 and TP10.',
  ds005385: ' For the linked-ears cohort: re-referenced to the mean of TP9 and TP10.',
};
const MIN_EPOCHS = 30; // 60 s of clean 2 s epochs
const AGE_MIN = 18;
const AGE_MAX = 80;

const DATASETS: Record<string, Omit<NormDataset, 'n' | 'age_min' | 'age_max'>> = {
  lemon: {
    id: 'lemon',
    name: 'MPI Leipzig Mind-Brain-Body (LEMON)',
    license: 'CC BY 4.0 (as listed by the WorldChangers catalog)',
    citation: 'Babayan A, Erbey M, Kumral D, et al. A mind-brain-body dataset of MRI, EEG, cognition, emotion, and peripheral physiology in young and old adults. Sci Data 6, 180308 (2019).',
    url: 'https://ftp2.gwdg.de/pub/misc/MPI-Leipzig_Mind-Brain-Body-LEMON/',
    paper_url: 'https://doi.org/10.1038/sdata.2018.308',
    files: 'Raw resting-state EEG of each participant (EEG_Raw_BIDS_ID/<id>/RSEEG/*.vhdr, .vmrk, .eeg; 62 channels, 16 one-minute blocks alternating eyes closed and eyes open), read from the INDI mirror of the dataset, with age group, sex and screening interview from the participants table.',
  },
  ds004148: {
    id: 'ds004148',
    name: 'A test-retest resting and cognitive state EEG dataset (OpenNeuro ds004148)',
    license: 'CC0',
    citation: 'Wang Y, Duan W, Dong D, Ding L, Lei X. A test-retest resting, and cognitive state EEG dataset during multiple subject-driven states. Sci Data 9, 566 (2022).',
    url: 'https://openneuro.org/datasets/ds004148',
    paper_url: 'https://doi.org/10.1038/s41597-022-01607-9',
    files: 'Session 1 eyes-open and eyes-closed recordings (sub-*/ses-session1/eeg/*_task-eyesopen_eeg and *_task-eyesclosed_eeg, BrainVision, 64 channels), with participants.tsv.',
  },
  ds004504: {
    id: 'ds004504',
    name: "A dataset of EEG recordings from Alzheimer's disease, frontotemporal dementia and healthy subjects (OpenNeuro ds004504)",
    license: 'CC0',
    citation: "Miltiadous A, Tzimourta KD, Afrantou T, et al. A dataset of scalp EEG recordings of Alzheimer's disease, frontotemporal dementia and healthy subjects from routine EEG. Data 8(6), 95 (2023).",
    url: 'https://openneuro.org/datasets/ds004504',
    paper_url: 'https://doi.org/10.3390/data8060095',
    files: 'Unprocessed eyes-closed recordings of the healthy control group only (sub-*/eeg/*_task-eyesclosed_eeg.set, 19 channels), with participants.tsv. The dataset\'s own preprocessed derivatives are not used.',
  },
  ds005385: {
    id: 'ds005385',
    name: 'Dortmund Vital Study resting-state EEG (OpenNeuro ds005385)',
    license: 'CC0',
    citation: 'Getzmann S, Gajewski PD, Schneider D, Wascher E. Resting-state EEG data before and after cognitive activity across the adult lifespan and a 5-year follow-up. Sci Data 11, 988 (2024).',
    url: 'https://openneuro.org/datasets/ds005385',
    paper_url: 'https://doi.org/10.1038/s41597-024-03797-w',
    files: 'First-session eyes-open and eyes-closed recordings made before the cognitive tasks (sub-*/ses-1/eeg/*_task-EyesOpen_acq-pre_eeg.edf and *_task-EyesClosed_acq-pre_eeg.edf, 64 channels), with participants.tsv.',
  },
};

interface ManifestRow {
  id: string; dataset: string; subject: string; session: string | null; error?: string;
  mastoid?: { tp9: number; tp10: number; difference: number };
  age: number; age_low: number; age_high: number; sex: string | null; group: string; note: string;
  recorded_reference: string; duration: number; clipped: number;
  segments: Partial<Record<Condition, [number, number][]>>;
}

export interface CohortRecording {
  id: string; dataset: string; subject: string; session: string; condition: Condition;
  cohort_group: string; age: number; age_low: number; age_high: number; sex: string | null; note: string;
  recorded_reference: string; epochs: number; rejection_rate: number; profile: string; bad_channels: string[];
  in_norm: boolean; exclusion: string | null; features: Record<string, number>;
}

const round = (v: number) => Number(v.toPrecision(5));

// ---- load ----
const recordings: CohortRecording[] = [];
/** What the pattern calibration reads of each recording besides its features; not written out. */
const patternContext = new Map<string, { results: AnalysisResults; awake: Record<string, number> }>();
let engine = 'unknown';
for (const ds of Object.keys(DATASETS)) {
  const manifest = path.join(dataDir, manifestsDir, `${ds}.manifest.jsonl`);
  if (!existsSync(manifest)) continue;
  for (const line of readFileSync(manifest, 'utf8').split('\n').filter(Boolean)) {
    const row = JSON.parse(line) as ManifestRow;
    if (row.error) continue;
    for (const cond of ['eo', 'ec'] as Condition[]) {
      if (!row.segments[cond]?.length) continue;
      const file = path.join(dataDir, resultsDir, ds, `${row.id}.${cond}.json.gz`);
      if (!existsSync(file)) continue;
      const results = JSON.parse(gunzipSync(readFileSync(file)).toString('utf8')) as AnalysisResults;
      engine = results.processing_metadata?.engine ?? engine;
      // Microstates were added after the cohort was analysed; run-microstates.ts writes them beside
      // the results from the same cleaning, and they are read here as part of the results.
      const msFile = path.join(dataDir, 'microstates', 'fit', ds, `${row.id}.${cond}.json`);
      if (!results.microstates?.[cond] && existsSync(msFile)) {
        const ms = JSON.parse(readFileSync(msFile, 'utf8')) as MicrostateFit | { skipped: string };
        if ('classes' in ms && ms.seconds >= MICROSTATE_MIN_SECONDS) {
          results.microstates = { ...results.microstates, [cond]: { ...ms, templates: MICROSTATE_TEMPLATE_ID } };
        }
      }
      const qc = results.qc_report;
      const epochs = cond === 'eo' ? qc.final_epochs_eo : qc.final_epochs_ec;
      // 'ses-session1-eo' → 'session1'; the condition suffix only told the two files apart
      const session = (row.session ?? '').replace(/-(eo|ec)$/, '').replace(/^ses-/, '') || '1';
      const firstSession = session === '1' || session === 'session1';
      const diagnosed = ds === 'lemon' && !['', 'none'].includes(row.note.trim().toLowerCase());
      const exclusion =
        row.group !== 'control' ? `clinical group: ${row.group}`
        : diagnosed ? `screening interview: ${row.note.trim()}`
        : !firstSession ? 'repeat session'
        : row.mastoid && Math.max(row.mastoid.tp9, row.mastoid.tp10, row.mastoid.difference) > MASTOID_MAX ? 'noisy mastoid electrode'
        : reference === 'linked_ears' && LINKED_EARS_LEFT_OUT[ds] ? LINKED_EARS_LEFT_OUT[ds]
        : epochs < MIN_EPOCHS ? `only ${epochs} clean epochs`
        : row.age < AGE_MIN || row.age > AGE_MAX + 5 ? 'age outside the modelled range'
        : null;
      const features = Object.fromEntries(Object.entries(normFeatures(results, cond)).map(([k, v]) => [k, round(v)]));
      // the coherence matrices are the bulk of a result and the calibration reads them as features
      const { connectivity: _connectivity, psd: _psd, ...light } = results;
      patternContext.set(`${row.id.replace(/-(eo|ec)$/, '')}.${cond}`, { results: light as AnalysisResults, awake: awakeNormFeatures(results, cond) });
      recordings.push({
        id: `${row.id.replace(/-(eo|ec)$/, '')}.${cond}`, dataset: ds, subject: row.subject, session, condition: cond,
        cohort_group: row.group, age: row.age, age_low: row.age_low, age_high: row.age_high, sex: row.sex || null, note: row.note,
        recorded_reference: row.recorded_reference, epochs, rejection_rate: qc.artifact_rejection_rate,
        profile: String(qc.profile ?? ''), bad_channels: qc.bad_channels ?? [],
        in_norm: exclusion === null, exclusion, features,
      });
    }
  }
}
console.log(`loaded ${recordings.length} recording-conditions, engine ${engine}`);

// ---- fit ----
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

interface Point { y: number; a: number; site: number }

function ols(points: Point[], nSites: number): { coef: number[]; resid: number[] } | null {
  const p = nSites + 2;
  const XtX = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const Xty = new Array<number>(p).fill(0);
  const rowOf = (pt: Point) => {
    const x = new Array<number>(p).fill(0);
    x[pt.site] = 1; x[nSites] = pt.a; x[nSites + 1] = pt.a * pt.a;
    return x;
  };
  for (const pt of points) {
    const x = rowOf(pt);
    for (let i = 0; i < p; i++) { Xty[i] += x[i] * pt.y; for (let j = 0; j < p; j++) XtX[i][j] += x[i] * x[j]; }
  }
  const coef = solve(XtX, Xty);
  if (!coef) return null;
  return { coef, resid: points.map((pt) => pt.y - rowOf(pt).reduce((s, v, i) => s + v * coef[i], 0)) };
}

const median = (v: number[]) => { const s = [...v].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const robustSd = (r: number[]) => { const m = median(r); return 1.4826 * median(r.map((x) => Math.abs(x - m))); };

function fitFeature(points: Point[], nSites: number): FeatureFit | null {
  const sitesPresent = new Set(points.map((p) => p.site));
  if (points.length < 40 || sitesPresent.size < 2) return null;
  // sites with no data for this feature get no column
  const remap = [...sitesPresent].sort((x, y) => x - y);
  let pts = points.map((p) => ({ ...p, site: remap.indexOf(p.site) }));
  let fit = ols(pts, remap.length);
  if (!fit) return null;
  const s0 = robustSd(fit.resid);
  if (s0 > 0) {
    pts = pts.filter((_, i) => Math.abs(fit!.resid[i]) <= 4 * s0);
    fit = ols(pts, remap.length);
    if (!fit) return null;
  }
  const k = remap.length;
  const sdWithin = robustSd(fit.resid);
  if (!(sdWithin > 0)) return null;
  const nS = remap.map((_, s) => pts.filter((p) => p.site === s).length);
  const alpha = fit.coef.slice(0, k);
  // DerSimonian-Laird between-site variance of the intercepts
  const w = nS.map((n) => n / (sdWithin * sdWithin));
  const sw = w.reduce((x, y) => x + y, 0);
  const mw = alpha.reduce((s, x, i) => s + w[i] * x, 0) / sw;
  const Q = alpha.reduce((s, x, i) => s + w[i] * (x - mw) ** 2, 0);
  const tau2 = Math.max(0, (Q - (k - 1)) / (sw - w.reduce((s, x) => s + x * x, 0) / sw));
  const wr = nS.map((n) => 1 / ((sdWithin * sdWithin) / n + tau2));
  const b0 = alpha.reduce((s, x, i) => s + wr[i] * x, 0) / wr.reduce((x, y) => x + y, 0);
  const sdSite = Math.sqrt(tau2);
  return [b0, fit.coef[k], fit.coef[k + 1], Math.sqrt(sdWithin * sdWithin + tau2), sdWithin, sdSite, pts.length].map((v) => Number(v.toPrecision(6))) as FeatureFit;
}

const siteIds = Object.keys(DATASETS);
function pointsFor(rows: CohortRecording[], key: string): Point[] {
  const out: Point[] = [];
  for (const r of rows) {
    const v = r.features[key];
    const y = v === undefined ? null : forward(key, v);
    if (y !== null) out.push({ y, a: (r.age - AGE_CENTER) / AGE_SCALE, site: siteIds.indexOf(r.dataset) });
  }
  return out;
}
function fitAll(rows: CohortRecording[]): Record<string, FeatureFit> {
  const keys = new Set<string>();
  for (const r of rows) for (const k of Object.keys(r.features)) keys.add(k);
  const out: Record<string, FeatureFit> = {};
  for (const key of [...keys].sort()) {
    const f = fitFeature(pointsFor(rows, key), siteIds.length);
    if (f) out[key] = f;
  }
  return out;
}

const model: NormModel = {
  version,
  created_at: new Date().toISOString(),
  engine,
  preprocessing: {
    high_pass_hz: DEFAULT_PREPROCESSING_CONFIG.high_pass_hz,
    low_pass_hz: DEFAULT_PREPROCESSING_CONFIG.low_pass_hz,
    epoch_duration: DEFAULT_PREPROCESSING_CONFIG.epoch_duration,
    reference: 'average',
    channels: [...NORM_CHANNELS],
  },
  age_min: AGE_MIN,
  age_max: AGE_MAX,
  datasets: [],
  conditions: {},
};

const family = (key: string) => key.slice(0, key.indexOf('.'));
const zOf = (fits: Record<string, FeatureFit>, r: CohortRecording, key: string): number | null => {
  const f = fits[key]; const v = r.features[key];
  const y = f && v !== undefined ? forward(key, v) : null;
  return y === null ? null : (y - expectedAt(f, r.age)) / f[3];
};
const validation: Record<string, unknown> = {};

for (const cond of ['eo', 'ec'] as Condition[]) {
  const rows = recordings.filter((r) => r.condition === cond && r.in_norm);
  if (rows.length < 40) continue;
  const features = fitAll(rows);
  model.conditions[cond] = { n: rows.length, features };

  // how the cohort scores against its own model, by feature family
  const byFamily: Record<string, { n: number; beyond: number; siteShare: number[] }> = {};
  for (const [key, f] of Object.entries(features)) {
    const fam = (byFamily[family(key)] ??= { n: 0, beyond: 0, siteShare: [] });
    fam.siteShare.push((f[5] * f[5]) / (f[3] * f[3]));
    for (const r of rows) {
      const z = zOf(features, r, key);
      if (z === null) continue;
      fam.n++; if (Math.abs(z) > 1.96) fam.beyond++;
    }
  }
  // leave one site out: fit on the others, score the held-out site
  const loso: Record<string, Record<string, { mean_z: number; sd_z: number; n: number }>> = {};
  for (const site of siteIds) {
    const held = rows.filter((r) => r.dataset === site);
    const rest = rows.filter((r) => r.dataset !== site);
    if (held.length < 10 || new Set(rest.map((r) => r.dataset)).size < 2) continue;
    const fits = fitAll(rest);
    const acc: Record<string, number[]> = {};
    for (const key of Object.keys(fits)) {
      const zs = held.map((r) => zOf(fits, r, key)).filter((z): z is number => z !== null);
      if (zs.length < 10) continue;
      // one mean z per feature, so a family is summarised by how far its features sit from 0
      (acc[family(key) + ':mean'] ??= []).push(zs.reduce((s, z) => s + z, 0) / zs.length);
      const m = zs.reduce((s, z) => s + z, 0) / zs.length;
      (acc[family(key) + ':sd'] ??= []).push(Math.sqrt(zs.reduce((s, z) => s + (z - m) ** 2, 0) / zs.length));
    }
    loso[site] = {};
    for (const fam of new Set(Object.keys(acc).map((k) => k.split(':')[0]))) {
      loso[site][fam] = { mean_z: Number(median(acc[fam + ':mean']).toFixed(2)), sd_z: Number(median(acc[fam + ':sd']).toFixed(2)), n: held.length };
    }
  }
  validation[cond] = {
    n: rows.length,
    by_dataset: Object.fromEntries(siteIds.map((s) => [s, rows.filter((r) => r.dataset === s).length])),
    families: Object.fromEntries(Object.entries(byFamily).map(([k, v]) => [k, {
      share_beyond_1_96: Number((v.beyond / v.n).toFixed(4)),
      median_site_variance_share: Number(median(v.siteShare).toFixed(3)),
    }])),
    leave_one_site_out: loso,
  };
}

// test-retest in the dataset recorded three times: correlation between sessions 1 and 2
const retest: Record<string, Record<string, number>> = {};
for (const cond of ['eo', 'ec'] as Condition[]) {
  const s1 = new Map(recordings.filter((r) => r.dataset === 'ds004148' && r.condition === cond && r.session === 'session1').map((r) => [r.subject, r]));
  const s2 = recordings.filter((r) => r.dataset === 'ds004148' && r.condition === cond && r.session === 'session2' && s1.has(r.subject));
  if (s2.length < 20) continue;
  const acc: Record<string, number[]> = {};
  for (const key of Object.keys(model.conditions[cond]?.features ?? {})) {
    const xs: number[] = []; const ys: number[] = [];
    for (const r of s2) {
      const a = forward(key, s1.get(r.subject)!.features[key] ?? NaN); const b = forward(key, r.features[key] ?? NaN);
      if (a !== null && b !== null) { xs.push(a); ys.push(b); }
    }
    if (xs.length < 20) continue;
    const mx = xs.reduce((s, v) => s + v, 0) / xs.length; const my = ys.reduce((s, v) => s + v, 0) / ys.length;
    const sxy = xs.reduce((s, v, i) => s + (v - mx) * (ys[i] - my), 0);
    const sxx = xs.reduce((s, v) => s + (v - mx) ** 2, 0); const syy = ys.reduce((s, v) => s + (v - my) ** 2, 0);
    if (sxx > 0 && syy > 0) (acc[family(key)] ??= []).push(sxy / Math.sqrt(sxx * syy));
  }
  retest[cond] = Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, Number(median(v).toFixed(2))]));
}
validation.test_retest_r = retest;

model.datasets = siteIds
  .map((id) => {
    const rows = recordings.filter((r) => r.dataset === id && r.in_norm);
    const ages = rows.flatMap((r) => [r.age_low, r.age_high]);
    return {
      ...DATASETS[id],
      n: { eo: rows.filter((r) => r.condition === 'eo').length, ec: rows.filter((r) => r.condition === 'ec').length },
      age_min: Math.min(...ages), age_max: Math.max(...ages),
    };
  })
  .filter((d) => (d.n.eo ?? 0) + (d.n.ec ?? 0) > 0);

// ---- calibration to outside norms ----
// After the validation above, which describes the cohort against its own fits.
if (calibration) {
  const c = model.conditions[calibration.condition];
  if (!c || c.n !== calibration.base_n) throw new Error(`the calibration was worked out against ${calibration.base_n} ${calibration.condition} recordings, this cohort has ${c?.n ?? 0}`);
  const ages = recordings.filter((r) => r.in_norm).map((r) => r.age);
  c.features = applyCalibration(c.features, calibration, Math.max(AGE_MIN, Math.min(...ages)), Math.min(AGE_MAX, Math.max(...ages)));
  const { shifts: _shifts, ...about } = calibration;
  validation.calibration = about;
}
/** Shown with every comparison on this cohort. General on purpose; the details are in `validation`. */
const calibrationNote = calibration
  ? ` Updated in ${version}: the expected values were refined, in part against an independent set of norms, which improves accuracy in certain frequency bands and channels.`
  : '';

// ---- pattern calibration ----
// One case per person and session: an upload has both conditions in one analysis, so the two
// conditions of a cohort session are put together the same way.
const cases = new Map<string, CohortCase>();
for (const r of recordings.filter((x) => x.in_norm)) {
  const fits = model.conditions[r.condition]?.features;
  const ctx = patternContext.get(r.id);
  if (!fits || !ctx) continue;
  const scored = (values: Record<string, number>) => {
    const out: Record<string, ComparedFeature> = {};
    for (const [key, value] of Object.entries(values)) {
      const c = fits[key] && compare(key, fits[key], value, r.age);
      if (c) out[key] = [c.value, Number(c.z.toFixed(2)), c.p5, c.p50, c.p95];
    }
    return out;
  };
  const c = r.condition;
  const kase = cases.get(`${r.dataset}|${r.subject}|${r.session}`) ?? {
    results: { band_power: { eo: null, ec: null }, events: [], vigilance: {}, awake: {}, segments: {}, qc_report: { interpolated_channels: [] } } as unknown as CohortCase['results'],
    features: {},
    awake: {},
  };
  const res = kase.results as AnalysisResults;
  res.band_power[c] = ctx.results.band_power[c];
  res.events!.push(...(ctx.results.events ?? []));
  if (ctx.results.vigilance?.[c]) res.vigilance![c] = ctx.results.vigilance[c];
  if (ctx.results.awake?.[c]) res.awake![c] = ctx.results.awake[c];
  if (ctx.results.segments?.[c]) res.segments![c] = ctx.results.segments[c];
  res.qc_report.interpolated_channels = [...new Set([...(res.qc_report.interpolated_channels ?? []), ...(ctx.results.qc_report.interpolated_channels ?? [])])];
  res.event_detection ??= ctx.results.event_detection;
  kase.features[c] = scored(r.features);
  if (Object.keys(ctx.awake).length) kase.awake![c] = scored(ctx.awake);
  cases.set(`${r.dataset}|${r.subject}|${r.session}`, kase);
}
model.patterns = calibratePatterns([...cases.values()]);
validation.patterns = {
  cases: cases.size,
  thresholds: model.patterns.thresholds,
  fire_rates: model.patterns.fire_rates,
  // 50th, 90th, 95th, 97.5th and 99th percentile of each score over the cohort
  score_quantiles: (model.patterns as { score_quantiles?: unknown }).score_quantiles,
};
const tooOften = Object.entries(model.patterns.fire_rates).filter(([, rate]) => rate > PATTERN_CONFIG.maxCohortFireRate);
if (tooOften.length) console.warn(`PATTERNS FIRING IN MORE THAN ${PATTERN_CONFIG.maxCohortFireRate * 100}% OF THE COHORT: ${JSON.stringify(tooOften)}`);

const exclusions: Record<string, number> = {};
for (const r of recordings) if (r.exclusion) exclusions[r.exclusion.replace(/:.*/, '').replace(/only \d+/, 'too few')] = (exclusions[r.exclusion.replace(/:.*/, '').replace(/only \d+/, 'too few')] ?? 0) + 1;
validation.exclusions = exclusions;
validation.profiles = Object.fromEntries(['gedai', 'full'].map((p) => [p, recordings.filter((r) => r.in_norm && r.profile === p).length]));

const outDir = path.join(dataDir, 'model');
mkdirSync(outDir, { recursive: true });
const calibrationFile = reference === 'average' ? 'pattern-calibration.json' : `pattern-calibration.${reference}.json`;
if (reference === 'average') {
  writeFileSync(path.join(outDir, 'model.json'), JSON.stringify(model));
  writeFileSync(path.join(outDir, 'recordings.jsonl'), recordings.map((r) => JSON.stringify(r)).join('\n') + '\n');
  writeFileSync(path.join(outDir, 'validation.json'), JSON.stringify(validation, null, 1));
} else {
  // Added to the model already there: its own fits stay as they are
  const base = JSON.parse(readFileSync(path.join(outDir, 'model.json'), 'utf8')) as NormModel;
  const ages = recordings.filter((r) => r.in_norm).map((r) => r.age).sort((a, b) => a - b);
  // the modelled range ends where the cohort thins out: its 1st and 99th percentile of age
  const at = (q: number) => ages[Math.min(ages.length - 1, Math.floor(q * ages.length))];
  base.version = version;
  base.created_at = model.created_at;
  base.references = {
    ...base.references,
    [reference]: {
      note: LINKED_EARS_NOTE + calibrationNote,
      age_min: Math.max(AGE_MIN, Math.floor(at(0.01))),
      age_max: Math.min(AGE_MAX, Math.ceil(at(0.99))),
      datasets: model.datasets.map((d) => ({ ...d, files: (d.files ?? '') + (LINKED_EARS_FILES[d.id] ?? '') })),
      conditions: model.conditions,
      patterns: model.patterns,
    },
  };
  writeFileSync(path.join(outDir, 'model.json'), JSON.stringify(base));
  const suffix = `.${reference}`;
  const kept = readFileSync(path.join(outDir, 'recordings.jsonl'), 'utf8').split('\n').filter((l) => l && !(JSON.parse(l) as { id: string }).id.endsWith(suffix));
  writeFileSync(path.join(outDir, 'recordings.jsonl'), [...kept, ...recordings.map((r) => JSON.stringify({ ...r, id: r.id + suffix }))].join('\n') + '\n');
  const all = JSON.parse(readFileSync(path.join(outDir, 'validation.json'), 'utf8')) as Record<string, unknown>;
  writeFileSync(path.join(outDir, 'validation.json'), JSON.stringify({ ...all, [reference]: validation }, null, 1));
  console.log(`${reference}: ages ${base.references[reference]!.age_min} to ${base.references[reference]!.age_max} (cohort ${ages[0]} to ${ages[ages.length - 1]})`);
}
writeFileSync(path.join(outDir, calibrationFile), JSON.stringify({ model: version, ...model.patterns, score_quantiles: (model.patterns as { score_quantiles?: unknown }).score_quantiles }, null, 1));
for (const cond of ['eo', 'ec'] as Condition[]) {
  const c = model.conditions[cond];
  if (c) console.log(`${cond}: n=${c.n}, ${Object.keys(c.features).length} features`);
}
console.log(JSON.stringify(validation, null, 1));
