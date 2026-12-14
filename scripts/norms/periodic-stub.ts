// Stands in for lib/server/eeg/features/periodicArtifacts in the cohort runner only (see
// build.mjs). The engine's harmonic-comb detector does not return on some recordings: every
// ds004504 file tried beyond about 11 minutes (sub-025: 670 s finishes in 3 s, 690 s never does)
// and one 3-minute Dortmund file. It only reports what it finds unless removal is switched on,
// which the cohort runs never do, so no value the reference model uses depends on it.

import type { PeriodicArtifact } from '@/lib/analysis-results';

export function detectPeriodicArtifacts(notched: Float64Array[]): never[][] {
  return notched.map(() => []);
}

export function removePeriodicArtifacts(eeg: { data: Float64Array[] }): Float64Array[] {
  return eeg.data;
}

export function summarizePeriodicArtifacts(): PeriodicArtifact[] {
  return [];
}
