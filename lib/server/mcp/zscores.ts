import 'server-only';
// The reference-cohort comparison for AI clients: z-scores of one analysis against healthy adults
// of the same age. An overview by measure, or one measure's features sorted by distance from the
// cohort. The age stored on the recording is used but never returned.

import type { Condition } from '@/lib/analysis-results';
import type { ComparedFeature } from '@/lib/reference-comparison';
import { buildReferenceComparison } from '@/lib/server/norms/comparison';
import { normsFor, type NormModel } from '@/lib/server/norms/model';
import { McpUserError } from './errors';
import { sig3 } from './num';
import type { AnalysisInput } from './summary';

/** Measure names offered to clients, and the model's feature families behind each. */
export const ZSCORE_MEASURES = {
  band_power_absolute: ['abs'],
  band_power_relative: ['rel'],
  psd_absolute: ['psd'],
  psd_relative: ['psdrel'],
  coherence: ['coh'],
  coherence_laplacian: ['cohlap'],
  /** only for an analysis on linked ears, against the linked-ears cohort */
  coherence_linked_ears: ['cohle'],
  alpha_peak: ['iaf'],
  complexity: ['lzc'],
  asymmetry: ['asym', 'asympsd'],
  ratios: ['tbr', 'atr'],
  network: ['net'],
  microstates: ['msdur', 'msocc', 'mscov'],
} as const;
export type ZScoreMeasure = keyof typeof ZSCORE_MEASURES;
export const ZSCORE_MEASURE_NAMES = Object.keys(ZSCORE_MEASURES) as ZScoreMeasure[];

export interface ZScoreFilter {
  condition?: Condition;
  band?: string;
  channel?: string;
  page?: number;
  measure?: string;
  /** age to compare at; without it the age stored on the recording is used */
  age?: number;
}

const PER_PAGE = 200;
const TOP_OVERALL = 25;
const TOP_PER_MEASURE = 3;
const UNUSUAL_Z = 2;

const FEATURE_KEYS =
  'Feature names: abs|rel.<band>.<channel>; psd|psdrel.<Hz>.<channel> (1 Hz bins); coh|cohlap|cohle.<band>.<channelA>.<channelB> (coherence on the average reference, the Laplacian and linked ears); iaf.<channel>; lzc.<channel>; ' +
  'asym.<name>, asym.<band>.<left>-<right> and asympsd.<hz>.<left>-<right> (ln right minus ln left: negative is larger on the left); tbr|atr.<region>; net.<band>.<metric>; msdur|msocc|mscov.<map> (microstate duration in ms, occurrences per second, share of time).';

const CAVEAT =
  'The cohort is healthy adults from open research datasets, cleaned and analysed by this same pipeline, recorded on research amplifiers. ' +
  'A different amplifier, cap, reference or setup shifts values, absolute power most of all; relative power and eyes-closed data hold up better. ' +
  'Provided as is, without warranty. With this many features about 1 in 20 lies beyond 2 standard deviations by chance, so read patterns across neighbouring sites and bands, not single values.';

const measureOf = (key: string): ZScoreMeasure | undefined => {
  const family = key.slice(0, key.indexOf('.'));
  return ZSCORE_MEASURE_NAMES.find((m) => (ZSCORE_MEASURES[m] as readonly string[]).includes(family));
};

const item = (key: string, f: ComparedFeature) => ({ feature: key, value: f[0], z: f[1], p5: f[2], p50: f[3], p95: f[4] });
const byDistance = (a: [string, ComparedFeature], b: [string, ComparedFeature]) => Math.abs(b[1][1]) - Math.abs(a[1][1]);

/**
 * `recordingAge` is the age stored on the recording (null when none). It decides the comparison
 * when the caller gives no age, and is not part of the output.
 */
export function buildZScores(input: AnalysisInput, model: NormModel | null, recordingAge: number | null, f: ZScoreFilter): object {
  if (f.measure !== undefined && !(ZSCORE_MEASURE_NAMES as string[]).includes(f.measure)) {
    throw new McpUserError(`Unknown measure "${f.measure}". Valid measures: ${ZSCORE_MEASURE_NAMES.join(', ')}.`);
  }
  if (!model) return { available: false, reason: 'No reference cohort is installed on this Squiggly server.' };
  // the cohort on the reference this analysis was computed on
  const cohort = normsFor(model, input.results?.reference?.applied) ?? model;
  const range = { age_min: cohort.age_min, age_max: cohort.age_max };
  const asked = typeof f.age === 'number' && Number.isFinite(f.age) ? f.age : null;
  const cmp = buildReferenceComparison(model, input.results, asked, recordingAge);
  if (cmp.age === null) {
    const reason =
      asked === null && recordingAge === null
        ? `No age is stored for this recording. Pass \`age\` (the cohort covers ${cohort.age_min} to ${cohort.age_max}), or set the age on the analysis page in Squiggly.`
        : asked === null
          ? `The age stored for this recording is outside the cohort's range (${cohort.age_min} to ${cohort.age_max}); there is no comparison.`
          : (cmp.reason ?? 'There is no comparison for this age.');
    return { available: false, reason, ...range };
  }

  const head = {
    available: true,
    // the stored age is client data and stays in Squiggly
    compared_at_age: asked !== null ? asked : 'the age stored for this recording (not disclosed here)',
    cohort: {
      model: model.version,
      reference: cohort.reference ?? 'average',
      ...range,
      recordings: { eo: cohort.conditions.eo?.n ?? 0, ec: cohort.conditions.ec?.n ?? 0 },
      // citations only: links and dataset ids stay out of what AI clients see
      sources: cohort.datasets.map((d) => d.citation),
    },
    how_to_read:
      'z is standard deviations from healthy adults of this age (0 is the cohort median); p5, p50 and p95 are the cohort percentiles in the value\'s own unit. ' + CAVEAT,
    notes: cmp.notes,
  };

  const present = (['eo', 'ec'] as Condition[]).filter((c) => cmp.conditions[c]);
  if (f.condition && !present.includes(f.condition)) {
    throw new McpUserError(`This analysis has no ${f.condition} comparison. Available conditions: ${present.join(', ') || 'none'}.`);
  }
  const wanted = f.condition ? [f.condition] : present;

  if (!f.measure) {
    const conditions: Record<string, unknown> = {};
    for (const c of wanted) {
      const block = cmp.conditions[c]!;
      if (block.issue) {
        conditions[c] = { unavailable: block.issue };
        continue;
      }
      const all = Object.entries(block.features);
      const measures: Record<string, unknown> = {};
      for (const m of ZSCORE_MEASURE_NAMES) {
        const own = all.filter(([k]) => measureOf(k) === m);
        if (own.length === 0) continue;
        const beyond = own.filter(([, v]) => Math.abs(v[1]) >= UNUSUAL_Z).length;
        measures[m] = {
          features: own.length,
          beyond_2: beyond,
          share_beyond_2: sig3(beyond / own.length),
          mean_z: sig3(own.reduce((t, [, v]) => t + v[1], 0) / own.length),
          largest: [...own].sort(byDistance).slice(0, TOP_PER_MEASURE).map(([k, v]) => item(k, v)),
        };
      }
      conditions[c] = {
        measures,
        largest_overall: [...all].sort(byDistance).slice(0, TOP_OVERALL).map(([k, v]) => item(k, v)),
        ...(block.coherence_note ? { coherence_note: block.coherence_note } : {}),
      };
    }
    return { ...head, view: 'overview', next: 'Pass `measure` for every feature of one measure, with optional band, channel, condition and page.', feature_names: FEATURE_KEYS, conditions };
  }

  const measure = f.measure as ZScoreMeasure;
  // one measure is one condition: ec when it is there, as the other sections do
  const condition = f.condition ?? (present.includes('ec') ? 'ec' : present[0]);
  const block = condition ? cmp.conditions[condition] : undefined;
  if (!condition || !block) throw new McpUserError('This analysis has no band power to compare with the cohort.');
  if (block.issue) return { ...head, view: 'measure', measure, condition, unavailable: block.issue };
  const parts = [f.band, f.channel].filter((p): p is string => typeof p === 'string' && p.length > 0).map((p) => p.toLowerCase());
  const selected = Object.entries(block.features)
    .filter(([k]) => measureOf(k) === measure)
    .filter(([k]) => {
      const own = k.toLowerCase().split('.').slice(1);
      return parts.every((p) => own.includes(p));
    })
    .sort(byDistance);
  if (selected.length === 0) {
    const why =
      measure === 'microstates' || measure.startsWith('coherence')
        ? ' An analysis made before this measure was added needs to be re-analyzed in Squiggly.'
        : '';
    throw new McpUserError(`No ${measure} z-scores match for ${condition}${parts.length ? ` with ${parts.join(' and ')}` : ''}.${why}`);
  }
  const page = Number.isInteger(f.page) && (f.page as number) >= 1 ? (f.page as number) : 1;
  const start = (page - 1) * PER_PAGE;
  return {
    ...head,
    view: 'measure',
    measure,
    condition,
    feature_names: FEATURE_KEYS,
    total: selected.length,
    beyond_2: selected.filter(([, v]) => Math.abs(v[1]) >= UNUSUAL_Z).length,
    order: 'largest |z| first',
    page,
    next_page: start + PER_PAGE < selected.length ? page + 1 : null,
    items: selected.slice(start, start + PER_PAGE).map(([k, v]) => item(k, v)),
    ...(measure.startsWith('coherence') && block.coherence_note ? { coherence_note: block.coherence_note } : {}),
  };
}
