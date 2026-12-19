// A recording's analysis results set against the reference model at one age: what
// GET /api/analyses/[id]/reference returns.

import type { AnalysisResults, Condition } from '@/lib/analysis-results';
import { COHERENCE_TYPICAL_MIN_EPOCHS, type ComparedFeature, type ReferenceComparisonResponse } from '@/lib/reference-comparison';
import { detectPatterns } from '@/lib/patterns/detect';
import type { PatternsBlock } from '@/lib/patterns/types';
import { awakeNormFeatures, comparabilityIssue, normFeatures } from './features';
import { compare, expectedAt, normsFor, Z_P95, type NormModel } from './model';

const sig = (v: number) => Number(v.toPrecision(4));

/**
 * `askedAge` (an age to try) wins over `recordingAge` (the age stored on the recording). Without a
 * model, an age inside its range, or results, the response says why there are no scores.
 */
export function buildReferenceComparison(
  model: NormModel | null,
  results: AnalysisResults | null,
  askedAge: number | null,
  recordingAge: number | null,
  /** the analyst's decisions on detected events (analyses.config.event_reviews) */
  reviews?: Record<string, unknown>
): ReferenceComparisonResponse {
  const body = compareWithCohort(model, results, askedAge, recordingAge);
  if (results) body.patterns = buildPatterns(model, { eo: { results, comparison: body, reviews }, ec: { results, comparison: body, reviews } }, body.age);
  return body;
}

/** One condition's source for the pattern layer: the analysis it comes from and that analysis's comparison. */
export interface PatternSource {
  results: AnalysisResults;
  comparison: ReferenceComparisonResponse;
  reviews?: Record<string, unknown>;
}

/**
 * The `patterns` block of one session. Each condition names the analysis it comes from: the same
 * one twice for a recording holding both conditions, two for eyes-open and eyes-closed recordings
 * uploaded separately, so that findings needing both conditions can still be made.
 */
export function buildPatterns(model: NormModel | null, sources: Partial<Record<Condition, PatternSource>>, age: number | null): PatternsBlock {
  const present = (['eo', 'ec'] as Condition[]).filter((c) => sources[c]?.results.band_power?.[c]);
  const one = present.length > 0 && present.every((c) => sources[c]!.results === sources[present[0]]!.results);
  const features: Partial<Record<Condition, Record<string, ComparedFeature>>> = {};
  const awake: Partial<Record<Condition, Record<string, ComparedFeature>>> = {};
  let reason: string | undefined;
  for (const c of present) {
    const { results, comparison } = sources[c]!;
    const compared = comparison.conditions[c];
    if (compared && !compared.issue) features[c] = compared.features;
    reason ??= compared?.issue ?? comparison.reason ?? (comparison.available ? undefined : 'No reference cohort is installed on this server.');
    // each condition is scored against the cohort on its own analysis's reference
    const fits = (model && normsFor(model, results.reference?.applied))?.conditions[c]?.features;
    if (fits && age !== null && features[c]) {
      const scored: Record<string, ComparedFeature> = {};
      for (const [key, value] of Object.entries(awakeNormFeatures(results, c))) {
        const k = fits[key] && compare(key, fits[key], value, age);
        if (k) scored[key] = [sig(k.value), Number(k.z.toFixed(2)), sig(k.p5), sig(k.p50), sig(k.p95)];
      }
      if (Object.keys(scored).length) awake[c] = scored;
    }
  }
  const first = sources[present[0] ?? 'ec']?.results ?? sources.eo?.results;
  const pick = <K extends keyof AnalysisResults>(key: K) => Object.fromEntries(present.map((c) => [c, (sources[c]!.results[key] as Partial<Record<Condition, unknown>> | undefined)?.[c]]).filter(([, v]) => v !== undefined));
  const results = one
    ? first!
    : ({
        ...first,
        band_power: { eo: sources.eo?.results.band_power?.eo ?? null, ec: sources.ec?.results.band_power?.ec ?? null },
        events: present.flatMap((c) => sources[c]!.results.events ?? []),
        vigilance: pick('vigilance'),
        awake: pick('awake'),
        segments: pick('segments'),
        qc_report: {
          ...first?.qc_report,
          interpolated_channels: [...new Set(present.flatMap((c) => sources[c]!.results.qc_report?.interpolated_channels ?? []))],
          timeline: undefined,
        },
      } as AnalysisResults);
  return detectPatterns({
    results: results ?? ({ band_power: { eo: null, ec: null } } as AnalysisResults),
    features,
    awake,
    calibration: (model && first && normsFor(model, first.reference?.applied))?.patterns ?? null,
    model: model?.version ?? null,
    reviews: Object.assign({}, ...present.map((c) => sources[c]!.reviews ?? {})),
    noScoresReason: Object.keys(features).length ? undefined : reason,
  });
}

/** The comparison alone, without the patterns read from it. */
export function compareWithCohort(
  installed: NormModel | null,
  results: AnalysisResults | null,
  askedAge: number | null,
  recordingAge: number | null
): ReferenceComparisonResponse {
  const body: ReferenceComparisonResponse = { available: Boolean(installed), age: null, recording_age: recordingAge, notes: [], conditions: {} };
  if (!installed) return body;
  // The cohort on the reference the analysis was computed on. Without one, the average cohort's
  // facts are shown and each condition says why there are no scores.
  const matched = normsFor(installed, results?.reference?.applied);
  const model = matched ?? installed;
  body.model = {
    version: model.version,
    reference: model.reference ?? 'average',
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

  if (model.reference === 'linked_ears') {
    const note = (model as { note?: string }).note;
    body.notes.push(
      `This analysis is on linked ears and is compared with the linked-ears cohort${note ? `: ${note}` : '.'} Microstates, detected events and the main coherence family are computed on the average reference whatever the analysis reference.`
    );
  }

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
    const issue = comparabilityIssue(results, cond, Boolean(matched));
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
