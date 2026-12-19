// Vigilance staging of the eyes-closed condition from the posterior alpha rhythm, one state per
// kept epoch. Drowsiness changes every eyes-closed metric (alpha falls, theta rises, the alpha
// peak slows), so the pattern layer needs to know how much of the condition was awake.
//
// The staging follows the first steps of the wake-to-sleep transition as clinical EEG describes
// it: continuous posterior alpha (awake), alpha dropout (early drowsiness), then theta and delta
// taking over. It needs an alpha rhythm to follow: a person whose eyes-closed EEG never shows one
// (a low-voltage record, for example) is reported as not assessable, not as drowsy.

import type { VigilanceSummary } from '@/lib/analysis-results';
import { planSegments, welchInto } from '../dsp';
import { epochLength, type EpochSet } from './types';

export const VIGILANCE = {
  /** sites whose alpha is followed; any that are missing are left out */
  channels: ['O1', 'O2', 'P3', 'Pz', 'P4'],
  alphaHz: [8, 13] as const,
  /** theta and delta; the lowest bins are left out because slow drift lives there */
  slowHz: [1.5, 8] as const,
  /**
   * An epoch has alpha when its alpha power (mean power per Hz) is at least this multiple of its
   * own slow power: the alpha rhythm waxes and wanes in amplitude while awake, so the state is
   * read from what dominates the epoch, not from the alpha level alone ...
   */
  alphaOverSlow: 1,
  /** ... and at least this share of the recording's own alpha-to-slow ratio (its 75th percentile) ... */
  ratioRefPercentile: 0.75,
  ratioPresent: 0.33,
  /** ... and its alpha power has not collapsed against the recording's own level (90th percentile) */
  alphaRefPercentile: 0.9,
  alphaPresent: 0.15,
  /** without alpha, slow power this many times the awake level is the `slow` state */
  slowRise: 1.5,
  /** consecutive alpha epochs needed before the recording counts as having an alpha rhythm to follow */
  minAlphaEpochs: 5,
  /** drowsiness starts at the first stretch this long without an alpha epoch */
  onsetRunSec: 20,
  /** rejected epochs up to this long do not break such a stretch */
  bridgeSec: 4,
};

const quantile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)))];
const median = (v: number[]) => quantile([...v].sort((a, b) => a - b), 0.5);
const sig3 = (v: number) => (Number.isFinite(v) && v !== 0 ? Number(v.toPrecision(3)) : 0);

/**
 * `starts` are the start times (seconds from the start of the recording) of the set's epochs, and
 * `segmentStart` the start of the condition. Null when none of the posterior sites is present.
 */
export function computeVigilance(set: EpochSet, starts: number[], segmentStart: number): VigilanceSummary | null {
  const V = VIGILANCE;
  const idx = V.channels.map((ch) => set.channels.indexOf(ch)).filter((i) => i >= 0);
  const nTimes = epochLength(set);
  if (!idx.length || !set.epochs.length || starts.length !== set.epochs.length) return null;
  const epochSec = nTimes / set.sfreq;

  const plan = planSegments(nTimes, { fs: set.sfreq, nperseg: nTimes });
  const bins = (lo: number, hi: number) => plan.freqs.map((f, k) => (f >= lo && f <= hi ? k : -1)).filter((k) => k >= 0);
  const alphaBins = bins(V.alphaHz[0], V.alphaHz[1]);
  const slowBins = bins(V.slowHz[0], V.slowHz[1]);
  if (!alphaBins.length || !slowBins.length) return null;

  const tmp = new Float64Array(plan.nfreqs);
  const rawAlpha: number[] = [];
  const rawSlow: number[] = [];
  for (const epoch of set.epochs) {
    let a = 0;
    let s = 0;
    for (const c of idx) {
      welchInto(epoch[c], plan, tmp);
      for (const k of alphaBins) a += tmp[k] / alphaBins.length;
      for (const k of slowBins) s += tmp[k] / slowBins.length;
    }
    rawAlpha.push(a / idx.length);
    rawSlow.push(s / idx.length);
  }

  // median of three neighbouring epochs, so one odd epoch does not read as a change of state
  const smooth = (v: number[]) =>
    v.map((x, i) => {
      const near = [x];
      if (i > 0 && starts[i] - starts[i - 1] <= epochSec + V.bridgeSec) near.push(v[i - 1]);
      if (i < v.length - 1 && starts[i + 1] - starts[i] <= epochSec + V.bridgeSec) near.push(v[i + 1]);
      return near.length === 3 ? median(near) : x;
    });
  // twice: a five-epoch reach
  const alpha = smooth(smooth(rawAlpha));
  const slow = smooth(smooth(rawSlow));

  const alphaRef = quantile([...alpha].sort((a, b) => a - b), V.alphaRefPercentile);
  const ratio = alpha.map((a, i) => (slow[i] > 0 ? a / slow[i] : 0));
  const ratioRef = quantile([...ratio].sort((a, b) => a - b), V.ratioRefPercentile);
  const isAlpha = alpha.map((a, i) => ratio[i] >= Math.max(V.alphaOverSlow, V.ratioPresent * ratioRef) && a >= V.alphaPresent * alphaRef);
  const awakeSlow = slow.filter((_, i) => isAlpha[i]);
  const slowBase = median(awakeSlow.length >= V.minAlphaEpochs ? awakeSlow : slow);
  const states = alpha.map((_, i) => (isAlpha[i] ? 'A' : slow[i] >= V.slowRise * slowBase ? 'S' : 'L')).join('');

  const nAlpha = isAlpha.filter(Boolean).length;
  let longest = 0;
  for (let i = 0, run = 0; i < isAlpha.length; i++) {
    run = isAlpha[i] ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  const hasAlpha = longest >= V.minAlphaEpochs;

  let onset: number | null = null;
  let transitions = 0;
  let runStart = -1;
  for (let i = 0; i < states.length; i++) {
    if (i > 0 && (states[i] === 'A') !== (states[i - 1] === 'A')) transitions++;
    const contiguous = i > 0 && starts[i] - starts[i - 1] <= epochSec + V.bridgeSec;
    if (states[i] === 'A') {
      runStart = -1;
      continue;
    }
    if (runStart < 0 || !contiguous) runStart = i;
    if (onset === null && starts[i] + epochSec - starts[runStart] >= V.onsetRunSec) onset = starts[runStart] - segmentStart;
  }

  return {
    window_sec: epochSec,
    windows: states.length,
    has_alpha: hasAlpha,
    awake_fraction: hasAlpha ? Number((nAlpha / states.length).toFixed(3)) : null,
    drowsy_onset_s: hasAlpha && onset !== null ? Number(Math.max(0, onset).toFixed(1)) : null,
    transitions: hasAlpha ? transitions : 0,
    states,
    t: starts.map((s) => Number(s.toFixed(2))),
    alpha: alpha.map(sig3),
    slow: slow.map(sig3),
  };
}

/** Indices of the epochs staged as awake (alpha present). */
export function awakeEpochs(v: VigilanceSummary): number[] {
  const out: number[] = [];
  for (let i = 0; i < v.states.length; i++) if (v.states[i] === 'A') out.push(i);
  return out;
}
