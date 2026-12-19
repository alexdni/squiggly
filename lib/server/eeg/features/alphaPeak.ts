import type { AlphaPeak } from '@/lib/analysis-results';
import { planSegments, welchInto } from '../dsp';
import { epochLength, type EpochSet } from './types';

export interface AlphaPeakOptions {
  /**
   * Reproduce the Python worker's channel mixing. compute_alpha_peak did
   * `data.reshape(n_channels, -1)` on an (epochs, channels, times) array, so "channel" i was
   * really the concatenation of flat (epoch, channel) rows i*E .. i*E+E-1, i.e. a mix of
   * several channels. The default (false) concatenates each channel's own epochs, which is what
   * the code intended. Kept for parity testing only.
   */
  legacyChannelMixing?: boolean;
  /**
   * 'python' is the estimator ported from the Python worker: the largest residual above a 3-40 Hz
   * line inside 8-12 Hz, wherever it falls. It answers 12.00 Hz for a peak above 12 Hz and for a
   * channel with no peak at all (the rising edge of the window), so it is kept for the parity
   * tests only. The default is `ALPHA_PEAK` below.
   */
  estimator?: 'peak' | 'python';
}

/**
 * The default estimator. The alpha peak is searched for over 7-14 Hz, since a slowed posterior
 * rhythm sits below 8 Hz and a fast one above 12. A channel has a peak only when the spectrum,
 * smoothed over 1 Hz, rises above the aperiodic background at a local maximum inside that range:
 * a spectrum that is still climbing at the edge of the range has its peak elsewhere.
 */
export const ALPHA_PEAK = {
  fmin: 7,
  fmax: 14,
  /** the background line is fitted outside the range a peak can be in */
  fitExclude: [6, 15] as const,
  smoothHz: 1,
  /** peak over background, log10: 0.15 is about 1.4 times the background */
  minRatioLog: 0.15,
  /** height above the higher of the two troughs either side, log10 */
  minProminenceLog: 0.06,
  /** how far past the range the troughs are looked for */
  marginHz: 1.5,
};

const NO_PEAK = { peak_frequency: 0.0, peak_power: 0.0 };

/**
 * Individual alpha frequency per channel after removing a 1/f fit.
 *  - epochs concatenated per channel, Welch with nperseg = max(min(10 s, total), 2 s), 50% overlap
 *  - least-squares line in log10-log10 space over 3-40 Hz (PSD + 1e-10), leaving out 6-15 Hz
 *  - the peak is the largest smoothed residual in 7-14 Hz that passes `ALPHA_PEAK`;
 *    peak_power is the unsmoothed PSD there
 *  - { 0, 0 } when the channel has no alpha peak
 */
export function computeAlphaPeak(set: EpochSet, opts: AlphaPeakOptions = {}): AlphaPeak {
  const nTimes = epochLength(set);
  const nEp = set.epochs.length;
  const nCh = set.channels.length;
  const total = nEp * nTimes;
  const python = opts.estimator === 'python';

  let nperseg = Math.min(Math.trunc(set.sfreq / 0.1), total);
  nperseg = Math.max(nperseg, Math.trunc(2 * set.sfreq));
  // Python passed noverlap = nperseg // 2 explicitly, which made scipy raise when the recording
  // was shorter than 2 s. Clamp first instead so short inputs still produce a result.
  nperseg = Math.min(nperseg, total);
  const plan = planSegments(total, { fs: set.sfreq, nperseg, noverlap: Math.floor(nperseg / 2) });
  const freqs = plan.freqs;

  const fitIdx: number[] = [];
  const alphaIdx: number[] = [];
  for (let k = 0; k < freqs.length; k++) {
    const inFit = freqs[k] >= 3 && freqs[k] <= 40;
    if (inFit && (python || freqs[k] < ALPHA_PEAK.fitExclude[0] || freqs[k] > ALPHA_PEAK.fitExclude[1])) fitIdx.push(k);
    if (freqs[k] >= 8 && freqs[k] <= 12) alphaIdx.push(k);
  }
  const logFit = fitIdx.map((k) => Math.log10(freqs[k]));

  const concat = new Float64Array(total);
  const psd = new Float64Array(plan.nfreqs);
  const out: AlphaPeak = {};

  for (let c = 0; c < nCh; c++) {
    if (opts.legacyChannelMixing) {
      for (let j = 0; j < nEp; j++) {
        const flat = c * nEp + j;
        concat.set(set.epochs[Math.floor(flat / nCh)][flat % nCh], j * nTimes);
      }
    } else {
      for (let e = 0; e < nEp; e++) concat.set(set.epochs[e][c], e * nTimes);
    }
    welchInto(concat, plan, psd);

    const ch = set.channels[c];
    const fit = fitLine(
      logFit,
      fitIdx.map((k) => Math.log10(psd[k] + 1e-10))
    );
    if (!fit) {
      out[ch] = { ...NO_PEAK };
      continue;
    }
    if (!python) {
      out[ch] = findPeak(freqs, psd, fit);
      continue;
    }
    if (alphaIdx.length === 0) {
      out[ch] = { ...NO_PEAK };
      continue;
    }
    let best = -1;
    let bestVal = -Infinity;
    let anyPositive = false;
    for (let i = 0; i < alphaIdx.length; i++) {
      const k = alphaIdx[i];
      const background = 10 ** (fit.slope * Math.log10(freqs[k]) + fit.intercept);
      const residual = psd[k] - background;
      if (residual > 0) anyPositive = true;
      if (residual > bestVal) {
        bestVal = residual;
        best = i;
      }
    }
    if (!anyPositive) {
      out[ch] = { ...NO_PEAK };
      continue;
    }
    out[ch] = { peak_frequency: freqs[alphaIdx[best]], peak_power: psd[alphaIdx[best]] };
  }
  return out;
}

/** The alpha peak of one spectrum by the `ALPHA_PEAK` rules, or the no-peak value. */
export function findPeak(
  freqs: ArrayLike<number>,
  psd: ArrayLike<number>,
  fit: { slope: number; intercept: number }
): { peak_frequency: number; peak_power: number } {
  const P = ALPHA_PEAK;
  const df = freqs[1] - freqs[0];
  if (!(df > 0)) return { ...NO_PEAK };
  const half = Math.max(0, Math.floor(P.smoothHz / df / 2));
  // smoothed log10 residual over the search range and a margin either side
  const lo = P.fmin - P.marginHz;
  const hi = P.fmax + P.marginHz;
  const ks: number[] = [];
  const res: number[] = [];
  for (let k = 0; k < freqs.length; k++) {
    if (freqs[k] < lo || freqs[k] > hi) continue;
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, k - half); j <= Math.min(freqs.length - 1, k + half); j++) {
      sum += psd[j];
      n++;
    }
    ks.push(k);
    res.push(Math.log10(sum / n + 1e-10) - (fit.slope * Math.log10(freqs[k]) + fit.intercept));
  }
  let best = -1;
  for (let i = 0; i < ks.length; i++) {
    const f = freqs[ks[i]];
    if (f < P.fmin || f > P.fmax) continue;
    if (best < 0 || res[i] > res[best]) best = i;
  }
  if (best < 0 || res[best] < P.minRatioLog) return { ...NO_PEAK };
  // a local maximum: the residual falls away on both sides, the margin included
  if (best === 0 || best === ks.length - 1 || res[best - 1] > res[best] || res[best + 1] > res[best]) return { ...NO_PEAK };
  let leftMin = res[best];
  for (let i = best; i >= 0; i--) leftMin = Math.min(leftMin, res[i]);
  let rightMin = res[best];
  for (let i = best; i < ks.length; i++) rightMin = Math.min(rightMin, res[i]);
  if (res[best] - Math.max(leftMin, rightMin) < P.minProminenceLog) return { ...NO_PEAK };
  const k = ks[best];
  return { peak_frequency: Math.round(freqs[k] * 100) / 100, peak_power: psd[k] };
}

/** Ordinary least squares y = slope*x + intercept (numpy.polyfit deg=1); null if degenerate. */
function fitLine(x: number[], y: number[]): { slope: number; intercept: number } | null {
  const n = x.length;
  if (n < 2) return null;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += x[i];
    my += y[i];
  }
  mx /= n;
  my /= n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (x[i] - mx) * (x[i] - mx);
    sxy += (x[i] - mx) * (y[i] - my);
  }
  if (!(sxx > 0) || !Number.isFinite(sxy)) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx };
}
