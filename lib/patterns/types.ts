// The `patterns` block: what a recording shows against the reference cohort, as descriptive EEG
// findings first (tier 1) and phenotype screens second (tier 2). Patterns, never diagnoses.

import type { Condition } from '@/lib/analysis-results';

export type PatternId =
  | 'generalized_slowing'
  | 'lateralized_slowing'
  | 'lateralized_attenuation'
  | 'slow_posterior_rhythm'
  | 'reduced_alpha_reactivity'
  | 'excess_beta'
  | 'reduced_posterior_alpha'
  | 'alpha_coherence_low'
  | 'vigilance_instability'
  | 'deviation_cluster'
  | 'cognitive_decline_like'
  | 'inattentive_like'
  | 'hyperarousal_like';

export type GateResult = 'pass' | 'fail' | 'n/a' | string;

export interface PatternEvidence {
  feature: string;
  condition: Condition;
  value: number | null;
  /** null when the feature has no cohort z-score (no age given, or not in the model) */
  z: number | null;
}

export interface PatternReference {
  citation: string;
  url: string;
  /** what the source shows, in a sentence */
  finding: string;
}

export interface FiredPattern {
  id: PatternId;
  tier: 1 | 2;
  label: string;
  /** what the literature associates the finding with; never a diagnosis */
  associated_with: string;
  route?: 'spectral' | 'events' | 'both';
  side?: 'left' | 'right';
  sites: string[];
  bands: string[];
  conditions: Condition[];
  evidence: PatternEvidence[];
  events?: { id: string; start_s: number; end_s: number; side: string; channels: string[] }[];
  gates: Record<string, GateResult>;
  /** share of the healthy reference cohort this pattern fires in; null when the model carries no calibration */
  cohort_fire_rate: number | null;
  /** set on findings resting on detected events: whether the analyst has reviewed them */
  review?: 'unreviewed' | 'confirmed' | 'partly confirmed';
  confidence: 'low' | 'moderate' | 'high';
  /** a note the reader needs with the finding (state-related, removed by denoising, ...) */
  note?: string;
  /** tier 2: the tier 1 findings the screen rests on */
  components?: string[];
  references: PatternReference[];
}

export interface DeviationCluster {
  family: 'psdrel' | 'psd';
  condition: Condition;
  sign: 1 | -1;
  peak: { site: string; hz: number; z: number };
  sites: string[];
  /** lowest and highest 1 Hz bin (each bin covers hz to hz + 1) */
  hz: [number, number];
  /** number of site-and-bin features in the cluster, and the sum of their |z| */
  size: number;
  mass: number;
  /** share of healthy cohort recordings whose largest cluster of the same kind, over the same conditions, is at least this large */
  cohort_rate: number | null;
}

export interface PatternNotice {
  id: string;
  message: string;
  sites?: string[];
  bands?: string[];
}

export interface PatternsBlock {
  /** every pattern that was evaluated: a pattern missing from `fired` was assessed and did not fire */
  assessed: PatternId[];
  not_assessed: { id: string; reason: string }[];
  fired: FiredPattern[];
  /** the rule held but a gate failed, so it is not reported as a finding */
  suppressed: { id: PatternId; gate: string; reason: string }[];
  /** deviation clusters, largest peak first: the descriptive ranking of what differs from the cohort */
  clusters: DeviationCluster[];
  notices: PatternNotice[];
  state: {
    ec_awake_fraction: number | null;
    ec_drowsy_onset_s: number | null;
    /** true when the eyes-closed z-scores used here come from the awake epochs alone */
    ec_awake_only: boolean;
  };
  /** channels left out of every rule, and why */
  suspect_channels: { channel: string; reason: string }[];
  /** off by default, and why (research only) */
  not_reported: { id: string; reason: string; references: PatternReference[] }[];
  calibration: { model: string | null; cohort_n: number | null; percentile: number };
  disclaimer: string;
}

/** Cohort calibration carried by the reference model. */
export interface PatternCalibration {
  /** recordings the scores were computed on */
  n: number;
  /** firing threshold per score: max(default, cohort percentile) */
  thresholds: Record<string, number>;
  /** share of the cohort each pattern fires in at those thresholds */
  fire_rates: Partial<Record<PatternId, number>>;
  /**
   * Largest cluster mass per cohort recording and family, as 101 quantiles (0th to 100th
   * percentile): over the eyes-open condition, the eyes-closed condition, and both together for
   * recordings that have both. A recording is compared with the entry for the conditions it has.
   */
  cluster_mass: Partial<Record<Condition | 'both', Partial<Record<'psdrel' | 'psd', number[]>>>>;
}
