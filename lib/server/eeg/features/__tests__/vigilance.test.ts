import { describe, it, expect } from 'vitest';
import { computeAlphaPeak } from '../alphaPeak';
import type { EpochSet } from '../types';
import { awakeEpochs, computeVigilance } from '../vigilance';

const FS = 128;
const EPOCH = 2 * FS;

/** Deterministic noise with a 1/f-like spectrum (white noise through a leaky integrator). */
function noise(seed: number) {
  let s = seed >>> 0;
  let y = 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    y = 0.95 * y + (s / 2 ** 32 - 0.5);
    return y * 4;
  };
}

/** Epochs of background noise plus one rhythm per epoch: `rhythm(e)` gives its frequency and amplitude. */
function epochs(n: number, channels: string[], rhythm: (epoch: number) => { hz: number; amp: number }): EpochSet {
  const gens = channels.map((_, c) => noise(c + 1));
  const out: Float64Array[][] = [];
  for (let e = 0; e < n; e++) {
    const { hz, amp } = rhythm(e);
    out.push(
      channels.map((_, c) => {
        const x = new Float64Array(EPOCH);
        for (let i = 0; i < EPOCH; i++) x[i] = gens[c]() + amp * Math.sin((2 * Math.PI * hz * (e * EPOCH + i)) / FS);
        return x;
      })
    );
  }
  return { sfreq: FS, channels, epochs: out };
}

const starts = (n: number, from = 0) => Array.from({ length: n }, (_, i) => from + i * 2);

describe('alpha peak', () => {
  const peakAt = (hz: number, amp = 6) => computeAlphaPeak(epochs(60, ['O1'], () => ({ hz, amp }))).O1.peak_frequency;

  it('finds a peak above 12 Hz and one below 8 Hz where they are', () => {
    expect(peakAt(12.4)).toBeCloseTo(12.4, 0);
    expect(peakAt(7.6)).toBeCloseTo(7.6, 0);
    expect(peakAt(10)).toBeCloseTo(10, 0);
  });

  it('reports no peak for a spectrum without one, where the old estimator answered a band edge', () => {
    const flat = epochs(60, ['O1'], () => ({ hz: 10, amp: 0 }));
    expect(computeAlphaPeak(flat).O1).toEqual({ peak_frequency: 0, peak_power: 0 });
    // a rhythm outside the alpha range is not an alpha peak
    expect(peakAt(18)).toBe(0);
    expect(peakAt(4.5)).toBe(0);
  });
});

describe('vigilance staging', () => {
  const posterior = ['O1', 'O2', 'Pz'];

  it('stages a recording that stays awake as awake', () => {
    const v = computeVigilance(epochs(60, posterior, () => ({ hz: 10, amp: 6 })), starts(60, 100), 100)!;
    expect(v).toMatchObject({ has_alpha: true, awake_fraction: 1, drowsy_onset_s: null, transitions: 0, windows: 60, window_sec: 2 });
    expect(v.states).toBe('A'.repeat(60));
  });

  it('finds the onset of drowsiness: alpha dropout, then theta taking over', () => {
    // 60 s of alpha, 20 s with neither, then theta
    const set = epochs(90, posterior, (e) => (e < 30 ? { hz: 10, amp: 6 } : e < 40 ? { hz: 10, amp: 0 } : { hz: 5, amp: 8 }));
    const v = computeVigilance(set, starts(90, 300), 300)!;
    expect(v.has_alpha).toBe(true);
    expect(v.drowsy_onset_s).toBeGreaterThanOrEqual(56);
    expect(v.drowsy_onset_s).toBeLessThanOrEqual(64);
    expect(v.awake_fraction).toBeCloseTo(1 / 3, 1);
    expect(v.states.slice(0, 28)).toBe('A'.repeat(28));
    expect(v.states.slice(32, 38)).toBe('L'.repeat(6));
    expect(v.states.slice(44)).toBe('S'.repeat(46));
    expect(awakeEpochs(v).length).toBe(Math.round(v.awake_fraction! * 90));
  });

  it('does not call a recording without an alpha rhythm drowsy', () => {
    const v = computeVigilance(epochs(60, posterior, () => ({ hz: 10, amp: 0 })), starts(60), 0)!;
    expect(v).toMatchObject({ has_alpha: false, awake_fraction: null, drowsy_onset_s: null, transitions: 0 });
  });

  it('a short lapse is not an onset, and rejected epochs do not break a long one', () => {
    const lapse = epochs(60, posterior, (e) => (e >= 20 && e < 26 ? { hz: 5, amp: 8 } : { hz: 10, amp: 6 }));
    expect(computeVigilance(lapse, starts(60), 0)!.drowsy_onset_s).toBeNull();
    // a gap of one rejected epoch in the middle of 30 s without alpha
    const set = epochs(45, posterior, (e) => (e < 30 ? { hz: 10, amp: 6 } : { hz: 5, amp: 8 }));
    const t = starts(45).map((s, i) => (i >= 37 ? s + 2 : s));
    expect(computeVigilance(set, t, 0)!.drowsy_onset_s).toBeCloseTo(60, -1);
  });

  it('needs the posterior sites', () => {
    expect(computeVigilance(epochs(10, ['Fp1', 'Fz'], () => ({ hz: 10, amp: 6 })), starts(10), 0)).toBeNull();
  });
});
