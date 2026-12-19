import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CATALOG } from '../catalog';
import { DEFAULT_THRESHOLDS, PATTERN_CONFIG } from '../config';
import calibration from '../cohort-calibration.json';
import { renderPatternDocs } from '../docs';

describe('pattern documentation and calibration', () => {
  it('docs/pattern-detection.md is the catalog as generated', () => {
    const page = readFileSync(path.resolve(__dirname, '../../../docs/pattern-detection.md'), 'utf8');
    expect(page).toBe(renderPatternDocs());
  });

  it('no pattern fires in more than 5% of the healthy reference cohort', () => {
    expect(calibration.n).toBeGreaterThan(500);
    const rates = calibration.fire_rates as Record<string, number>;
    for (const id of Object.keys(CATALOG)) {
      if (id === 'lateralized_attenuation' && !(id in rates)) continue; // assessed only when the asymmetry rule holds
      expect(rates[id], id).toBeLessThanOrEqual(PATTERN_CONFIG.maxCohortFireRate);
    }
  });

  it('a calibrated threshold is never looser than the default', () => {
    const thresholds = calibration.thresholds as Record<string, number>;
    for (const [key, fallback] of Object.entries(DEFAULT_THRESHOLDS)) expect(thresholds[key], key).toBeGreaterThanOrEqual(fallback);
  });
});
