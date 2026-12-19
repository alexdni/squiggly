// Calibration of the pattern layer against the reference cohort. A single z-score threshold does
// not control false positives: with thousands of features about 1 in 20 is beyond 2 SD by chance.
// So every pattern has a continuous score, the score is computed for every healthy recording of
// the cohort, and the firing threshold is the larger of the default and the cohort's 97.5th
// percentile. The share of the cohort each pattern still fires in is stored and shown with it.

import type { Condition } from '@/lib/analysis-results';
import { DEFAULT_THRESHOLDS, PATTERN_CONFIG } from './config';
import { evaluatePatterns, type PatternInput } from './detect';
import type { PatternCalibration, PatternId } from './types';

export type CohortCase = Pick<PatternInput, 'results' | 'features' | 'awake'>;

function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return NaN;
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function calibratePatterns(cases: CohortCase[]): PatternCalibration & { score_quantiles?: Record<string, number[]> } {
  const scores: Record<string, number[]> = {};
  const mass: Record<string, number[]> = {};
  for (const c of cases) {
    const e = evaluatePatterns(c);
    for (const [key, v] of Object.entries(e.scores)) if (v !== null && Number.isFinite(v)) (scores[key] ??= []).push(v);
    for (const [key, byFamily] of Object.entries(e.clusterMass)) {
      for (const [family, v] of Object.entries(byFamily ?? {})) (mass[`${key}.${family}`] ??= []).push(v);
    }
  }

  const sig = (v: number) => Number(v.toPrecision(4));
  const thresholds: Record<string, number> = {};
  for (const [key, fallback] of Object.entries(DEFAULT_THRESHOLDS)) {
    const sorted = (scores[key] ?? []).sort((a, b) => a - b);
    const cohort = sorted.length >= 40 ? quantile(sorted, PATTERN_CONFIG.cohortPercentile) : -Infinity;
    thresholds[key] = sig(Math.max(fallback, cohort));
  }
  const cluster_mass: PatternCalibration['cluster_mass'] = {};
  for (const [key, values] of Object.entries(mass)) {
    const [conds, family] = key.split('.') as [Condition | 'both', 'psdrel' | 'psd'];
    const sorted = values.sort((a, b) => a - b);
    if (sorted.length >= 40) (cluster_mass[conds] ??= {})[family] = Array.from({ length: 101 }, (_, i) => Number(quantile(sorted, i / 100).toFixed(1)));
  }

  // how the cohort's scores are spread, for the validation report
  const spread = Object.fromEntries(
    Object.entries(scores).map(([key, v]) => [key, [0.5, 0.9, 0.95, 0.975, 0.99].map((q) => sig(quantile(v, q)))])
  );

  // Second pass, with the thresholds in place: how often does each pattern still fire?
  const calibration: PatternCalibration = { n: cases.length, thresholds, fire_rates: {}, cluster_mass };
  const fired: Partial<Record<PatternId, number>> = {};
  const assessed: Partial<Record<PatternId, number>> = {};
  for (const c of cases) {
    const { block } = evaluatePatterns({ ...c, calibration });
    for (const id of new Set(block.assessed)) assessed[id] = (assessed[id] ?? 0) + 1;
    for (const id of new Set(block.fired.map((p) => p.id))) fired[id] = (fired[id] ?? 0) + 1;
  }
  for (const [id, n] of Object.entries(assessed) as [PatternId, number][]) {
    calibration.fire_rates[id] = Number(((fired[id] ?? 0) / n).toFixed(4));
  }
  return Object.defineProperty(calibration, 'score_quantiles', { value: spread, enumerable: false }) as PatternCalibration & { score_quantiles?: Record<string, number[]> };
}
