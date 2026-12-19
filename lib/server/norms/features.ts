// The numbers a recording is compared on, read out of `analyses.results` one condition at a time.
// The reference cohort and an uploaded recording both go through this function, so a key always
// means the same thing on both sides.
//
// Keys: abs.<band>.<ch> (µV²), rel.<band>.<ch> (fraction of 1-45 Hz), psd.<hz>.<ch> (µV²/Hz in
// the 1 Hz bin starting at <hz>), psdrel.<hz>.<ch> (that bin's share of the channel's total),
// iaf.<ch> (Hz), lzc.<ch>, tbr.<region>, atr.<region>, asym.<name> (the three stored asymmetries),
// asym.<band>.<left>-<right> and asympsd.<hz>.<left>-<right> (ln right − ln left of the absolute
// power, for each pair of mirror-image electrodes; negative = larger on the left), net.<band>.<metric>,
// coh.<band>.<chA>.<chB>, cohlap.<band>.<chA>.<chB> and cohle.<band>.<chA>.<chB> (magnitude-squared
// coherence on the average reference, the Laplacian and, for a linked-ears recording, linked ears; chA before chB in NORM_CHANNELS order), msdur.<class> (ms),
// msocc.<class> (per second) and mscov.<class> (share of time) for each microstate class.

import { BAND_NAMES, CONNECTIVITY_BAND_NAMES, type AnalysisResults, type Condition } from '@/lib/analysis-results';
import { CHANNELS_10_20 } from '@/lib/eeg-labels';
import { binChannels, HZ_BINS } from '@/lib/psd-bins';
import { COHERENCE_FAMILIES } from '@/lib/reference-comparison';
import { computeAsymmetry, computeBandRatios } from '@/lib/server/eeg/features/derived';
import { INTERHEMISPHERIC_PAIRS } from '@/lib/server/eeg/features/types';

export const NORM_CHANNELS: readonly string[] = CHANNELS_10_20;

const NETWORK_METRICS = ['global_efficiency', 'mean_clustering_coefficient', 'interhemispheric_connectivity'] as const;

type Results = Pick<AnalysisResults, 'band_power' | 'alpha_peak' | 'lzc' | 'connectivity' | 'psd' | 'microstates'> & {
  qc_report?: Pick<AnalysisResults['qc_report'], 'interpolated_channels'> | null;
  awake?: AnalysisResults['awake'];
};

/** Highest 1 Hz bin with a per-pair asymmetry feature: the slow and alpha range, where lateralized slowing shows. */
export const ASYM_PSD_MAX_HZ = 12;

/** `asym.<band>.<pair>` and `asympsd.<hz>.<pair>` name a pair as `<left>-<right>`. */
export const pairName = ([left, right]: readonly [string, string]) => `${left}-${right}`;

/** ln(right) − ln(left), the convention of the stored asymmetries; undefined without two positive powers. */
const lnRatio = (left: unknown, right: unknown) =>
  typeof left === 'number' && typeof right === 'number' && left > 0 && right > 0 ? Math.log(right) - Math.log(left) : undefined;

/**
 * The spectral features of the condition's awake epochs alone (`results.awake`), under the same
 * keys, for a condition that was partly drowsy. Empty when the analysis has none.
 */
export function awakeNormFeatures(results: Results, cond: Condition): Record<string, number> {
  const a = results.awake?.[cond];
  if (!a) return {};
  const none = { eo: null, ec: null };
  return normFeatures(
    {
      band_power: { ...none, [cond]: a.band_power },
      psd: { ...none, [cond]: a.psd },
      alpha_peak: { ...none, [cond]: a.alpha_peak },
      lzc: none,
      connectivity: none,
    },
    cond
  );
}

export function normFeatures(results: Results, cond: Condition): Record<string, number> {
  const out: Record<string, number> = {};
  const put = (key: string, v: unknown) => {
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = v;
  };

  const bp = results.band_power?.[cond];
  if (bp) {
    for (const ch of NORM_CHANNELS) {
      for (const band of BAND_NAMES) {
        put(`abs.${band}.${ch}`, bp[ch]?.[band]?.absolute);
        put(`rel.${band}.${ch}`, bp[ch]?.[band]?.relative);
      }
    }
    // Recomputed per condition: the stored ratios and asymmetry describe one condition only
    const ratios = computeBandRatios(bp);
    put('tbr.frontal', ratios.theta_beta_ratio.frontal_avg);
    put('tbr.central', ratios.theta_beta_ratio.central_avg);
    put('atr.occipital', ratios.alpha_theta_ratio.occipital_avg);
    put('atr.parietal', ratios.alpha_theta_ratio.parietal_avg);
    for (const [name, v] of Object.entries(computeAsymmetry(bp))) put(`asym.${name}`, v);
    for (const pair of INTERHEMISPHERIC_PAIRS) {
      for (const band of BAND_NAMES) put(`asym.${band}.${pairName(pair)}`, lnRatio(bp[pair[0]]?.[band]?.absolute, bp[pair[1]]?.[band]?.absolute));
    }
  }

  const psd = results.psd?.[cond];
  if (psd) {
    const binned = binChannels(psd);
    for (const ch of NORM_CHANNELS) {
      const bins = binned[ch];
      if (!bins) continue;
      const total = bins.reduce<number>((t, b) => t + (typeof b === 'number' && Number.isFinite(b) ? b : 0), 0);
      HZ_BINS.forEach((hz, i) => {
        put(`psd.${hz}.${ch}`, bins[i]);
        if (total > 0 && typeof bins[i] === 'number') put(`psdrel.${hz}.${ch}`, (bins[i] as number) / total);
      });
    }
    for (const pair of INTERHEMISPHERIC_PAIRS) {
      HZ_BINS.forEach((hz, i) => {
        if (hz <= ASYM_PSD_MAX_HZ) put(`asympsd.${hz}.${pairName(pair)}`, lnRatio(binned[pair[0]]?.[i], binned[pair[1]]?.[i]));
      });
    }
  }

  const peaks = results.alpha_peak?.[cond];
  const lzc = results.lzc?.[cond];
  for (const ch of NORM_CHANNELS) {
    // 0 Hz is how the pipeline reports "no alpha peak found"
    const f = peaks?.[ch]?.peak_frequency;
    if (f && f > 0) put(`iaf.${ch}`, f);
    put(`lzc.${ch}`, lzc?.[ch]?.normalized_lzc);
  }

  const net = results.connectivity?.[cond]?.network_metrics;
  if (net) {
    for (const band of CONNECTIVITY_BAND_NAMES) {
      for (const m of NETWORK_METRICS) put(`net.${band}.${m}`, net[band]?.[m]);
    }
  }

  // An interpolated channel is a mix of its neighbours, so its coherence with them reads near 1
  // whatever the brain did: those pairs are left out on both sides.
  const interpolated = new Set(results.qc_report?.interpolated_channels ?? []);
  const conn = results.connectivity?.[cond];
  for (const [family, coherence] of [
    [COHERENCE_FAMILIES.average, conn?.coherence],
    [COHERENCE_FAMILIES.laplacian, conn?.coherence_refs?.laplacian],
    [COHERENCE_FAMILIES.linked_ears, conn?.coherence_refs?.linked_ears],
  ] as const) {
    if (!coherence?.matrices) continue;
    for (const band of CONNECTIVITY_BAND_NAMES) {
      const m = coherence.matrices[band];
      if (!m?.matrix || !m.channels) continue;
      const at = new Map(m.channels.map((ch, i) => [ch, i]));
      NORM_CHANNELS.forEach((a, i) => {
        const ia = at.get(a);
        if (ia === undefined || interpolated.has(a)) return;
        for (const b of NORM_CHANNELS.slice(i + 1)) {
          const ib = at.get(b);
          if (ib !== undefined && !interpolated.has(b)) put(`${family}.${band}.${a}.${b}`, m.matrix[ia]?.[ib]);
        }
      });
    }
  }

  const ms = results.microstates?.[cond];
  if (ms && 'classes' in ms) {
    for (const [name, c] of Object.entries(ms.classes)) {
      put(`msdur.${name}`, c.duration_ms);
      put(`msocc.${name}`, c.occurrence_hz);
      put(`mscov.${name}`, c.coverage);
    }
  }
  return out;
}

/**
 * Why a recording cannot be compared with the cohort, or null when it can. `hasCohort` says
 * whether the model has a cohort on the reference the analysis was computed on.
 */
export function comparabilityIssue(results: Pick<AnalysisResults, 'qc_report' | 'reference' | 'band_power'>, cond: Condition, hasCohort = true): string | null {
  const bp = results.band_power?.[cond];
  if (!bp) return 'No data for this condition.';
  const labels = Object.keys(bp);
  if (labels.length !== NORM_CHANNELS.length || !NORM_CHANNELS.every((ch) => ch in bp)) {
    return 'The reference cohort was analysed on the 19 channels of the 10-20 system; this recording has a different set of channels.';
  }
  if (results.reference && results.reference.applied !== 'average' && (!hasCohort || results.reference.applied !== 'linked_ears')) {
    return results.reference.applied === 'linked_ears'
      ? 'The installed reference cohort has no linked-ears version. Re-analyze with the average reference to compare.'
      : 'The reference cohort exists on the average and linked-ears references. Re-analyze with one of them to compare.';
  }
  return null;
}
