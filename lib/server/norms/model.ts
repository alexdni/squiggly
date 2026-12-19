// The reference-cohort model: for each feature, how its value changes with age in healthy adults
// and how far individuals spread around that. Fitted offline (scripts/norms/fit-norms.ts) from
// public datasets run through this app's own pipeline; stored in `reference_norm_models`.
//
// A feature is modelled on a transformed scale where it is roughly normal:
//   expected(age) = b0 + b1·a + b2·a²,  a = (age − AGE_CENTER) / AGE_SCALE
// and a recording's z-score is (transform(value) − expected) / sd. `sd` combines the spread between
// people at one site with the spread between sites (amplifier, cap, protocol), because a new
// recording comes from a device the cohort has not seen.

import type { Condition } from '@/lib/analysis-results';
import type { PatternCalibration } from '@/lib/patterns/types';

export const AGE_CENTER = 45;
export const AGE_SCALE = 10;

/** [b0, b1, b2, sd, sdWithin, sdSite, n] */
export type FeatureFit = [number, number, number, number, number, number, number];

export interface NormDataset {
  id: string;
  name: string;
  license: string;
  citation: string;
  /** where the dataset is published */
  url: string;
  /** the paper describing the dataset */
  paper_url?: string;
  /** which of the dataset's files went into the cohort */
  files?: string;
  n: Partial<Record<Condition, number>>;
  age_min: number;
  age_max: number;
}

/** The references a cohort exists on. Every model has the average reference; linked ears is optional. */
export type NormReference = 'average' | 'linked_ears';

/**
 * The cohort on another reference than the average: its own fits, pattern calibration, datasets
 * and age range, because not every dataset can be put on every reference.
 */
export interface NormReferenceModel {
  /** how the cohort recordings were brought to this reference */
  note: string;
  age_min: number;
  age_max: number;
  datasets: NormDataset[];
  conditions: Partial<Record<Condition, { n: number; features: Record<string, FeatureFit> }>>;
  patterns?: PatternCalibration;
}

export interface NormModel {
  version: string;
  created_at: string;
  /** engine and settings the cohort was analysed with; a recording analysed differently is not comparable */
  engine: string;
  preprocessing: { high_pass_hz: number; low_pass_hz: number; epoch_duration: number; reference: 'average'; channels: string[] };
  age_min: number;
  age_max: number;
  datasets: NormDataset[];
  conditions: Partial<Record<Condition, { n: number; features: Record<string, FeatureFit> }>>;
  /** how the pattern layer's scores are distributed in this cohort; absent on models fitted before it */
  patterns?: PatternCalibration;
  /** the cohort on other references; absent on models fitted before there was one */
  references?: Partial<Record<Exclude<NormReference, 'average'>, NormReferenceModel>>;
  /** set on the view `normsFor` returns: the reference these fits are on */
  reference?: NormReference;
}

/**
 * The model as one analysis reads it: the fits, calibration, datasets and age range of the cohort
 * on the reference the analysis was computed on. Null when the model has no cohort on it.
 */
export function normsFor(model: NormModel, applied: string | undefined): NormModel | null {
  // analyses from before the reference was recorded are average-referenced
  if (!applied || applied === 'average') return { ...model, reference: 'average' };
  const other = applied === 'linked_ears' ? model.references?.linked_ears : undefined;
  if (!other) return null;
  return { ...model, ...other, preprocessing: { ...model.preprocessing }, reference: 'linked_ears' };
}

export type Transform = 'log10' | 'logit' | 'identity';

/** Feature family (the part of the key before the first dot) → the scale it is modelled on. */
const TRANSFORMS: Record<string, Transform> = {
  abs: 'log10',
  rel: 'logit',
  psd: 'log10',
  psdrel: 'log10',
  tbr: 'log10',
  atr: 'log10',
  iaf: 'identity',
  lzc: 'identity',
  asym: 'identity',
  asympsd: 'identity',
  net: 'identity',
  coh: 'logit',
  cohlap: 'logit',
  cohle: 'logit',
  msdur: 'log10',
  msocc: 'log10',
  mscov: 'logit',
};

export function transformOf(key: string): Transform {
  return TRANSFORMS[key.slice(0, key.indexOf('.'))] ?? 'identity';
}

/** Value → model scale; null when the value cannot be placed on it (zero power, a missing peak). */
export function forward(key: string, v: number): number | null {
  if (!Number.isFinite(v)) return null;
  switch (transformOf(key)) {
    case 'log10':
      return v > 0 ? Math.log10(v) : null;
    case 'logit':
      return v > 0 && v < 1 ? Math.log(v / (1 - v)) : null;
    default:
      return v;
  }
}

export function inverse(key: string, t: number): number {
  switch (transformOf(key)) {
    case 'log10':
      return 10 ** t;
    case 'logit':
      return 1 / (1 + Math.exp(-t));
    default:
      return t;
  }
}

export function expectedAt(fit: FeatureFit, age: number): number {
  const a = (age - AGE_CENTER) / AGE_SCALE;
  return fit[0] + fit[1] * a + fit[2] * a * a;
}

/** 1.645 standard deviations: the 5th and 95th percentiles of a normal distribution. */
export const Z_P95 = 1.6449;

export interface Comparison {
  value: number;
  z: number;
  /** 5th, 50th and 95th percentile of the cohort at this age, in the feature's own unit */
  p5: number;
  p50: number;
  p95: number;
}

export function compare(key: string, fit: FeatureFit, value: number, age: number): Comparison | null {
  const t = forward(key, value);
  if (t === null || !(fit[3] > 0)) return null;
  const mu = expectedAt(fit, age);
  return {
    value,
    z: (t - mu) / fit[3],
    p5: inverse(key, mu - Z_P95 * fit[3]),
    p50: inverse(key, mu),
    p95: inverse(key, mu + Z_P95 * fit[3]),
  };
}
