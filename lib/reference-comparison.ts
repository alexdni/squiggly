// What GET /api/analyses/[id]/reference returns; shared by the route and the page section.

import type { Condition } from '@/lib/analysis-results';

/** [value, z, p5, p50, p95]; value and percentiles in the feature's own unit */
export type ComparedFeature = [number, number, number, number, number];

export interface ReferenceDataset {
  id: string;
  name: string;
  license: string;
  citation: string;
  url: string;
  n: Partial<Record<Condition, number>>;
  age_min: number;
  age_max: number;
}

export interface ReferenceComparisonResponse {
  /** false when no reference model is installed */
  available: boolean;
  model?: {
    version: string;
    age_min: number;
    age_max: number;
    n: Partial<Record<Condition, number>>;
    datasets: ReferenceDataset[];
  };
  /** the age the comparison was made for; null when none is known or it is outside the model's range */
  age: number | null;
  /** age stored on the recording, whatever was asked for */
  recording_age: number | null;
  /** why there is no comparison at all (no age, age out of range) */
  reason?: string;
  /** things that make the comparison less exact (different filter settings, for example) */
  notes: string[];
  conditions: Partial<Record<Condition, { issue?: string; features: Record<string, ComparedFeature> }>>;
  /** the cohort's alpha peak frequency across the modelled ages, per condition and channel (Hz) */
  iaf_curves?: Partial<Record<Condition, { ages: number[]; channels: Record<string, { p5: number[]; p50: number[]; p95: number[] }> }>>;
}

export { SUBJECT_AGE_MAX, SUBJECT_AGE_MIN } from '@/lib/subject-info';
