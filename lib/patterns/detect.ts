// The pattern layer: descriptive EEG findings (tier 1) and phenotype screens (tier 2) read from a
// recording's z-scores against the reference cohort, its vigilance staging and its detected
// slowing events. Every rule is gated by channel quality and, where drowsiness would produce the
// same finding, by vigilance. Thresholds come from ./config and, when the reference model carries
// a calibration, from the cohort itself (see scripts/norms/fit-norms.ts).
//
// A pattern says a recording is unusual for the person's age. It does not identify a disorder.

import type { AnalysisResults, Condition } from '@/lib/analysis-results';
import { CHANNELS_10_20, LAPLACIAN_NEIGHBOURS } from '@/lib/eeg-labels';
import type { ComparedFeature } from '@/lib/reference-comparison';
import { CATALOG, DISCLAIMER, NOT_REPORTED } from './catalog';
import { CLUSTER_FAMILIES, findClusters, type ClusterFamily } from './clusters';
import { DEFAULT_THRESHOLDS, PATTERN_CONFIG as CFG } from './config';
import type {
  DeviationCluster,
  FiredPattern,
  GateResult,
  PatternCalibration,
  PatternEvidence,
  PatternId,
  PatternsBlock,
} from './types';

type Features = Record<string, ComparedFeature>;

export interface PatternInput {
  results: Pick<AnalysisResults, 'band_power'> &
    Partial<Pick<AnalysisResults, 'events' | 'vigilance' | 'qc_report' | 'awake' | 'segments' | 'event_detection'>>;
  /** z-scores per condition over all kept epochs; empty when there is no age or no model */
  features: Partial<Record<Condition, Features>>;
  /** z-scores of the awake epochs alone, for a condition that has them */
  awake?: Partial<Record<Condition, Features>>;
  calibration?: PatternCalibration | null;
  model?: string | null;
  /** the analyst's decisions on detected events, by event id */
  reviews?: Record<string, unknown>;
  /** why there are no z-scores, when there are none */
  noScoresReason?: string;
}

export interface PatternEvaluation {
  block: PatternsBlock;
  /** every calibrated score, for the cohort calibration; null when it could not be computed */
  scores: Record<string, number | null>;
  /** largest cluster mass per family, per condition and over both, for the cohort calibration */
  clusterMass: Partial<Record<Condition | 'both', Partial<Record<ClusterFamily, number>>>>;
}

const PAIRS: readonly (readonly [string, string])[] = [
  ['Fp1', 'Fp2'], ['F7', 'F8'], ['F3', 'F4'], ['T7', 'T8'], ['C3', 'C4'], ['P7', 'P8'], ['P3', 'P4'], ['O1', 'O2'],
];
const pairKey = (p: readonly [string, string]) => `${p[0]}-${p[1]}`;
/** A frontal pair alone can be lateral eye movement: one of these must be in the finding. */
const NON_FRONTAL_PAIRS = new Set(['T7-T8', 'C3-C4', 'P7-P8', 'P3-P4']);
/** Pairs whose left electrodes are neighbours on the scalp. */
const ADJACENT_PAIRS: [number, number][] = [];
PAIRS.forEach((p, i) => PAIRS.forEach((q, j) => {
  if (j > i && LAPLACIAN_NEIGHBOURS[p[0]]?.includes(q[0])) ADJACENT_PAIRS.push([i, j]);
}));

const POSTERIOR_PEAK_SITES = ['O1', 'O2', 'Pz', 'P3', 'P4'];
const POSTERIOR_SITES = ['P7', 'P3', 'Pz', 'P4', 'P8', 'O1', 'O2'];
const FRONTOCENTRAL = new Set(['Fp1', 'Fp2', 'F7', 'F3', 'Fz', 'F4', 'F8', 'C3', 'Cz', 'C4']);
const SLOW_BANDS = ['theta', 'delta'] as const;
const CONDITION_LABEL: Record<Condition, string> = { eo: 'eyes open', ec: 'eyes closed' };

const round = (v: number, d = 2) => Number(v.toFixed(d));
const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

function regionOf(sites: string[]): string {
  const count: Record<string, number> = {};
  for (const s of sites) {
    const r = /^(F7|F8|T)/.test(s) ? 'temporal' : s.startsWith('Fp') || s.startsWith('F') ? 'frontal' : s.startsWith('C') ? 'central' : s.startsWith('P') ? 'parietal' : 'occipital';
    count[r] = (count[r] ?? 0) + 1;
  }
  return Object.entries(count).sort((a, b) => b[1] - a[1] || (a[0] === 'temporal' ? -1 : 1))[0]?.[0] ?? '';
}

export function evaluatePatterns(input: PatternInput): PatternEvaluation {
  const { results } = input;
  const conditions = (['eo', 'ec'] as Condition[]).filter((c) => results.band_power?.[c]);
  const hasScores = conditions.some((c) => Object.keys(input.features[c] ?? {}).length > 0);
  const threshold = (key: string) => input.calibration?.thresholds?.[key] ?? DEFAULT_THRESHOLDS[key];
  const fireRate = (id: PatternId) => input.calibration?.fire_rates?.[id] ?? null;

  // Eyes-closed rules read the awake epochs alone when the analysis has them
  const awakeOnly = Boolean(input.awake?.ec && Object.keys(input.awake.ec).length);
  const feat = (c: Condition): Features => (c === 'ec' && awakeOnly ? { ...input.features.ec, ...input.awake!.ec } : input.features[c] ?? {});
  const F: Partial<Record<Condition, Features>> = Object.fromEntries(conditions.map((c) => [c, feat(c)]));
  const z = (c: Condition, key: string): number | null => F[c]?.[key]?.[1] ?? null;
  const ev = (c: Condition, key: string): PatternEvidence => ({ feature: key, condition: c, value: F[c]?.[key]?.[0] ?? null, z: z(c, key) });
  const top = (list: PatternEvidence[], n = 8) => [...list].sort((a, b) => Math.abs(b.z ?? 0) - Math.abs(a.z ?? 0)).slice(0, n);

  const block: PatternsBlock = {
    assessed: [],
    not_assessed: [],
    fired: [],
    suppressed: [],
    clusters: [],
    notices: [],
    state: {
      ec_awake_fraction: finite(results.vigilance?.ec?.awake_fraction),
      ec_drowsy_onset_s: finite(results.vigilance?.ec?.drowsy_onset_s),
      ec_awake_only: awakeOnly,
    },
    suspect_channels: [],
    not_reported: NOT_REPORTED,
    calibration: { model: input.model ?? null, cohort_n: input.calibration?.n ?? null, percentile: CFG.cohortPercentile },
    disclaimer: DISCLAIMER,
  };
  const scores: Record<string, number | null> = Object.fromEntries(Object.keys(DEFAULT_THRESHOLDS).map((k) => [k, null]));
  const clusterMass: PatternEvaluation['clusterMass'] = {};

  const fire = (id: PatternId, p: Omit<FiredPattern, 'id' | 'tier' | 'associated_with' | 'cohort_fire_rate' | 'references' | 'label'> & { label?: string }) => {
    const meta = CATALOG[id];
    block.fired.push({
      id,
      tier: meta.tier,
      label: p.label ?? meta.label,
      associated_with: meta.associated_with,
      cohort_fire_rate: fireRate(id),
      references: meta.references,
      ...p,
    } as FiredPattern);
  };
  const noScores = (ids: PatternId[]) => {
    const reason = input.noScoresReason ?? 'No comparison with the reference cohort is available for this recording.';
    for (const id of ids) block.not_assessed.push({ id, reason });
  };

  // ---- channel-quality gate ----
  const suspect = new Set<string>();
  const flagSuspect = (channel: string, reason: string) => {
    if (suspect.has(channel)) return;
    suspect.add(channel);
    block.suspect_channels.push({ channel, reason });
  };
  for (const ch of results.qc_report?.interpolated_channels ?? []) {
    if ((CHANNELS_10_20 as readonly string[]).includes(ch)) flagSuspect(ch, 'interpolated from its neighbours during cleaning');
  }
  const timeline = results.qc_report?.timeline;
  if (timeline?.channel_spans && timeline.duration_sec > 0) {
    const share = (ch: string) => (timeline.channel_spans[ch] ?? []).reduce((t, s) => t + (s[1] - s[0]), 0) / timeline.duration_sec;
    const all = CHANNELS_10_20.filter((ch) => ch in timeline.channel_spans).map((ch) => [ch, share(ch)] as const);
    const mid = all.length ? median(all.map(([, s]) => s)) : 0;
    for (const [ch, s] of all) {
      if (s >= CFG.channelGate.rejectionShare && s >= CFG.channelGate.rejectionFactor * Math.max(mid, 0.01)) {
        flagSuspect(ch, `rejected in ${Math.round(s * 100)}% of the recording, against ${Math.round(mid * 100)}% for the median channel`);
      }
    }
  }
  for (const c of conditions) {
    const perChannel: Record<string, number> = {};
    let flagged = 0;
    for (const [key, f] of Object.entries(input.features[c] ?? {})) {
      if (!key.startsWith('coh.') || Math.abs(f[1]) < CFG.channelGate.coherenceZ) continue;
      const [, , a, b] = key.split('.');
      flagged++;
      perChannel[a] = (perChannel[a] ?? 0) + 1;
      perChannel[b] = (perChannel[b] ?? 0) + 1;
    }
    if (flagged < CFG.channelGate.minFlaggedPairs) continue;
    for (const [ch, n] of Object.entries(perChannel)) {
      if (n / flagged >= CFG.channelGate.pairShare) {
        flagSuspect(ch, `${n} of the ${flagged} coherence pairs beyond 2 SD (${CONDITION_LABEL[c]}) include it: one electrode, not a brain finding`);
      }
    }
  }
  const ok = (...chs: string[]) => chs.every((ch) => !suspect.has(ch));
  const usable = CHANNELS_10_20.filter((ch) => ok(ch));
  const channelGate: GateResult = suspect.size ? `pass, without ${[...suspect].join(', ')}` : 'pass';

  // ---- what the denoising removed ----
  // The cleaning reports each channel's band power before and after it. A slow excess at a lateral
  // site that is there before and gone after was taken out as artifact (eye movement, most often):
  // that is said, not dropped in silence, because a clinical system reading the raw trace shows it.
  const removed = new Set<string>();
  let denoiseChecked = false;
  {
    const D = CFG.denoise;
    const prePost = (results.qc_report as { pipeline?: { band_power_pre_post?: unknown } } | undefined)?.pipeline?.band_power_pre_post;
    const rows = Array.isArray(prePost) ? (prePost as { label: string; pre?: Record<string, number>; post?: Record<string, number> }[]) : [];
    const byLabel = new Map(rows.map((r) => [r.label, r]));
    const bands = new Set<string>();
    for (const c of conditions) {
      for (const ch of D.sites) {
        const row = byLabel.get(ch);
        for (const band of D.bands) {
          const f = input.features[c]?.[`abs.${band}.${ch}`];
          const pre = row?.pre?.[band];
          const post = row?.post?.[band];
          if (!f || !(pre! > 0) || !(post! > 0) || !(f[4] > f[3]) || !(f[3] > 0)) continue;
          denoiseChecked = true;
          // the cohort's spread on the log scale, from its 50th and 95th percentiles
          const sd = Math.log10(f[4] / f[3]) / 1.6449;
          const before = f[1] + Math.log10(pre! / post!) / sd;
          if (before >= D.before && Math.abs(f[1]) < D.after) {
            removed.add(ch);
            bands.add(band);
          }
        }
      }
    }
    if (removed.size) {
      block.notices.push({
        id: 'removed_by_denoising',
        message: `Before denoising, ${[...bands].join(' and ')} power at ${[...removed].join(', ')} was 2 SD or more above the cohort; after it, within 1 SD. The cleaning took this slow activity out as artifact (eye movements are the usual source at these sites). A reader of the raw trace will see it, so check the raw recording there before ruling out a real slow excess.`,
        sites: [...removed],
        bands: [...bands],
      });
    }
  }

  // ---- vigilance ----
  // Stored results are data: the staging is read through number and boolean checks only
  const storedVig = results.vigilance?.ec;
  const vig = storedVig
    ? {
        has_alpha: storedVig.has_alpha === true,
        awake_fraction: finite(storedVig.awake_fraction),
        drowsy_onset_s: finite(storedVig.drowsy_onset_s),
        transitions: finite(storedVig.transitions) ?? 0,
      }
    : undefined;
  /** For rules that drowsiness would also satisfy. */
  const vigilanceGate = (c: Condition): GateResult => {
    if (c !== 'ec') return 'n/a';
    if (!vig) return 'not assessed (analysis predates vigilance staging)';
    if (!vig.has_alpha) return 'not assessed (no posterior alpha rhythm to follow)';
    if (awakeOnly) return 'pass, awake epochs only';
    return (vig.awake_fraction ?? 0) >= 0.8 ? 'pass' : 'fail';
  };
  const drowsyFail = 'Most of the eyes-closed condition was drowsy and less than a minute of it was awake, so this cannot be told from drowsiness.';

  block.assessed.push('vigilance_instability');
  let vigilanceFired = false;
  if (!vig) {
    block.assessed.pop();
    block.not_assessed.push({ id: 'vigilance_instability', reason: results.band_power?.ec ? 'Re-Analyze to stage vigilance: this analysis predates it.' : 'No eyes-closed condition.' });
  } else if (!vig.has_alpha) {
    block.assessed.pop();
    block.not_assessed.push({ id: 'vigilance_instability', reason: 'The eyes-closed condition never shows a sustained posterior alpha rhythm, so wakefulness cannot be followed from it.' });
  } else {
    const fraction = 1 - (vig.awake_fraction ?? 1);
    const onset = vig.drowsy_onset_s === null ? null : CFG.vigilance.onsetSec - vig.drowsy_onset_s;
    scores['vigilance_instability.fraction'] = fraction;
    scores['vigilance_instability.onset'] = onset ?? -CFG.vigilance.onsetSec;
    const byFraction = fraction >= threshold('vigilance_instability.fraction');
    const byOnset = onset !== null && onset > threshold('vigilance_instability.onset');
    if (byFraction || byOnset) {
      vigilanceFired = true;
      fire('vigilance_instability', {
        label:
          vig.drowsy_onset_s !== null
            ? `Drowsiness from ${Math.round(vig.drowsy_onset_s)} s after eye closure; posterior alpha present in ${Math.round((vig.awake_fraction ?? 0) * 100)}% of the eyes-closed epochs`
            : `Posterior alpha present in only ${Math.round((vig.awake_fraction ?? 0) * 100)}% of the eyes-closed epochs`,
        sites: POSTERIOR_PEAK_SITES.filter((s) => results.band_power?.ec?.[s]),
        bands: ['alpha', 'theta', 'delta'],
        conditions: ['ec'],
        evidence: [
          { feature: 'vigilance.ec.awake_fraction', condition: 'ec', value: vig.awake_fraction, z: null },
          { feature: 'vigilance.ec.drowsy_onset_s', condition: 'ec', value: vig.drowsy_onset_s, z: null },
          { feature: 'vigilance.ec.transitions', condition: 'ec', value: vig.transitions, z: null },
        ],
        gates: { channel_quality: 'n/a', vigilance: 'n/a' },
        confidence: byFraction && byOnset ? 'high' : 'moderate',
        note: awakeOnly
          ? 'The eyes-closed z-scores and the findings below use the awake epochs only.'
          : 'Eyes-closed measures from this recording mix wakefulness and drowsiness: read them with that in mind.',
      });
    }
  }

  // ---- alpha reactivity: needs no z-scores ----
  const posteriorAlpha = (bp: NonNullable<AnalysisResults['band_power'][Condition]> | null | undefined) => {
    const v = POSTERIOR_PEAK_SITES.filter((s) => ok(s) && bp?.[s]).map((s) => bp![s].alpha1.absolute + bp![s].alpha2.absolute);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  let reactivity: { fired: boolean; state: boolean } = { fired: false, state: false };
  {
    const eo = posteriorAlpha(results.band_power?.eo);
    const ec = posteriorAlpha(results.band_power?.ec);
    if (eo && ec && vig && !vig.has_alpha) {
      // Without an alpha rhythm there is nothing to react: 6 in 10 such healthy recordings change by under 30%
      block.not_assessed.push({ id: 'reduced_alpha_reactivity', reason: 'The eyes-closed condition shows no sustained posterior alpha rhythm, so its reactivity to eye opening cannot be read.' });
    } else if (eo && ec) {
      block.assessed.push('reduced_alpha_reactivity');
      const pct = (v: number) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`;
      const change = ec / eo - 1;
      const awakeEc = posteriorAlpha(results.awake?.ec?.band_power);
      const awakeChange = awakeEc ? awakeEc / eo - 1 : null;
      // Alpha falls with drowsiness, so reactivity is read over the awake epochs when there are any
      const used = awakeChange ?? change;
      scores.reduced_alpha_reactivity = -used;
      const limit = threshold('reduced_alpha_reactivity');
      const early = vig?.drowsy_onset_s !== null && vig?.drowsy_onset_s !== undefined && vig.drowsy_onset_s < CFG.vigilance.onsetSec;
      const drowsy = vigilanceFired || early || (vig?.has_alpha === true && (vig.awake_fraction ?? 1) < 0.8);
      const evidence: PatternEvidence[] = [
        { feature: 'reactivity.posterior_alpha', condition: 'ec', value: round(change, 3), z: null },
        ...(awakeChange !== null ? [{ feature: 'reactivity.posterior_alpha.awake_epochs', condition: 'ec' as Condition, value: round(awakeChange, 3), z: null }] : []),
      ];
      if (-change >= limit && drowsy && (awakeChange === null || -awakeChange < limit)) {
        // The flat value is the drowsiness, not the reactivity
        reactivity = { fired: false, state: true };
        block.suppressed.push({
          id: 'reduced_alpha_reactivity',
          gate: 'vigilance',
          reason:
            `State-related: posterior alpha changes ${pct(change)} from eyes open to eyes closed over the whole condition` +
            (awakeChange !== null ? `, and ${pct(awakeChange)} over its awake epochs` : '') +
            '. Alpha falls with drowsiness, so in a recording that turned drowsy this says nothing about reactivity itself.',
        });
      } else if (-used >= limit) {
        reactivity = { fired: true, state: false };
        fire('reduced_alpha_reactivity', {
          label: `Posterior alpha changes ${pct(used)} from eyes open to eyes closed${awakeChange !== null ? ' (awake epochs)' : ''}`,
          sites: POSTERIOR_PEAK_SITES.filter((s) => ok(s)),
          bands: ['alpha'],
          conditions: ['eo', 'ec'],
          evidence,
          gates: { channel_quality: channelGate, vigilance: awakeChange !== null ? 'pass, awake epochs only' : vig?.has_alpha ? 'pass' : 'not assessed (analysis predates vigilance staging)' },
          confidence: 'moderate',
        });
      }
    } else {
      block.not_assessed.push({ id: 'reduced_alpha_reactivity', reason: 'Needs both an eyes-open and an eyes-closed condition.' });
    }
  }

  // ---- lateralized slowing, event route: needs no z-scores ----
  type Lateral = { side: 'left' | 'right'; sites: string[]; bands: string[]; conditions: Condition[] };
  let eventRoute: (Lateral & { events: NonNullable<FiredPattern['events']>; review: FiredPattern['review'] }) | null = null;
  const slowingRan = results.event_detection?.coverage?.detectors?.find((d) => d.name.includes('slowing'))?.ran;
  if (results.events) {
    const E = CFG.lateralizedSlowing.events;
    const decision = (id: string) => input.reviews?.[id];
    // Stored results are data: only bursts with finite times, a plain id and standard electrodes are read
    const standard = new Set<string>(CHANNELS_10_20);
    const lateral = results.events
      .filter(
        (e) =>
          e.category === 'slowing' &&
          !e.dismissed &&
          typeof e.id === 'string' &&
          /^[A-Za-z0-9_-]{1,64}$/.test(e.id) &&
          Number.isFinite(e.startSec) &&
          Number.isFinite(e.endSec) &&
          Array.isArray(e.channels) &&
          typeof e.pattern === 'string' &&
          decision(e.id) !== 'dismissed' &&
          (e.evidence?.side === 'left' || e.evidence?.side === 'right')
      )
      .map((e) => ({ ...e, channels: e.channels.filter((ch) => standard.has(ch)) }));
    const left = lateral.filter((e) => e.evidence.side === 'left');
    const side: 'left' | 'right' = left.length * 2 >= lateral.length ? 'left' : 'right';
    const own = lateral.filter((e) => e.evidence.side === side);
    const minutes = new Set(own.map((e) => Math.floor(e.startSec / 60))).size;
    const holds = lateral.length > 0 && own.length / lateral.length >= E.sideShare && minutes >= E.minutes;
    scores['lateralized_slowing.events'] = holds ? own.length : 0;
    if (holds && own.length >= threshold('lateralized_slowing.events')) {
      const count: Record<string, number> = {};
      for (const e of own) for (const ch of e.channels) count[ch] = (count[ch] ?? 0) + 1;
      const most = Math.max(...Object.values(count));
      const sites = Object.keys(count).filter((ch) => count[ch] >= most / 2).sort((a, b) => count[b] - count[a]);
      const confirmed = own.filter((e) => decision(e.id) === 'confirmed').length;
      const segs = results.segments ?? {};
      const inCond = (c: Condition) => own.some((e) => segs[c] && e.startSec < segs[c]!.end && e.endSec > segs[c]!.start);
      eventRoute = {
        side,
        sites,
        bands: [...new Set(own.map((e) => (e.pattern.includes('theta') ? 'theta' : 'delta')))],
        conditions: conditions.filter(inCond),
        events: own.map((e) => ({ id: e.id, start_s: round(e.startSec), end_s: round(e.endSec), side, channels: e.channels })),
        review: confirmed === own.length ? 'confirmed' : confirmed ? 'partly confirmed' : 'unreviewed',
      };
    }
  }

  if (!hasScores) {
    // Only the findings that need no cohort can be given
    if (eventRoute) emitLateral(null, eventRoute);
    else if (results.events) block.assessed.push('lateralized_slowing');
    noScores([
      'generalized_slowing',
      ...(results.events ? [] : (['lateralized_slowing'] as PatternId[])),
      'slow_posterior_rhythm',
      'excess_beta',
      'reduced_posterior_alpha',
      'alpha_coherence_low',
      'deviation_cluster',
      'cognitive_decline_like',
      'inattentive_like',
      'hyperarousal_like',
    ]);
    finish();
    return { block, scores, clusterMass };
  }

  // ---- deviation clusters ----
  block.assessed.push('deviation_cluster');
  const clusters: DeviationCluster[] = [];
  for (const c of conditions) {
    for (const family of CLUSTER_FAMILIES) {
      const found = findClusters(F[c]!, family, c, suspect, input.calibration?.cluster_mass?.[conditions.length === 2 ? 'both' : c]?.[family]);
      const largest = found.reduce((m, k) => Math.max(m, k.mass), 0);
      (clusterMass[c] ??= {})[family] = largest;
      if (conditions.length === 2) (clusterMass.both ??= {})[family] = Math.max(clusterMass.both[family] ?? 0, largest);
      clusters.push(...found);
    }
  }
  clusters.sort((a, b) => Math.abs(b.peak.z) - Math.abs(a.peak.z));
  block.clusters = clusters.slice(0, CFG.cluster.maxListed);
  const describe = (k: DeviationCluster) =>
    `${k.sign > 0 ? 'Excess' : 'Reduced'} ${k.family === 'psdrel' ? 'relative' : 'absolute'} power at ${k.hz[0]}-${k.hz[1] + 1} Hz over ${k.sites.join(', ')} (${CONDITION_LABEL[k.condition]}), peak ${k.peak.site} ${k.peak.hz} Hz z ${k.peak.z >= 0 ? '+' : ''}${k.peak.z}`;
  // With a calibration, a cluster is a finding when few healthy recordings have one as large
  for (const k of block.clusters.filter((k) => k.cohort_rate === null || k.cohort_rate <= CFG.cluster.maxCohortRate)) {
    fire('deviation_cluster', {
      label: describe(k),
      sites: k.sites,
      bands: [`${k.hz[0]}-${k.hz[1] + 1} Hz`],
      conditions: [k.condition],
      evidence: [ev(k.condition, `${k.family}.${k.peak.hz}.${k.peak.site}`)],
      gates: { channel_quality: channelGate, vigilance: vigilanceGate(k.condition) },
      confidence: Math.abs(k.peak.z) >= 3 ? 'high' : 'moderate',
    });
    block.fired[block.fired.length - 1].cohort_fire_rate = k.cohort_rate;
  }

  // ---- generalized slowing ----
  block.assessed.push('generalized_slowing');
  let generalized = false;
  {
    const G = CFG.generalizedSlowing;
    const per = conditions.map((c) => {
      const byBand = SLOW_BANDS.map((band) => {
        const hits = usable.filter((ch) => (z(c, `rel.${band}.${ch}`) ?? -Infinity) >= G.z);
        return { band, hits, fraction: usable.length ? hits.length / usable.length : 0 };
      }).sort((a, b) => b.fraction - a.fraction)[0];
      return { c, ...byBand };
    });
    const score = Math.min(...per.map((p) => p.fraction));
    scores.generalized_slowing = score;
    if (per.length && score >= threshold('generalized_slowing')) {
      const gate = vigilanceGate('ec');
      if (conditions.includes('ec') && gate === 'fail') {
        block.suppressed.push({ id: 'generalized_slowing', gate: 'vigilance', reason: drowsyFail });
      } else {
        generalized = true;
        fire('generalized_slowing', {
          label: `Diffuse excess of ${[...new Set(per.map((p) => p.band))].join(' and ')} (${per.map((p) => `${Math.round(p.fraction * 100)}% of channels ${CONDITION_LABEL[p.c]}`).join(', ')})`,
          sites: [...new Set(per.flatMap((p) => p.hits))],
          bands: [...new Set(per.map((p) => p.band))],
          conditions: per.map((p) => p.c),
          evidence: top(per.flatMap((p) => p.hits.map((ch) => ev(p.c, `rel.${p.band}.${ch}`)))),
          gates: { channel_quality: channelGate, vigilance: gate },
          confidence: per.length === 2 ? 'high' : 'moderate',
          ...(per.length === 1 ? { note: `Only the ${CONDITION_LABEL[per[0].c]} condition was recorded; the finding is firmer when it holds in both.` } : {}),
        });
      }
    }
  }

  // ---- lateralized slowing, spectral route ----
  block.assessed.push('lateralized_slowing', 'lateralized_attenuation');
  {
    const L = CFG.lateralizedSlowing;
    type Candidate = { score: number; band: string; conds: Condition[]; pairs: number[]; sign: number };
    const candidates: Candidate[] = [];
    const az = (c: Condition, band: string, i: number) => (ok(...PAIRS[i]) ? z(c, `asym.${band}.${pairKey(PAIRS[i])}`) : null);
    for (const band of SLOW_BANDS) {
      for (const c of conditions) {
        for (const [i, j] of ADJACENT_PAIRS) {
          if (!NON_FRONTAL_PAIRS.has(pairKey(PAIRS[i])) && !NON_FRONTAL_PAIRS.has(pairKey(PAIRS[j]))) continue;
          const a = az(c, band, i);
          const b = az(c, band, j);
          if (a === null || b === null || Math.sign(a) !== Math.sign(b)) continue;
          candidates.push({ score: Math.min(Math.abs(a), Math.abs(b)) / L.adjacentZ, band, conds: [c], pairs: [i, j], sign: Math.sign(a) });
        }
      }
      if (conditions.length === 2) {
        PAIRS.forEach((p, i) => {
          if (!NON_FRONTAL_PAIRS.has(pairKey(p))) return;
          const a = az('eo', band, i);
          const b = az('ec', band, i);
          if (a === null || b === null || Math.sign(a) !== Math.sign(b)) return;
          candidates.push({ score: Math.min(Math.abs(a), Math.abs(b)) / L.bothConditionsZ, band, conds: ['eo', 'ec'], pairs: [i], sign: Math.sign(a) });
        });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    scores['lateralized_slowing.spectral'] = candidates[0]?.score ?? 0;

    let spectral: (Lateral & { evidence: PatternEvidence[]; attenuation: boolean }) | null = null;
    let unexplained = false;
    for (const k of candidates.filter((k) => k.score >= threshold('lateralized_slowing.spectral'))) {
      // asym = ln(right) − ln(left): positive means the right side is larger
      const large = k.sign > 0 ? 1 : 0;
      const largeSites = k.pairs.map((i) => PAIRS[i][large]);
      const smallSites = k.pairs.map((i) => PAIRS[i][1 - large]);
      const rel = (c: Condition, ch: string) => z(c, `rel.${k.band}.${ch}`);
      const excess = k.conds.some((c) => largeSites.some((ch) => (rel(c, ch) ?? -Infinity) >= L.excessZ));
      const attenuated = k.conds.some((c) => smallSites.some((ch) => (rel(c, ch) ?? Infinity) <= L.attenuationZ));
      if (!excess && !attenuated) {
        unexplained = true;
        continue;
      }
      spectral = {
        side: (excess ? large : 1 - large) ? 'right' : 'left',
        sites: excess ? largeSites : smallSites,
        bands: [k.band],
        conditions: k.conds,
        attenuation: !excess,
        evidence: k.conds.flatMap((c) => [
          ...k.pairs.map((i) => ev(c, `asym.${k.band}.${pairKey(PAIRS[i])}`)),
          ...(excess ? largeSites : smallSites).map((ch) => ev(c, `rel.${k.band}.${ch}`)),
        ]),
      };
      break;
    }
    if (!spectral && unexplained && !eventRoute) {
      block.suppressed.push({
        id: 'lateralized_slowing',
        gate: 'side_excess',
        reason: 'Slow activity differs between the hemispheres beyond the threshold, but neither side is itself outside the cohort range, so no side can be called slow or attenuated.',
      });
    }
    emitLateral(spectral, eventRoute);
  }

  function emitLateral(
    spectral: (Lateral & { evidence: PatternEvidence[]; attenuation: boolean }) | null,
    events: typeof eventRoute
  ) {
    const denoiseGate = (sites: string[]): GateResult => {
      if (!denoiseChecked) return 'not assessed';
      const hit = [...removed].filter((ch) => (PAIRS.find((p) => p.includes(ch)) ?? []).some((s) => sites.includes(s)));
      return hit.length ? `slow activity removed by denoising at ${hit.join(', ')}` : 'pass';
    };
    const gatesFor = (sites: string[]) => ({ channel_quality: channelGate, vigilance: 'n/a', denoise_check: denoiseGate(sites) });
    const label = (kind: string, l: Lateral) => `${kind}, ${l.side}, maximal ${regionOf(l.sites)}`;
    if (spectral?.attenuation) {
      fire('lateralized_attenuation', {
        label: label('Lateralized attenuation of slow activity', spectral),
        route: 'spectral',
        side: spectral.side,
        sites: spectral.sites,
        bands: spectral.bands,
        conditions: spectral.conditions,
        evidence: top(spectral.evidence),
        gates: gatesFor(spectral.sites),
        confidence: 'moderate',
      });
    }
    const slow = spectral && !spectral.attenuation ? spectral : null;
    if (slow && events && slow.side === events.side) {
      fire('lateralized_slowing', {
        label: label('Lateralized slowing', { ...events, sites: [...new Set([...events.sites, ...slow.sites])] }),
        route: 'both',
        side: events.side,
        sites: [...new Set([...events.sites, ...slow.sites])],
        bands: [...new Set([...events.bands, ...slow.bands])],
        conditions: [...new Set([...events.conditions, ...slow.conditions])],
        evidence: top(slow.evidence),
        events: events.events,
        gates: gatesFor([...new Set([...events.sites, ...slow.sites])]),
        review: events.review,
        confidence: 'high',
      });
      return;
    }
    if (slow) {
      fire('lateralized_slowing', {
        label: label('Lateralized slowing', slow),
        route: 'spectral',
        side: slow.side,
        sites: slow.sites,
        bands: slow.bands,
        conditions: slow.conditions,
        evidence: top(slow.evidence),
        gates: gatesFor(slow.sites),
        confidence: slow.conditions.length === 2 ? 'high' : 'moderate',
      });
    }
    if (events) {
      fire('lateralized_slowing', {
        label: label('Lateralized slowing', events),
        route: 'events',
        side: events.side,
        sites: events.sites,
        bands: events.bands,
        conditions: events.conditions,
        // the side-to-side power difference at the sites of the bursts, for context
        evidence: hasScores
          ? top(conditions.flatMap((c) => PAIRS.filter((p) => events.sites.includes(p[0]) || events.sites.includes(p[1])).flatMap((p) => events.bands.map((b) => ev(c, `asym.${b}.${pairKey(p)}`)))))
          : [],
        events: events.events,
        gates: gatesFor(events.sites),
        review: events.review,
        confidence: events.review === 'confirmed' ? 'high' : 'moderate',
        note:
          events.review === 'confirmed'
            ? 'The bursts were confirmed by the analyst.'
            : 'Detector flagged, not yet reviewed: open the bursts in the viewer and confirm or dismiss them.',
      });
    }
  }

  // ---- slow posterior rhythm ----
  let slowRhythm = false;
  if (!conditions.includes('ec')) {
    block.not_assessed.push({ id: 'slow_posterior_rhythm', reason: 'Needs an eyes-closed condition.' });
  } else {
    const S = CFG.slowPosteriorRhythm;
    const sites = POSTERIOR_PEAK_SITES.filter((s) => ok(s) && F.ec?.[`iaf.${s}`]);
    if (!sites.length) {
      block.not_assessed.push({ id: 'slow_posterior_rhythm', reason: 'No posterior site shows an alpha peak with eyes closed.' });
    } else {
      block.assessed.push('slow_posterior_rhythm');
      const mid = median(sites.map((s) => F.ec![`iaf.${s}`][0]));
      const zs = sites.map((s) => F.ec![`iaf.${s}`][1]).sort((a, b) => a - b);
      scores['slow_posterior_rhythm.hz'] = S.hz - mid;
      scores['slow_posterior_rhythm.z'] = zs.length >= S.sites ? -zs[S.sites - 1] : null;
      const byHz = S.hz - mid > threshold('slow_posterior_rhythm.hz');
      const byZ = zs.length >= S.sites && -zs[S.sites - 1] >= threshold('slow_posterior_rhythm.z');
      if (byHz || byZ) {
        const gate = vigilanceGate('ec');
        if (gate === 'fail') block.suppressed.push({ id: 'slow_posterior_rhythm', gate: 'vigilance', reason: drowsyFail });
        else {
          slowRhythm = true;
          fire('slow_posterior_rhythm', {
            label: `Posterior alpha peak at ${mid.toFixed(1)} Hz (median of ${sites.join(', ')})`,
            sites,
            bands: ['alpha'],
            conditions: ['ec'],
            evidence: [{ feature: 'iaf.posterior_median', condition: 'ec', value: round(mid), z: null }, ...sites.map((s) => ev('ec', `iaf.${s}`))],
            gates: { channel_quality: channelGate, vigilance: gate },
            confidence: byHz && byZ ? 'high' : 'moderate',
          });
        }
      }
    }
  }

  // ---- excess beta ----
  block.assessed.push('excess_beta');
  let excessBetaEc = false;
  {
    const B = CFG.excessBeta;
    const c: Condition = conditions.includes('ec') ? 'ec' : 'eo';
    const hits = usable.filter((ch) => (z(c, `rel.beta2.${ch}`) ?? -Infinity) >= B.z || (z(c, `rel.hibeta.${ch}`) ?? -Infinity) >= B.z);
    scores.excess_beta = hits.some((ch) => FRONTOCENTRAL.has(ch)) ? hits.length : 0;
    if (scores.excess_beta >= threshold('excess_beta')) {
      const emg = ['T7', 'T8'].filter((ch) => (z(c, `rel.lowgamma.${ch}`) ?? -Infinity) >= B.emgZ);
      if (emg.length) {
        block.suppressed.push({
          id: 'excess_beta',
          gate: 'emg',
          reason: `Fast activity is in excess at ${hits.length} channels, but so is 30-45 Hz power at ${emg.join(' and ')}: scalp muscle activity gives the same picture, so this is not reported as beta.`,
        });
      } else {
        excessBetaEc = c === 'ec';
        fire('excess_beta', {
          label: `Excess fast activity (15-30 Hz) at ${hits.length} channels, ${CONDITION_LABEL[c]}`,
          sites: hits,
          bands: ['beta2', 'hibeta'],
          conditions: [c],
          evidence: top(hits.flatMap((ch) => [ev(c, `rel.beta2.${ch}`), ev(c, `rel.hibeta.${ch}`)])),
          gates: { channel_quality: channelGate, emg: 'pass' },
          confidence: 'moderate',
          note: 'Ask about medication first: benzodiazepines and other sedatives produce this sign.',
        });
      }
    }
  }

  // ---- reduced posterior alpha ----
  if (!conditions.includes('ec')) {
    block.not_assessed.push({ id: 'reduced_posterior_alpha', reason: 'Needs an eyes-closed condition.' });
  } else {
    block.assessed.push('reduced_posterior_alpha');
    const R = CFG.reducedPosteriorAlpha;
    const hits = POSTERIOR_SITES.filter((s) => ok(s) && (z('ec', `rel.alpha1.${s}`) ?? Infinity) <= R.z && (z('ec', `rel.alpha2.${s}`) ?? Infinity) <= R.z);
    scores.reduced_posterior_alpha = hits.length;
    if (hits.length >= threshold('reduced_posterior_alpha')) {
      const gate = vigilanceGate('ec');
      if (gate === 'fail') block.suppressed.push({ id: 'reduced_posterior_alpha', gate: 'vigilance', reason: drowsyFail });
      else {
        fire('reduced_posterior_alpha', {
          sites: hits,
          bands: ['alpha1', 'alpha2'],
          conditions: ['ec'],
          evidence: top(hits.flatMap((s) => [ev('ec', `rel.alpha1.${s}`), ev('ec', `rel.alpha2.${s}`)])),
          gates: { channel_quality: channelGate, vigilance: gate },
          confidence: 'moderate',
        });
      }
    }
  }

  // ---- alpha coherence ----
  let coherenceLow = false;
  {
    const A = CFG.alphaCoherenceLow;
    const c: Condition = conditions.includes('ec') ? 'ec' : 'eo';
    const pairs = Object.keys(input.features[c] ?? {}).filter((k) => k.startsWith('coh.alpha.') && ok(...k.split('.').slice(2)));
    if (!pairs.length) {
      block.not_assessed.push({ id: 'alpha_coherence_low', reason: 'This analysis has no coherence z-scores.' });
    } else {
      block.assessed.push('alpha_coherence_low');
      const low = pairs.filter((k) => input.features[c]![k][1] <= A.z);
      scores.alpha_coherence_low = low.length / pairs.length;
      if (scores.alpha_coherence_low >= threshold('alpha_coherence_low')) {
        coherenceLow = true;
        fire('alpha_coherence_low', {
          label: `Alpha coherence below the cohort range in ${low.length} of ${pairs.length} channel pairs, ${CONDITION_LABEL[c]}`,
          sites: [...new Set(low.flatMap((k) => k.split('.').slice(2)))],
          bands: ['alpha'],
          conditions: [c],
          evidence: top(low.map((k) => ({ feature: k, condition: c, value: input.features[c]![k][0], z: input.features[c]![k][1] }))),
          gates: { channel_quality: channelGate, reference: 'average reference' },
          confidence: c === 'ec' ? 'moderate' : 'low',
          ...(c === 'eo' ? { note: 'Eyes-open coherence z-scores are the least repeatable.' } : {}),
        });
      }
    }
  }

  // ---- tier 2: screens built from the findings above ----
  block.assessed.push('cognitive_decline_like');
  {
    const K = CFG.cognitive;
    const c: Condition = conditions.includes('ec') ? 'ec' : 'eo';
    const lowRatio = ['occipital', 'parietal'].filter((r) => (z(c, `atr.${r}`) ?? Infinity) <= K.ratioZ);
    const lowLzc = usable.filter((ch) => (input.features[c]?.[`lzc.${ch}`]?.[1] ?? Infinity) <= K.lzcZ);
    const parts = [
      generalized && 'generalized slowing',
      slowRhythm && 'slow posterior rhythm',
      lowRatio.length > 0 && `low alpha/theta ratio (${lowRatio.join(', ')})`,
      reactivity.fired && !reactivity.state && 'reduced alpha reactivity',
      coherenceLow && 'low alpha coherence',
      lowLzc.length >= K.lzcChannels && `low signal complexity at ${lowLzc.length} channels`,
    ].filter((p): p is string => typeof p === 'string');
    scores.cognitive_decline_like = parts.length;
    if (parts.length >= threshold('cognitive_decline_like')) {
      fire('cognitive_decline_like', {
        sites: [],
        bands: [],
        conditions: [c],
        evidence: [...lowRatio.map((r) => ev(c, `atr.${r}`)), ...top(lowLzc.map((ch) => ({ feature: `lzc.${ch}`, condition: c, value: input.features[c]![`lzc.${ch}`][0], z: input.features[c]![`lzc.${ch}`][1] })), 4)],
        gates: { channel_quality: channelGate, vigilance: vigilanceGate(c) },
        confidence: 'low',
        components: parts,
      });
    }
  }

  block.assessed.push('inattentive_like');
  {
    const midlineTheta = (c: Condition) =>
      clusters.find((k) => k.condition === c && k.family === 'psdrel' && k.sign > 0 && k.hz[0] <= 7 && k.hz[1] >= 4 && (k.sites.includes('Fz') || k.sites.includes('Cz')));
    const hit = conditions
      .map((c) => ({ c, tbr: z(c, 'tbr.central'), cluster: midlineTheta(c) }))
      .filter((h) => h.tbr !== null && h.cluster)
      .sort((a, b) => b.tbr! - a.tbr!)[0];
    scores.inattentive_like = hit?.tbr ?? Math.max(-9, ...conditions.map((c) => Math.min(z(c, 'tbr.central') ?? -9, 0)));
    if (hit && hit.tbr! >= threshold('inattentive_like')) {
      const gate = vigilanceGate(hit.c);
      if (slowRhythm) {
        block.suppressed.push({ id: 'inattentive_like', gate: 'slow_posterior_rhythm', reason: 'The posterior rhythm is slow, and a slow alpha rhythm falls in the theta band: the theta/beta ratio cannot be read as theta here.' });
      } else if (gate === 'fail') {
        block.suppressed.push({ id: 'inattentive_like', gate: 'vigilance', reason: drowsyFail });
      } else {
        fire('inattentive_like', {
          sites: hit.cluster!.sites,
          bands: ['theta', 'beta2'],
          conditions: [hit.c],
          evidence: [ev(hit.c, 'tbr.central'), ev(hit.c, `psdrel.${hit.cluster!.peak.hz}.${hit.cluster!.peak.site}`)],
          gates: { channel_quality: channelGate, vigilance: gate, slow_posterior_rhythm: 'pass' },
          confidence: 'low',
          components: [`central theta/beta ratio z ${hit.tbr!.toFixed(2)}`, 'frontal-midline theta cluster'],
        });
      }
    }
  }

  block.assessed.push('hyperarousal_like');
  if (excessBetaEc) {
    if (vigilanceFired) {
      block.suppressed.push({ id: 'hyperarousal_like', gate: 'vigilance', reason: 'Excess fast activity with early drowsiness points to sedation more than to arousal.' });
    } else {
      fire('hyperarousal_like', {
        sites: block.fired.find((p) => p.id === 'excess_beta')?.sites ?? [],
        bands: ['beta2', 'hibeta'],
        conditions: ['ec'],
        evidence: block.fired.find((p) => p.id === 'excess_beta')?.evidence ?? [],
        gates: { channel_quality: channelGate, emg: 'pass', vigilance: vig?.has_alpha ? 'pass' : 'not assessed' },
        confidence: 'low',
        components: ['excess fast activity with eyes closed', 'no early drowsiness'],
      });
    }
  }

  finish();
  return { block, scores, clusterMass };

  function finish() {
    // What a z-score cannot find is said, not passed over in silence
    const epileptiform = results.event_detection?.coverage?.detectors?.some((d) => d.ran && /spike|sharp|epileptiform/i.test(d.name));
    if (!epileptiform) {
      block.not_assessed.push({
        id: 'epileptiform',
        reason: 'Sharp waves and other epileptiform activity cannot be found from z-scores, and no time-domain sharp-wave detector ran on this recording. Their absence here is not evidence that there are none.',
      });
    }
    if (results.events && slowingRan === false) {
      block.notices.push({ id: 'slowing_detector_not_run', message: 'The slowing detector did not run on this montage, so lateralized slowing was assessed from the spectra only.' });
    }
    if (suspect.size) {
      block.notices.push({
        id: 'channels_excluded',
        message: `Left out of every rule: ${block.suspect_channels.map((s) => `${s.channel} (${s.reason})`).join('; ')}.`,
        sites: [...suspect],
      });
    }
    // Quality and state first, then tier 1 by size of the deviation, then the screens
    const size = (p: FiredPattern) => Math.max(0, ...p.evidence.map((e) => Math.abs(e.z ?? 0)));
    const rank = (p: FiredPattern) => (p.id === 'vigilance_instability' ? 0 : p.tier === 1 ? 1 : 2);
    block.fired.sort((a, b) => rank(a) - rank(b) || size(b) - size(a));
  }
}

/** The `patterns` block of an analysis. */
export function detectPatterns(input: PatternInput): PatternsBlock {
  return evaluatePatterns(input).block;
}
