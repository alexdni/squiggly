import { describe, it, expect } from 'vitest';
import { HZ_BINS, binChannels, binSpectra, binValues } from '../psd-bins';

// 0.5 Hz steps from 0 to 50 Hz; density equals the frequency, so bin means are easy to predict
const freqs = Array.from({ length: 101 }, (_, i) => i * 0.5);
const ramp = freqs.map((hz) => hz);

describe('1 Hz PSD bins', () => {
  it('has 45 bins from 1 Hz', () => {
    expect(HZ_BINS).toHaveLength(45);
    expect(HZ_BINS[0]).toBe(1);
    expect(HZ_BINS[44]).toBe(45);
  });

  it('averages the samples in [k, k+1), with 45 Hz itself in the last bin and nothing outside 1-45', () => {
    const bins = binSpectra(freqs, [ramp]);
    expect(bins[0]).toBe(1.25); // 1.0 and 1.5
    expect(bins[9]).toBe(10.25); // 10.0 and 10.5
    expect(bins[44]).toBe(45); // 45.0 only; 45.5 and above are unused
    expect(bins.every((b) => b !== null)).toBe(true);
  });

  it('pools several rows and skips non-finite samples', () => {
    const other = ramp.map((v) => v * 3);
    expect(binSpectra(freqs, [ramp, other])[0]).toBe(2.5);
    const holed = [...ramp];
    holed[2] = NaN; // 1.0 Hz
    expect(binSpectra(freqs, [holed])[0]).toBe(1.5);
  });

  it('gives null for a bin with no samples', () => {
    expect(binSpectra([0, 2, 4], [[1, 1, 1]])[0]).toBeNull();
    expect(binSpectra([0, 2, 4], [[1, 1, 1]])[1]).toBe(1);
  });

  it('maps a bin across channels, absolute or as a fraction of the 1-45 Hz total', () => {
    const binned = binChannels({ freqs, channels: { Fz: ramp, Pz: ramp.map((v) => v * 2) } });
    expect(binValues(binned, 9, 'absolute')).toEqual({ Fz: 10.25, Pz: 20.5 });
    const rel = binValues(binned, 9, 'relative');
    expect(rel.Fz).toBeCloseTo(rel.Pz, 12); // scaling a channel does not change its shares
    const all = HZ_BINS.map((_, i) => binValues(binned, i, 'relative').Fz).reduce((a, b) => a + b, 0);
    expect(all).toBeCloseTo(1, 10);
  });
});
