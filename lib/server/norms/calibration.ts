// Moves the expected values of a fitted cohort towards an outside set of norms.
//
// The table holds, per band of that set and per channel, how far the cohort's curve has to move for
// its z-scores to agree: shift(age) = c0 + c1·a + c2·a², a = (age − AGE_CENTER) / AGE_SCALE, on the
// feature's model scale (log10 for absolute power, logit for relative power). Only the expected
// value moves. The spread stays the cohort's own: taking over the other set's narrower one made
// held-out agreement worse and flagged about 30% of the healthy cohort in delta.
//
// Mirror-image channels share one shift, so asymmetry features need none. Features the table says
// nothing about (alpha peak, coherence, complexity, networks, everything from 30 Hz up) are returned as
// they are.

import { BAND_NAMES, BANDS } from '@/lib/analysis-results';
import { CHANNEL_GROUPS } from '@/lib/server/eeg/features/types';
import { AGE_CENTER, AGE_SCALE, expectedAt, type FeatureFit } from './model';

type Coef = [number, number, number];
/** band as `<low>-<high>` in whole Hz → channel → shift coefficients */
type ShiftTable = Record<string, Record<string, Coef>>;

export interface NormCalibration {
  /** the norms calibrated to */
  target: string;
  condition: 'eo' | 'ec';
  reference: 'average' | 'linked_ears';
  recordings: number;
  people: number;
  age_low: number;
  age_high: number;
  /** size of the cohort the shifts were worked out against: they hold for those fits only */
  base_n: number;
  shifts: { abs: ShiftTable; rel: ShiftTable };
}

type Fits = Record<string, FeatureFit>;

const scaled = (age: number) => (age - AGE_CENTER) / AGE_SCALE;
const logit = (p: number) => Math.log(p / (1 - p));
const expit = (t: number) => 1 / (1 + Math.exp(-t));

/** Least-squares quadratic through (a, y); the ages are fixed, so three normal equations suffice. */
function quadratic(as: number[], ys: number[]): Coef {
  const M = [0, 1, 2].map((i) => [...[0, 1, 2].map((j) => as.reduce((s, a) => s + a ** (i + j), 0)), as.reduce((s, a, k) => s + a ** i * ys[k], 0)]);
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k];
    }
  }
  return [0, 1, 2].map((i) => M[i][3] / M[i][i]) as Coef;
}

export function applyCalibration(fits: Fits, cal: NormCalibration, ageMin: number, ageMax: number): Fits {
  const ages: number[] = [];
  for (let a = ageMin; a <= ageMax; a += 2) ages.push(a);
  const as = ages.map(scaled);

  const bandOf = (table: ShiftTable, hz: number) => Object.keys(table).find((b) => { const [lo, hi] = b.split('-').map(Number); return hz >= lo && hz < hi; });
  const shiftAt = (table: ShiftTable, hz: number, ch: string, age: number): number => {
    const c = table[bandOf(table, hz) ?? '']?.[ch];
    const a = scaled(age);
    return c ? c[0] + c[1] * a + c[2] * a * a : 0;
  };
  /** the cohort's typical value of a log10-modelled feature */
  const typical = (key: string, age: number) => (fits[key] ? 10 ** expectedAt(fits[key], age) : 0);
  const bins = ([lo, hi]: readonly [number, number]) => Array.from({ length: hi - lo }, (_, i) => lo + i);
  /** mean over the 1 Hz bins of a band, weighted by the cohort's typical power in each */
  const overBand = (band: readonly [number, number], ch: string, age: number, f: (hz: number) => number) => {
    let sum = 0;
    let weight = 0;
    for (const hz of bins(band)) {
      const w = typical(`psd.${hz}.${ch}`, age);
      sum += w * f(hz);
      weight += w;
    }
    return weight > 0 ? sum / weight : f(band[0]);
  };

  const absRatio = (band: readonly [number, number], ch: string, age: number) => overBand(band, ch, age, (hz) => 10 ** shiftAt(cal.shifts.abs, hz, ch, age));
  /** how much the average of `band` over a region moves, as a ratio */
  const regionRatio = (band: 'theta' | 'beta2' | 'alpha', chs: readonly string[], age: number) => {
    let before = 0;
    let after = 0;
    for (const ch of chs) {
      for (const b of band === 'alpha' ? (['alpha1', 'alpha2'] as const) : [band]) {
        const v = typical(`abs.${b}.${ch}`, age);
        before += v;
        after += v * absRatio(BANDS[b], ch, age);
      }
    }
    return before > 0 ? after / before : 1;
  };
  const relBinShift = (hz: number, ch: string, age: number) => {
    const band = bandOf(cal.shifts.rel, hz);
    if (!band) return 0;
    const [lo, hi] = band.split('-').map(Number);
    const share = bins([lo, hi]).reduce((s, b) => s + typical(`psdrel.${b}.${ch}`, age), 0);
    if (!(share > 0 && share < 1)) return 0;
    return Math.log10(expit(logit(share) + shiftAt(cal.shifts.rel, hz, ch, age)) / share);
  };

  const REGIONS: Record<string, readonly string[]> = CHANNEL_GROUPS;
  const shiftOf = (key: string): ((age: number) => number) | null => {
    const [family, what, ch] = key.split('.');
    switch (family) {
      case 'psd':
        return (age) => shiftAt(cal.shifts.abs, Number(what), ch, age);
      case 'psdrel':
        return (age) => relBinShift(Number(what), ch, age);
      case 'abs':
      case 'rel': {
        const name = BAND_NAMES.find((b) => b === what);
        if (!name) return null;
        return family === 'abs'
          ? (age) => Math.log10(absRatio(BANDS[name], ch, age))
          : (age) => overBand(BANDS[name], ch, age, (hz) => shiftAt(cal.shifts.rel, hz, ch, age));
      }
      case 'tbr':
        return (age) => Math.log10(regionRatio('theta', REGIONS[what], age) / regionRatio('beta2', REGIONS[what], age));
      case 'atr':
        return (age) => Math.log10(regionRatio('alpha', REGIONS[what], age) / regionRatio('theta', REGIONS[what], age));
      default:
        return null;
    }
  };

  const out: Fits = {};
  for (const [key, fit] of Object.entries(fits)) {
    const shift = shiftOf(key);
    if (!shift) {
      out[key] = fit;
      continue;
    }
    const d = quadratic(as, ages.map(shift));
    out[key] = [...fit] as FeatureFit;
    for (const i of [0, 1, 2]) out[key][i] = Number((fit[i] + d[i]).toPrecision(6));
  }
  return out;
}
