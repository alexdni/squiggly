import 'server-only';
// The pattern layer for AI clients: the session's findings and screens against the reference
// cohort, with the literature behind each. A session uploaded as separate eyes-open and
// eyes-closed recordings is read as one, so findings that need both conditions can be made.
// Links stay out of MCP output (citations only), and the stored age is used but never returned.

import type { Condition } from '@/lib/analysis-results';
import type { PatternReference, PatternsBlock } from '@/lib/patterns/types';
import { buildPatterns, compareWithCohort, type PatternSource } from '@/lib/server/norms/comparison';
import type { NormModel } from '@/lib/server/norms/model';
import { parseEventReviews } from '@/lib/server/eventReviews';
import type { AnalysisInput } from './summary';

type Parts = { eo?: AnalysisInput; ec?: AnalysisInput; both?: AnalysisInput };
type Cited = Omit<PatternReference, 'url'>;

const cite = (refs: PatternReference[]): Cited[] => refs.map(({ citation, finding }) => ({ citation, finding }));

export const PATTERNS_HOW_TO_READ =
  'Patterns are findings and screens, never diagnoses. `fired` lists what the recording shows: tier 1 are descriptive EEG findings, tier 2 are phenotype screens resting on group-level evidence. ' +
  'A pattern in `assessed` and not in `fired` was looked for and did not fire; one in `not_assessed` could not be evaluated, which says nothing either way. ' +
  '`cohort_fire_rate` is the share of healthy adults of the reference cohort in whom the pattern fires. `suppressed` holds rules that held but failed a gate (drowsiness, muscle activity, electrode quality). ' +
  '`clusters` ranks where and at what frequency the spectra differ from the cohort. Each finding carries the studies behind it, including those that limit it.';

/**
 * `ages` holds the stored age per recording id (null when none); `askedAge` an age the caller
 * passed, which wins. Null when no part of the session has results.
 */
export function buildSessionPatterns(
  parts: Parts,
  model: NormModel | null,
  ages: Record<string, number | null>,
  askedAge: number | null
): object | null {
  const sources: Partial<Record<Condition, PatternSource>> = {};
  let age: number | null = null;
  const compared = new Map<AnalysisInput, PatternSource>();
  for (const c of ['eo', 'ec'] as Condition[]) {
    const part = [parts[c], parts.both].find((p) => p?.results?.band_power?.[c]);
    if (!part?.results) continue;
    let source = compared.get(part);
    if (!source) {
      const stored = ages[part.recording.id] ?? null;
      const comparison = compareWithCohort(model, part.results, askedAge, stored);
      // The comparison names the age it could not use. A stored age is client data and stays in
      // Squiggly, so its reason is given without the number.
      if (comparison.age === null && askedAge === null && stored !== null && model) {
        comparison.reason = `The age stored for this recording is outside the cohort's range (${comparison.model?.age_min ?? model.age_min} to ${comparison.model?.age_max ?? model.age_max}); pass \`age\` to compare at another age.`;
      } else if (comparison.age === null && askedAge === null && model) {
        comparison.reason = `No age is stored for this recording. Pass \`age\` (the cohort covers ${comparison.model?.age_min ?? model.age_min} to ${comparison.model?.age_max ?? model.age_max}), or set the age on the analysis page in Squiggly.`;
      }
      source = { results: part.results, comparison, reviews: parseEventReviews((part.config as { event_reviews?: unknown } | null)?.event_reviews) };
      compared.set(part, source);
    }
    sources[c] = source;
    age ??= source.comparison.age;
  }
  if (!Object.keys(sources).length) return null;
  const block: PatternsBlock = buildPatterns(model, sources, age);
  return {
    how_to_read: PATTERNS_HOW_TO_READ,
    ...block,
    fired: block.fired.map((p) => ({ ...p, references: cite(p.references) })),
    not_reported: block.not_reported.map((p) => ({ ...p, references: cite(p.references) })),
  };
}
