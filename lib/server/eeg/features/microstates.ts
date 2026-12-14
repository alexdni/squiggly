// EEG microstates: the scalp map at each moment is matched to one of a fixed set of template maps,
// and the time each template holds is summarised per class.
//
// Method (the usual one; Koenig et al. 2002, Michel & Koenig 2018):
//   1. the cleaned, average-referenced 10-20 channels are band-passed 2-20 Hz, zero-phase;
//   2. global field power (GFP) is the standard deviation across channels at each sample;
//   3. the map at each local GFP maximum is labelled with the template it correlates with most
//      strongly, ignoring polarity;
//   4. every other sample takes the label of its nearest GFP peak;
//   5. per class: mean duration, occurrences per second, share of time, explained variance.
//
// The templates are fixed (lib/microstate-templates.ts): maps clustered per recording make the
// numbers of two recordings incomparable and are much less repeatable (Khanna et al. 2014;
// Kleinert et al. 2023). Transition probabilities are left out: their retest reliability is poor.

import { eegFilterSections, sosFiltFilt } from '@/lib/dsp/zeroPhase';
import type { MicrostateFit } from '@/lib/analysis-results';
import { CHANNELS_10_20 } from '@/lib/eeg-labels';
import type { MicrostateTemplates } from '@/lib/microstate-templates';

export const MICROSTATE_BAND_HZ = [2, 20] as const;
/** Below this much usable data in a condition the numbers are too unsteady to show. */
export const MICROSTATE_MIN_SECONDS = 60;
/** Kept stretches shorter than this are not used. */
export const MICROSTATE_MIN_RUN_SEC = 2;
/** Dropped at each end of a kept stretch: the band-pass rings there from the data it adjoins. */
export const MICROSTATE_EDGE_SEC = 0.5;

export interface MicrostateSignal {
  /** channels in CHANNELS_10_20 order, band-passed, re-centred on their mean at each sample */
  data: Float64Array[];
  gfp: Float64Array;
  sampleRate: number;
  /** usable stretches as [first sample, one past the last] */
  runs: [number, number][];
}

export interface GfpPeaks {
  /** sample index of each peak, ascending */
  index: Int32Array;
  /** which run each peak belongs to */
  run: Int32Array;
}

/**
 * Band-pass and GFP over the stretches of one condition that the cleaning kept. `keep` is 1 for
 * usable samples (cleaning keep mask minus the analyst's marked artifacts). Returns null when a
 * 10-20 channel is missing: the templates are defined on all 19.
 */
export function microstateSignal(
  labels: string[],
  data: Float64Array[],
  sampleRate: number,
  keep: Uint8Array,
  segment: { start: number; end: number }
): MicrostateSignal | null {
  const rows = CHANNELS_10_20.map((ch) => labels.indexOf(ch));
  if (rows.some((i) => i < 0)) return null;
  const n = data[0].length;
  const sections = eegFilterSections(sampleRate, { highpassHz: MICROSTATE_BAND_HZ[0], lowpassHz: MICROSTATE_BAND_HZ[1] });
  const filtered = rows.map((i) => sosFiltFilt(sections, data[i], Math.round(1.5 * sampleRate)));
  const gfp = new Float64Array(n);
  const nCh = filtered.length;
  for (let t = 0; t < n; t++) {
    let mean = 0;
    for (let c = 0; c < nCh; c++) mean += filtered[c][t];
    mean /= nCh;
    let ss = 0;
    for (let c = 0; c < nCh; c++) {
      const v = (filtered[c][t] -= mean);
      ss += v * v;
    }
    gfp[t] = Math.sqrt(ss / nCh);
  }

  const first = Math.max(0, Math.round(segment.start * sampleRate));
  const last = Math.min(n, Math.round(segment.end * sampleRate));
  const minRun = Math.round(MICROSTATE_MIN_RUN_SEC * sampleRate);
  const edge = Math.round(MICROSTATE_EDGE_SEC * sampleRate);
  const runs: [number, number][] = [];
  let start = -1;
  for (let t = first; t <= last; t++) {
    const ok = t < last && keep[t] === 1;
    if (ok && start < 0) start = t;
    else if (!ok && start >= 0) {
      if (t - start >= minRun) runs.push([start + edge, t - edge]);
      start = -1;
    }
  }
  return { data: filtered, gfp, sampleRate, runs };
}

/** Local maxima of GFP inside each run. */
export function gfpPeaks(signal: MicrostateSignal): GfpPeaks {
  const { gfp, runs } = signal;
  const index: number[] = [];
  const run: number[] = [];
  runs.forEach(([a, b], r) => {
    for (let t = a + 1; t < b - 1; t++) {
      if (gfp[t] > gfp[t - 1] && gfp[t] >= gfp[t + 1]) {
        index.push(t);
        run.push(r);
      }
    }
  });
  return { index: Int32Array.from(index), run: Int32Array.from(run) };
}

function unit(map: readonly number[]): Float64Array {
  const n = map.length;
  let mean = 0;
  for (const v of map) mean += v;
  mean /= n;
  const out = Float64Array.from(map, (v) => v - mean);
  const norm = Math.hypot(...out) || 1;
  return out.map((v) => v / norm);
}

/**
 * Fit the templates to one condition. Null when there is too little usable data to fit
 * (`minSeconds`) or no GFP peak was found.
 */
export function fitMicrostates(
  signal: MicrostateSignal,
  templates: MicrostateTemplates,
  minSeconds = 0
): MicrostateFit | null {
  const { data, gfp, sampleRate, runs } = signal;
  const samples = runs.reduce((s, [a, b]) => s + (b - a), 0);
  const seconds = samples / sampleRate;
  if (!(samples > 0) || seconds < minSeconds) return null;
  const peaks = gfpPeaks(signal);
  if (peaks.index.length === 0) return null;

  const maps = templates.maps.map(unit);
  const k = maps.length;
  const nCh = data.length;
  // correlation of the (already centred) map at sample t with template j
  const corr = (t: number, j: number): number => {
    let dot = 0;
    const m = maps[j];
    for (let c = 0; c < nCh; c++) dot += data[c][t] * m[c];
    return gfp[t] > 0 ? dot / (gfp[t] * Math.sqrt(nCh)) : 0;
  };

  const peakLabel = new Int8Array(peaks.index.length);
  let fitSum = 0;
  for (let p = 0; p < peaks.index.length; p++) {
    let best = 0;
    let bestAbs = -1;
    for (let j = 0; j < k; j++) {
      const a = Math.abs(corr(peaks.index[p], j));
      if (a > bestAbs) {
        bestAbs = a;
        best = j;
      }
    }
    peakLabel[p] = best;
    fitSum += bestAbs;
  }

  const time = new Float64Array(k);
  const count = new Float64Array(k);
  const explained = new Float64Array(k);
  let totalVar = 0;
  let p = 0;
  runs.forEach(([a, b], r) => {
    const firstPeak = p;
    while (p < peaks.index.length && peaks.run[p] === r) p++;
    const lastPeak = p - 1;
    if (lastPeak < firstPeak) return; // a run with no peak contributes nothing
    let q = firstPeak;
    let prev = -1;
    for (let t = a; t < b; t++) {
      // nearest peak: move on once the next one is closer
      while (q < lastPeak && peaks.index[q + 1] - t < t - peaks.index[q]) q++;
      const label = peakLabel[q];
      time[label]++;
      if (label !== prev) {
        count[label]++;
        prev = label;
      }
      const g2 = gfp[t] * gfp[t];
      const c = corr(t, label);
      explained[label] += g2 * c * c;
      totalVar += g2;
    }
  });
  const used = time.reduce((s, v) => s + v, 0);
  if (!(used > 0)) return null;

  const classes: MicrostateFit['classes'] = {};
  templates.classes.forEach((name, j) => {
    classes[name] = {
      duration_ms: count[j] ? (1000 * time[j]) / count[j] / sampleRate : 0,
      occurrence_hz: (count[j] * sampleRate) / used,
      coverage: time[j] / used,
      gev: totalVar > 0 ? explained[j] / totalVar : 0,
    };
  });
  return {
    classes,
    gev_total: totalVar > 0 ? explained.reduce((s, v) => s + v, 0) / totalVar : 0,
    seconds: used / sampleRate,
    peaks_per_sec: (peaks.index.length * sampleRate) / used,
    mean_fit: fitSum / peaks.index.length,
  };
}
