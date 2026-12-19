import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CATALOG } from '../catalog';
import { DEFAULT_THRESHOLDS, PATTERN_CONFIG } from '../config';
import calibration from '../cohort-calibration.json';
import linkedEars from '../cohort-calibration.linked-ears.json';
import { renderPatternDocs } from '../docs';

describe('pattern documentation and calibration', () => {
  it('docs/pattern-detection.md is the catalog as generated', () => {
    const page = readFileSync(path.resolve(__dirname, '../../../docs/pattern-detection.md'), 'utf8');
    expect(page).toBe(renderPatternDocs());
  });

  // the cohort on each reference has its own calibration
  describe.each([
    ['average', calibration],
    ['linked ears', linkedEars],
  ])('%s reference', (_name, cal) => {
    it('no pattern fires in more than 5% of the healthy reference cohort', () => {
      expect(cal.n).toBeGreaterThan(500);
      const rates = cal.fire_rates as Record<string, number>;
      for (const id of Object.keys(CATALOG)) expect(rates[id], id).toBeLessThanOrEqual(PATTERN_CONFIG.maxCohortFireRate);
    });

    it('a calibrated threshold is never looser than the default', () => {
      const thresholds = cal.thresholds as Record<string, number>;
      for (const [key, fallback] of Object.entries(DEFAULT_THRESHOLDS)) expect(thresholds[key], key).toBeGreaterThanOrEqual(fallback);
    });
  });
});
