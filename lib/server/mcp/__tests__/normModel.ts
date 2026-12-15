import type { AnalysisResults, Condition } from '@/lib/analysis-results';
import { normFeatures } from '@/lib/server/norms/features';
import { forward, type FeatureFit, type NormModel } from '@/lib/server/norms/model';

/** A model whose median is each feature's own value, so every z is 0 unless a key is listed in `off`. */
export function modelFor(results: AnalysisResults | null, off: Record<string, number> = {}): NormModel {
  const conditions: NormModel['conditions'] = {};
  for (const c of ['eo', 'ec'] as Condition[]) {
    if (!results?.band_power?.[c]) continue;
    const features: Record<string, FeatureFit> = {};
    for (const [key, value] of Object.entries(normFeatures(results!, c))) {
      const t = forward(key, value);
      if (t !== null) features[key] = [t - (off[key] ?? 0), 0, 0, 1, 1, 0, 100];
    }
    conditions[c] = { n: 100, features };
  }
  return {
    version: 'vtest',
    created_at: '2026-12-15',
    engine: 'test',
    preprocessing: { high_pass_hz: 1, low_pass_hz: 45, epoch_duration: 2, reference: 'average', channels: [] },
    age_min: 18,
    age_max: 80,
    datasets: [{ id: 'd', name: 'Open dataset', license: 'CC0', citation: 'Author A. An open dataset. Journal (2024).', url: 'https://example.org/d', paper_url: 'https://doi.org/x', n: { ec: 100 }, age_min: 18, age_max: 80 }],
    conditions,
  };
}

