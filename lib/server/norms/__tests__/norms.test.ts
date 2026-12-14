import { describe, expect, it } from 'vitest';
import { BAND_NAMES, type AnalysisResults, type BandPower } from '@/lib/analysis-results';
import { CHANNELS_10_20 } from '@/lib/eeg-labels';
import { comparabilityIssue, normFeatures } from '../features';
import { compare, expectedAt, forward, inverse, transformOf, type FeatureFit } from '../model';

const bandPower = (channels: readonly string[]): BandPower =>
  Object.fromEntries(
    channels.map((ch) => [ch, Object.fromEntries(BAND_NAMES.map((b, i) => [b, { absolute: i + 1, relative: (i + 1) / 36 }]))])
  ) as BandPower;

const results = (channels: readonly string[] = CHANNELS_10_20) =>
  ({
    qc_report: {},
    band_power: { eo: null, ec: bandPower(channels) },
    alpha_peak: { eo: null, ec: { O1: { peak_frequency: 10.2, peak_power: 5 }, O2: { peak_frequency: 0, peak_power: 0 } } },
    lzc: { eo: null, ec: { Cz: { lzc: 30, normalized_lzc: 3.1 } } },
    connectivity: { eo: null, ec: null },
    psd: { eo: null, ec: { freqs: [1, 1.5, 2, 10, 45], channels: { O1: [4, 6, 3, 9, 1] } } },
  }) as unknown as AnalysisResults;

describe('reference model', () => {
  it('models each family on its own scale and maps back', () => {
    expect(transformOf('abs.theta.Fz')).toBe('log10');
    expect(transformOf('rel.theta.Fz')).toBe('logit');
    expect(transformOf('iaf.O1')).toBe('identity');
    for (const [key, v] of [['abs.theta.Fz', 12.5], ['rel.theta.Fz', 0.31], ['iaf.O1', 9.8], ['psdrel.10.O1', 0.04]] as const) {
      expect(inverse(key, forward(key, v)!)).toBeCloseTo(v, 10);
    }
  });

  it('cannot place zero power or a share of exactly 1', () => {
    expect(forward('abs.theta.Fz', 0)).toBeNull();
    expect(forward('rel.theta.Fz', 1)).toBeNull();
    expect(forward('iaf.O1', NaN)).toBeNull();
  });

  it('follows the age curve and reports z with the 5th-95th percentile band', () => {
    // 10 Hz at 45, falling 0.2 Hz per decade, sd 1 Hz
    const fit: FeatureFit = [10, -0.2, 0, 1, 0.9, 0.44, 500];
    expect(expectedAt(fit, 45)).toBeCloseTo(10);
    expect(expectedAt(fit, 65)).toBeCloseTo(9.6);
    const c = compare('iaf.O1', fit, 8.6, 65)!;
    expect(c.z).toBeCloseTo(-1);
    expect(c.p50).toBeCloseTo(9.6);
    expect(c.p5).toBeCloseTo(9.6 - 1.6449, 3);
    expect(c.p95).toBeCloseTo(9.6 + 1.6449, 3);
  });

  it('gives percentiles in the original unit for log-modelled power', () => {
    const c = compare('abs.theta.Fz', [1, 0, 0, 0.5, 0.5, 0, 100], 100, 30)!;
    expect(c.z).toBeCloseTo(2);
    expect(c.p50).toBeCloseTo(10);
    expect(c.p95).toBeGreaterThan(c.p50);
  });
});

describe('normFeatures', () => {
  const f = normFeatures(results(), 'ec');

  it('reads band power, ratios and asymmetry for the condition', () => {
    expect(f['abs.delta.Fz']).toBe(1);
    expect(f['rel.theta.O1']).toBeCloseTo(2 / 36);
    // theta (2) over beta2 (6) on every channel
    expect(f['tbr.frontal']).toBeCloseTo(2 / 6);
    expect(f['asym.frontal_alpha']).toBeCloseTo(0);
  });

  it('bins the spectrum in 1 Hz steps and adds each bin share', () => {
    expect(f['psd.1.O1']).toBe(5); // 1 and 1.5 Hz
    expect(f['psd.2.O1']).toBe(3);
    expect(f['psdrel.10.O1']).toBeCloseTo(9 / (5 + 3 + 9 + 1));
    expect(f['psd.3.O1']).toBeUndefined();
  });

  it('leaves out a channel with no alpha peak', () => {
    expect(f['iaf.O1']).toBe(10.2);
    expect(f['iaf.O2']).toBeUndefined();
    expect(f['lzc.Cz']).toBe(3.1);
  });

  it('returns nothing for a condition with no data', () => {
    expect(normFeatures(results(), 'eo')).toEqual({});
  });
});

describe('comparabilityIssue', () => {
  it('accepts the 19 channels on the average reference', () => {
    expect(comparabilityIssue(results(), 'ec')).toBeNull();
    expect(comparabilityIssue({ ...results(), reference: { recorded: 'LE', recorded_source: 'detected', applied: 'average' } }, 'ec')).toBeNull();
  });

  it('refuses another channel set or another reference', () => {
    expect(comparabilityIssue(results(CHANNELS_10_20.slice(0, 8)), 'ec')).toMatch(/19 channels/);
    expect(comparabilityIssue(results([...CHANNELS_10_20, 'Oz']), 'ec')).toMatch(/19 channels/);
    expect(
      comparabilityIssue({ ...results(), reference: { recorded: 'LE', recorded_source: 'detected', applied: 'linked_ears' } }, 'ec')
    ).toMatch(/average reference/);
  });
});
