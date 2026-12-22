import { describe, it, expect } from 'vitest';
import { applyCalibration, type NormCalibration } from '../calibration';
import { NORM_CHANNELS } from '../features';
import { expectedAt, type FeatureFit } from '../model';

const fit = (b0: number, b1 = 0, b2 = 0): FeatureFit => [b0, b1, b2, 0.3, 0.2, 0.1, 600];
const table = (shift: Record<string, [number, number, number]>) =>
  Object.fromEntries(Object.entries(shift).map(([band, c]) => [band, Object.fromEntries(NORM_CHANNELS.map((ch) => [ch, c]))]));
const cal = (abs: Record<string, [number, number, number]>, rel: Record<string, [number, number, number]> = {}): NormCalibration => ({
  target: 'other', condition: 'eo', reference: 'linked_ears', recordings: 40, people: 30, age_low: 18, age_high: 70, base_n: 600,
  shifts: { abs: table(abs), rel: table(rel) },
});

const fits: Record<string, FeatureFit> = { 'iaf.O1': fit(10), 'coh.alpha.O1.O2': fit(0), 'asym.theta.O1-O2': fit(0) };
for (const ch of NORM_CHANNELS) {
  for (let hz = 1; hz <= 45; hz++) {
    fits[`psd.${hz}.${ch}`] = fit(0);
    fits[`psdrel.${hz}.${ch}`] = fit(Math.log10(1 / 45));
  }
  for (const b of ['delta', 'theta', 'alpha1', 'alpha2', 'smr', 'beta2', 'hibeta', 'lowgamma']) {
    fits[`abs.${b}.${ch}`] = fit(1, 0.02);
    fits[`rel.${b}.${ch}`] = fit(-2);
  }
}
fits['tbr.frontal'] = fit(0.3);
fits['atr.occipital'] = fit(0.5);

describe('applyCalibration', () => {
  it('moves the expected value along the age curve of the table and leaves the spread alone', () => {
    const out = applyCalibration(fits, cal({ '4-8': [0.1, 0.02, 0.01] }), 18, 70);
    for (const key of ['abs.theta.O1', 'psd.5.Cz']) {
      for (const age of [20, 45, 68]) {
        const a = (age - 45) / 10;
        expect(expectedAt(out[key], age) - expectedAt(fits[key], age)).toBeCloseTo(0.1 + 0.02 * a + 0.01 * a * a, 4);
      }
      expect(out[key].slice(3)).toEqual(fits[key].slice(3));
    }
  });

  it('leaves alone what the table does not cover', () => {
    const out = applyCalibration(fits, cal({ '4-8': [0.1, 0, 0], '25-30': [0.2, 0, 0] }), 18, 70);
    for (const key of ['iaf.O1', 'coh.alpha.O1.O2', 'asym.theta.O1-O2', 'psd.30.Cz', 'abs.lowgamma.Cz', 'abs.delta.Cz', 'psd.8.Cz']) {
      expect(out[key], key).toEqual(fits[key]);
    }
  });

  it('a band split between two table bands takes the power-weighted shift of its bins', () => {
    const out = applyCalibration(fits, cal({ '18-25': [0, 0, 0], '25-30': [0.3, 0, 0] }), 18, 70);
    // 20-30 Hz with a flat spectrum: half of its bins are twice as strong (10^0.3)
    expect(out['abs.hibeta.Cz'][0] - 1).toBeCloseTo(Math.log10((1 + 10 ** 0.3) / 2), 4);
  });

  it('ratios move with the bands they are made of', () => {
    const out = applyCalibration(fits, cal({ '4-8': [0.1, 0, 0], '8-12': [0.25, 0, 0] }), 18, 70);
    expect(out['tbr.frontal'][0]).toBeCloseTo(0.4, 4);
    expect(out['atr.occipital'][0]).toBeCloseTo(0.65, 4);
  });

  it('relative power: the band moves on the logit scale and its bins by the same share', () => {
    const out = applyCalibration(fits, cal({}, { '4-8': [0.5, 0, 0] }), 18, 70);
    expect(out['rel.theta.Cz'][0]).toBeCloseTo(-1.5, 4);
    const share = 4 / 45;
    const moved = 1 / (1 + Math.exp(-(Math.log(share / (1 - share)) + 0.5)));
    expect(out['psdrel.5.Cz'][0]).toBeCloseTo(Math.log10(moved / 4), 4);
    expect(out['abs.theta.Cz']).toEqual(fits['abs.theta.Cz']);
  });
});
