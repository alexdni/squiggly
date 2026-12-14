// A recording's analysis results set against the reference model at one age: what
// GET /api/analyses/[id]/reference returns.

import type { AnalysisResults, Condition } from '@/lib/analysis-results';
import { COHERENCE_TYPICAL_MIN_EPOCHS, type ComparedFeature, type ReferenceComparisonResponse } from '@/lib/reference-comparison';
import { comparabilityIssue, normFeatures } from './features';
import { compare, expectedAt, Z_P95, type NormModel } from './model';

const sig = (v: number) => Number(v.toPrecision(4));

/**
 * `askedAge` (an age to try) wins over `recordingAge` (the age stored on the recording). Without a
 * model, an age inside its range, or results, the response says why there are no scores.
 */
export function buildReferenceComparison(
  model: NormModel | null,
  results: AnalysisResults | null,
  askedAge: number | null,
  recordingAge: number | null
): ReferenceComparisonResponse {
  const body: ReferenceComparisonResponse = { available: Boolean(model), age: null, recording_age: recordingAge, notes: [], conditions: {} };
  if (!model) return body;
  body.model = {
    version: model.version,
    age_min: model.age_min,
    age_max: model.age_max,
    n: { eo: model.conditions.eo?.n, ec: model.conditions.ec?.n },
    datasets: model.datasets,
  };

  const age = askedAge ?? recordingAge;
  if (age === null || !Number.isFinite(age)) {
    body.reason = 'Enter the age of the person recorded to compare with the reference cohort.';
    return body;
  }
  if (age < model.age_min || age > model.age_max) {
    body.reason = `The reference cohort covers ages ${model.age_min} to ${model.age_max}; there is no comparison for age ${age}.`;
    return body;
  }
  if (!results) {
    body.reason = 'This analysis has no results yet.';
    return body;
  }
  body.age = age;

  const meta = results.processing_metadata;
  const used = (meta?.config ?? meta?.preprocessing_config ?? {}) as Record<string, unknown>;
  const p = model.preprocessing;
  if (
    (typeof used.high_pass_hz === 'number' && used.high_pass_hz !== p.high_pass_hz) ||
    (typeof used.low_pass_hz === 'number' && used.low_pass_hz !== p.low_pass_hz)
  ) {
    body.notes.push(
      `This analysis was filtered at ${used.high_pass_hz}-${used.low_pass_hz} Hz; the reference cohort at ${p.high_pass_hz}-${p.low_pass_hz} Hz. Values near the filter edges are not comparable.`
    );
  }

  for (const cond of ['eo', 'ec'] as Condition[]) {
    const fits = model.conditions[cond]?.features;
    if (!fits || !results.band_power?.[cond]) continue;
    const issue = comparabilityIssue(results, cond);
    if (issue) {
      body.conditions[cond] = { issue, features: {} };
      continue;
    }
    const features: Record<string, ComparedFeature> = {};
    for (const [key, value] of Object.entries(normFeatures(results, cond))) {
      const fit = fits[key];
      const c = fit && compare(key, fit, value, age);
      if (c) features[key] = [sig(c.value), Number(c.z.toFixed(2)), sig(c.p5), sig(c.p50), sig(c.p95)];
    }
    body.conditions[cond] = { features };
    // Coherence of unrelated signals reads about 1 / epochs, so a short recording reads high
    const epochs = results.connectivity?.[cond]?.coherence?.n_epochs;
    if (typeof epochs === 'number' && epochs < COHERENCE_TYPICAL_MIN_EPOCHS) {
      body.conditions[cond]!.coherence_note = `Coherence here comes from ${epochs} clean epochs; nearly every cohort recording has ${COHERENCE_TYPICAL_MIN_EPOCHS} or more. Coherence from fewer epochs reads higher, so these z-scores lean positive.`;
    }

    const ages: number[] = [];
    for (let a = model.age_min; a <= model.age_max; a += 2) ages.push(a);
    const channels: Record<string, { p5: number[]; p50: number[]; p95: number[] }> = {};
    for (const [key, fit] of Object.entries(fits)) {
      if (!key.startsWith('iaf.')) continue;
      const mu = ages.map((a) => expectedAt(fit, a));
      const hz = (v: number) => Number(v.toFixed(2));
      channels[key.slice(4)] = { p5: mu.map((m) => hz(m - Z_P95 * fit[3])), p50: mu.map(hz), p95: mu.map((m) => hz(m + Z_P95 * fit[3])) };
    }
    (body.iaf_curves ??= {})[cond] = { ages, channels };
  }
  return body;
}
