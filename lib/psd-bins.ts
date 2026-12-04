// A power spectrum in 1 Hz bins, shared by the brain maps and the MCP server so both show the same
// numbers. Bin k covers [k, k+1) Hz for k = 1..45: the first is 1-2 Hz and the last holds 45 Hz
// itself (the analysis ceiling; nothing above it is used).

import type { PsdData } from '@/lib/analysis-results';
import { ANALYSIS_MAX_HZ } from '@/lib/constants';

/** Lower edge of each bin, Hz: 1, 2, ... 45. */
export const HZ_BINS: number[] = Array.from({ length: ANALYSIS_MAX_HZ }, (_, i) => i + 1);

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Which bin each frequency sample falls in (index into HZ_BINS), or -1 when outside 1-45 Hz. */
function binIndex(freqs: number[]): number[] {
  return freqs.map((hz) => (finite(hz) && hz >= 1 && hz <= ANALYSIS_MAX_HZ ? Math.min(Math.floor(hz), ANALYSIS_MAX_HZ) - 1 : -1));
}

/**
 * Mean spectral density (µV²/Hz) of the given spectra in each 1 Hz bin; null for a bin with no
 * samples. Several rows (the channels of a region) are pooled into one mean.
 */
export function binSpectra(freqs: number[], rows: number[][]): (number | null)[] {
  const sum = HZ_BINS.map(() => 0);
  const count = HZ_BINS.map(() => 0);
  const index = binIndex(freqs);
  for (const row of rows) {
    index.forEach((bin, k) => {
      if (bin < 0 || !finite(row?.[k])) return;
      sum[bin] += row[k];
      count[bin] += 1;
    });
  }
  return sum.map((s, i) => (count[i] ? s / count[i] : null));
}

/** Every channel's spectrum in 1 Hz bins (µV²/Hz). */
export function binChannels(psd: PsdData): Record<string, (number | null)[]> {
  const out: Record<string, (number | null)[]> = {};
  for (const [ch, row] of Object.entries(psd.channels ?? {})) {
    if (Array.isArray(row)) out[ch] = binSpectra(psd.freqs, [row]);
  }
  return out;
}

/**
 * Channel -> power in one bin, for a brain map. Absolute is the bin's mean density times its 1 Hz
 * width (µV²); relative is that as a fraction of the channel's 1-45 Hz total.
 */
export function binValues(binned: Record<string, (number | null)[]>, bin: number, mode: 'absolute' | 'relative'): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [ch, bins] of Object.entries(binned)) {
    const v = bins[bin];
    if (!finite(v)) continue;
    if (mode === 'absolute') {
      out[ch] = v;
      continue;
    }
    const total = bins.reduce<number>((t, b) => t + (finite(b) ? b : 0), 0);
    if (total > 0) out[ch] = v / total;
  }
  return out;
}
