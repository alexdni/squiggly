import { describe, expect, it } from 'vitest';
import { BAND_NAMES, type AnalysisResults, type BandPower } from '@/lib/analysis-results';
import { CHANNELS_10_20 } from '@/lib/eeg-labels';
import { comparabilityIssue, normFeatures } from '../features';
import { buildReferenceComparison } from '../comparison';
import { compare, expectedAt, forward, inverse, normsFor, transformOf, type FeatureFit, type NormModel } from '../model';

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

  it('reads coherence per pair on the average reference and the Laplacian, skipping interpolated channels', () => {
    const channels = ['Fp1', 'Fp2', 'F7'];
    const matrices = (v: number) =>
      Object.fromEntries(['delta', 'theta', 'alpha', 'beta'].map((b) => [b, { channels, matrix: [[1, v, v / 2], [v, 1, v / 4], [v / 2, v / 4, 1]] }]));
    const r = {
      ...results(),
      connectivity: { eo: null, ec: { coherence: { n_epochs: 80, matrices: matrices(0.8) }, coherence_refs: { laplacian: { n_epochs: 80, matrices: matrices(0.2) } } } },
    } as unknown as AnalysisResults;
    const c = normFeatures(r, 'ec');
    expect(c['coh.alpha.Fp1.Fp2']).toBe(0.8);
    expect(c['coh.beta.Fp1.F7']).toBe(0.4);
    expect(c['cohlap.theta.Fp2.F7']).toBe(0.05);
    // never the pair the other way round, the diagonal, or a channel the matrix lacks
    expect(c['coh.alpha.Fp2.Fp1']).toBeUndefined();
    expect(c['coh.alpha.Fp1.Fp1']).toBeUndefined();
    expect(c['coh.alpha.Fp1.F3']).toBeUndefined();
    expect(transformOf('coh.alpha.Fp1.Fp2')).toBe('logit');
    expect(transformOf('cohlap.alpha.Fp1.Fp2')).toBe('logit');

    const interpolated = normFeatures({ ...r, qc_report: { interpolated_channels: ['Fp2'] } } as unknown as AnalysisResults, 'ec');
    expect(interpolated['coh.alpha.Fp1.Fp2']).toBeUndefined();
    expect(interpolated['coh.alpha.Fp1.F7']).toBe(0.4);
  });

  it('reads microstate duration, occurrence and coverage per class', () => {
    const r = {
      ...results(),
      microstates: {
        eo: { unavailable: 'too short' },
        ec: { templates: 't', seconds: 170, gev_total: 0.7, peaks_per_sec: 20, mean_fit: 0.8, classes: { A: { duration_ms: 70, occurrence_hz: 3.2, coverage: 0.22, gev: 0.15 } } },
      },
    } as unknown as AnalysisResults;
    const c = normFeatures(r, 'ec');
    expect(c['msdur.A']).toBe(70);
    expect(c['msocc.A']).toBe(3.2);
    expect(c['mscov.A']).toBe(0.22);
    expect(Object.keys(normFeatures(r, 'eo')).some((k) => k.startsWith('ms'))).toBe(false);
    expect(transformOf('msdur.A')).toBe('log10');
    expect(transformOf('msocc.A')).toBe('log10');
    expect(transformOf('mscov.A')).toBe('logit');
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
    const linkedEars = { ...results(), reference: { recorded: 'LE' as const, recorded_source: 'detected' as const, applied: 'linked_ears' as const } };
    // a linked-ears analysis is comparable when the model has a linked-ears cohort, and not otherwise
    expect(comparabilityIssue(linkedEars, 'ec')).toBeNull();
    expect(comparabilityIssue(linkedEars, 'ec', false)).toMatch(/no linked-ears version/);
    const asRecorded = { ...linkedEars, reference: { ...linkedEars.reference, applied: 'as_recorded' as const } };
    expect(comparabilityIssue(asRecorded, 'ec')).toMatch(/average and linked-ears references/);
  });
});

describe('buildReferenceComparison', () => {
  const fit: FeatureFit = [0, 0, 0, 1, 1, 0, 100];
  const model: NormModel = {
    version: 't',
    created_at: '',
    engine: 'e',
    preprocessing: { high_pass_hz: 1, low_pass_hz: 45, epoch_duration: 2, reference: 'average', channels: [...CHANNELS_10_20] },
    age_min: 18,
    age_max: 80,
    datasets: [],
    conditions: { ec: { n: 100, features: { 'coh.alpha.Fp1.Fp2': fit, 'iaf.O1': [10, 0, 0, 1, 1, 0, 100] } } },
  };
  const withCoherence = (n_epochs: number) =>
    ({
      ...results(),
      connectivity: {
        eo: null,
        ec: { coherence: { n_epochs, matrices: { alpha: { channels: ['Fp1', 'Fp2'], matrix: [[1, 0.5], [0.5, 1]] } } } },
      },
    }) as unknown as AnalysisResults;

  it('scores coherence pairs and the alpha peak curve at the age asked for', () => {
    const body = buildReferenceComparison(model, withCoherence(120), 40, 62);
    expect(body.age).toBe(40);
    expect(body.recording_age).toBe(62);
    // logit(0.5) = 0 on a fit centred at 0
    expect(body.conditions.ec?.features['coh.alpha.Fp1.Fp2']).toEqual([0.5, 0, expect.any(Number), 0.5, expect.any(Number)]);
    expect(body.conditions.ec?.coherence_note).toBeUndefined();
    expect(body.iaf_curves?.ec?.channels.O1.p50[0]).toBe(10);
  });

  it('warns when coherence comes from fewer epochs than the cohort has', () => {
    expect(buildReferenceComparison(model, withCoherence(41), null, 40).conditions.ec?.coherence_note).toMatch(/41 clean epochs/);
  });

  it('says why there are no scores', () => {
    expect(buildReferenceComparison(null, results(), 40, null)).toMatchObject({ available: false, conditions: {} });
    expect(buildReferenceComparison(model, results(), null, null).reason).toMatch(/Enter the age/);
    expect(buildReferenceComparison(model, results(), 12, null).reason).toMatch(/ages 18 to 80/);
    expect(buildReferenceComparison(model, null, 40, null).reason).toMatch(/no results/);
  });
});

describe('cohort by reference', () => {
  const average: FeatureFit = [10, 0, 0, 1, 1, 0, 100];
  const linked: FeatureFit = [9, 0, 0, 1, 1, 0, 80];
  const base: NormModel = {
    version: 'v5t',
    created_at: '',
    engine: 'e',
    preprocessing: { high_pass_hz: 1, low_pass_hz: 45, epoch_duration: 2, reference: 'average', channels: [...CHANNELS_10_20] },
    age_min: 18,
    age_max: 80,
    datasets: [{ id: 'a', name: 'A', license: '', citation: 'A', url: '', n: { ec: 100 }, age_min: 18, age_max: 80 }],
    conditions: { ec: { n: 100, features: { 'iaf.O1': average } } },
    patterns: { n: 100, thresholds: { generalized_slowing: 0.6 }, fire_rates: {}, cluster_mass: {} },
  };
  const withLinkedEars: NormModel = {
    ...base,
    references: {
      linked_ears: {
        note: 'mastoids stand in for the ears.',
        age_min: 20,
        age_max: 70,
        datasets: [{ id: 'b', name: 'B', license: '', citation: 'B', url: '', n: { ec: 80 }, age_min: 20, age_max: 70 }],
        conditions: { ec: { n: 80, features: { 'iaf.O1': linked, 'cohle.alpha.Fp1.Fp2': [0, 0, 0, 1, 1, 0, 80] } } },
        patterns: { n: 80, thresholds: { generalized_slowing: 0.7 }, fire_rates: {}, cluster_mass: {} },
      },
    },
  };
  const onLinkedEars = (): AnalysisResults =>
    ({
      ...results(),
      reference: { recorded: 'LE', recorded_source: 'declared', applied: 'linked_ears' },
      connectivity: {
        eo: null,
        ec: { coherence_refs: { linked_ears: { n_epochs: 90, matrices: { alpha: { channels: ['Fp1', 'Fp2'], matrix: [[1, 0.5], [0.5, 1]] } } } } },
      },
    }) as unknown as AnalysisResults;

  it('normsFor gives the cohort on the analysis reference, or none', () => {
    expect(normsFor(base, undefined)!.reference).toBe('average');
    expect(normsFor(base, 'linked_ears')).toBeNull();
    expect(normsFor(withLinkedEars, 'as_recorded')).toBeNull();
    const view = normsFor(withLinkedEars, 'linked_ears')!;
    expect(view).toMatchObject({ version: 'v5t', reference: 'linked_ears', age_min: 20, age_max: 70 });
    expect(view.conditions.ec!.n).toBe(80);
    expect(view.patterns!.thresholds.generalized_slowing).toBe(0.7);
    expect(normsFor(withLinkedEars, 'average')!.conditions.ec!.n).toBe(100);
  });

  it('a linked-ears analysis is scored against the linked-ears cohort, with its own age range and calibration', () => {
    const body = buildReferenceComparison(withLinkedEars, onLinkedEars(), 40, null);
    expect(body.model).toMatchObject({ reference: 'linked_ears', age_min: 20, age_max: 70, n: { ec: 80 } });
    expect(body.model!.datasets.map((d) => d.id)).toEqual(['b']);
    // the peak is 10.2 Hz: +1.2 against the linked-ears median of 9, where the average cohort would say +0.2
    expect(body.conditions.ec!.features['iaf.O1'][1]).toBe(1.2);
    expect(body.conditions.ec!.features['cohle.alpha.Fp1.Fp2'][1]).toBe(0);
    expect(body.notes.join(' ')).toMatch(/linked-ears cohort: mastoids stand in for the ears/);
    expect(body.patterns!.calibration).toMatchObject({ model: 'v5t', cohort_n: 80 });
    // an age the average cohort covers and the linked-ears cohort does not
    expect(buildReferenceComparison(withLinkedEars, onLinkedEars(), 75, null).reason).toMatch(/covers ages 20 to 70/);
    // the same recording analysed on the average reference still reads the average cohort
    const onAverage = buildReferenceComparison(withLinkedEars, results(), 40, null);
    expect(onAverage.model!.reference).toBe('average');
    expect(onAverage.conditions.ec!.features['iaf.O1'][1]).toBe(0.2);
    expect(onAverage.conditions.ec!.features['cohle.alpha.Fp1.Fp2']).toBeUndefined();
  });

  it('without a linked-ears cohort, a linked-ears analysis is told to use the average reference', () => {
    const body = buildReferenceComparison(base, onLinkedEars(), 40, null);
    expect(body.conditions.ec).toEqual({ issue: expect.stringMatching(/no linked-ears version/), features: {} });
    expect(body.patterns!.not_assessed.find((n) => n.id === 'generalized_slowing')!.reason).toMatch(/no linked-ears version/);
  });
});
