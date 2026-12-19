// What GET /api/analyses/[id]/reference returns; shared by the route and the page section.

import type { Condition } from '@/lib/analysis-results';
import type { PatternsBlock } from '@/lib/patterns/types';

/** [value, z, p5, p50, p95]; value and percentiles in the feature's own unit */
export type ComparedFeature = [number, number, number, number, number];

/**
 * Feature family of each coherence reference: `<family>.<band>.<chA>.<chB>`, chA before chB in
 * 10-20 order. Linked-ears coherence has z-scores only against the linked-ears cohort, which is
 * used for analyses computed on linked ears.
 */
export const COHERENCE_FAMILIES = { average: 'coh', laplacian: 'cohlap', linked_ears: 'cohle' } as const;

/** Cohort recordings have at least this many clean epochs in all but a handful of cases. */
export const COHERENCE_TYPICAL_MIN_EPOCHS = 60;

export interface ReferenceDataset {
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

export interface ReferenceComparisonResponse {
  /** false when no reference model is installed */
  available: boolean;
  model?: {
    version: string;
    /** the reference of the cohort the analysis was compared with */
    reference?: 'average' | 'linked_ears';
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
  conditions: Partial<
    Record<
      Condition,
      {
        issue?: string;
        features: Record<string, ComparedFeature>;
        /** why this condition's coherence z-scores should be read with care */
        coherence_note?: string;
      }
    >
  >;
  /**
   * What the recording shows against the cohort, as findings and screens (lib/patterns). Present
   * whenever the analysis has results: without an age it holds only what needs no cohort.
   */
  patterns?: PatternsBlock;
  /** the cohort's alpha peak frequency across the modelled ages, per condition and channel (Hz) */
  iaf_curves?: Partial<Record<Condition, { ages: number[]; channels: Record<string, { p5: number[]; p50: number[]; p95: number[] }> }>>;
}

export { SUBJECT_AGE_MAX, SUBJECT_AGE_MIN } from '@/lib/subject-info';
