import { describe, expect, it } from 'vitest';
import { CHANNELS_10_20 } from '@/lib/eeg-labels';
import type { MicrostateTemplates } from '@/lib/microstate-templates';
import { fitMicrostates, gfpPeaks, microstateSignal, MICROSTATE_EDGE_SEC } from '../microstates';

const FS = 250;
const N_CH = CHANNELS_10_20.length;

// four maps that are orthogonal to each other and to the constant map
function maps(): number[][] {
  const out: number[][] = [];
  for (let k = 1; k <= 4; k++) {
    out.push(CHANNELS_10_20.map((_, c) => Math.cos((2 * Math.PI * k * c) / N_CH)));
  }
  return out;
}
const TEMPLATES: MicrostateTemplates = { classes: ['A', 'B', 'C', 'D'], maps: maps() };

/** `blocks` of [class index, seconds]: a 10 Hz oscillation of that class's map, polarity alternating. */
function recording(blocks: [number, number][]): Float64Array[] {
  const n = Math.round(blocks.reduce((s, b) => s + b[1], 0) * FS);
  const data = CHANNELS_10_20.map(() => new Float64Array(n));
  let t = 0;
  for (const [k, sec] of blocks) {
    const len = Math.round(sec * FS);
    for (let i = 0; i < len; i++, t++) {
      const amp = 10 * Math.sin((2 * Math.PI * 10 * t) / FS);
      for (let c = 0; c < N_CH; c++) data[c][t] = amp * TEMPLATES.maps[k][c] + 5; // + a common offset
    }
  }
  return data;
}

const labels = [...CHANNELS_10_20];
const all = (n: number) => new Uint8Array(n).fill(1);

describe('microstates', () => {
  it('recovers which map holds, for how long, and how often', () => {
    // 0.2 s per state, cycling A B C D, for 40 s
    const blocks: [number, number][] = [];
    for (let i = 0; i < 200; i++) blocks.push([i % 4, 0.2]);
    const data = recording(blocks);
    const signal = microstateSignal(labels, data, FS, all(data[0].length), { start: 0, end: 40 })!;
    const fit = fitMicrostates(signal, TEMPLATES)!;
    expect(fit.seconds).toBeCloseTo(40 - 2 * MICROSTATE_EDGE_SEC, 1);
    for (const name of TEMPLATES.classes) {
      const c = fit.classes[name];
      expect(c.coverage).toBeCloseTo(0.25, 1);
      expect(c.duration_ms).toBeGreaterThan(170);
      expect(c.duration_ms).toBeLessThan(230);
      expect(c.occurrence_hz).toBeCloseTo(1.25, 1);
      // duration x occurrence = coverage
      expect((c.duration_ms / 1000) * c.occurrence_hz).toBeCloseTo(c.coverage, 6);
    }
    expect(fit.gev_total).toBeGreaterThan(0.9);
    expect(fit.mean_fit).toBeGreaterThan(0.95);
    // a 10 Hz oscillation has a field-strength peak every half cycle
    expect(fit.peaks_per_sec).toBeCloseTo(20, 0);
  });

  it('ignores polarity and a signal common to every channel', () => {
    const data = recording([[2, 20]]);
    const signal = microstateSignal(labels, data, FS, all(data[0].length), { start: 0, end: 20 })!;
    const fit = fitMicrostates(signal, TEMPLATES)!;
    expect(fit.classes.C.coverage).toBeCloseTo(1, 6);
    expect(fit.classes.C.occurrence_hz).toBeLessThan(0.1);
  });

  it('uses only kept stretches inside the condition', () => {
    const data = recording([[0, 10], [1, 10], [2, 10]]);
    const keep = all(data[0].length);
    keep.fill(0, 10 * FS, 20 * FS); // the B block was rejected
    const signal = microstateSignal(labels, data, FS, keep, { start: 0, end: 30 })!;
    expect(signal.runs).toHaveLength(2);
    const fit = fitMicrostates(signal, TEMPLATES)!;
    expect(fit.classes.B.coverage).toBeLessThan(0.02);
    expect(fit.seconds).toBeCloseTo(20 - 4 * MICROSTATE_EDGE_SEC, 1);
    // every peak lies inside a run
    const peaks = gfpPeaks(signal);
    for (let p = 0; p < peaks.index.length; p++) {
      const [a, b] = signal.runs[peaks.run[p]];
      expect(peaks.index[p]).toBeGreaterThanOrEqual(a);
      expect(peaks.index[p]).toBeLessThan(b);
    }
  });

  it('does not fit without the full 10-20 montage or with too little data', () => {
    const data = recording([[0, 10]]);
    expect(microstateSignal(labels.slice(1), data.slice(1), FS, all(data[0].length), { start: 0, end: 10 })).toBeNull();
    const signal = microstateSignal(labels, data, FS, all(data[0].length), { start: 0, end: 10 })!;
    expect(fitMicrostates(signal, TEMPLATES, 60)).toBeNull();
    const none = microstateSignal(labels, data, FS, new Uint8Array(data[0].length), { start: 0, end: 10 })!;
    expect(fitMicrostates(none, TEMPLATES)).toBeNull();
  });

  it('reads channels by name, whatever their order in the recording', () => {
    const data = recording([[1, 20]]);
    const order = labels.map((_, i) => i).reverse();
    const signal = microstateSignal(order.map((i) => labels[i]), order.map((i) => data[i]), FS, all(data[0].length), { start: 0, end: 20 })!;
    expect(fitMicrostates(signal, TEMPLATES)!.classes.B.coverage).toBeCloseTo(1, 6);
  });
});
