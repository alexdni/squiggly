import { describe, it, expect } from 'vitest';
import { McpUserError } from '@/lib/server/mcp/errors';
import { ZSCORE_MEASURE_NAMES, buildZScores } from '@/lib/server/mcp/zscores';
import { modelFor as modelOf } from './normModel';
import { makeInput, makeRecording, makeResults } from './fixtures';

const modelFor = (inp: { results: unknown }, off: Record<string, number> = {}) => modelOf(inp.results as never, off);
const input = (opts = {}) => makeInput(makeRecording({ condition_type: 'BOTH' }), makeResults(opts));

describe('buildZScores', () => {
  it('says why there is no comparison without a model or an age', () => {
    const inp = input();
    expect(buildZScores(inp, null, 40, {})).toMatchObject({ available: false });
    const noAge = buildZScores(inp, modelFor(inp), null, {}) as any;
    expect(noAge.available).toBe(false);
    expect(noAge.reason).toMatch(/Pass `age`/);
    expect((buildZScores(inp, modelFor(inp), null, { age: 95 }) as any).available).toBe(false);
    expect((buildZScores(inp, modelFor(inp), 12, {}) as any).reason).toMatch(/outside the cohort/);
  });

  it('uses the stored age without returning it, and echoes an age the caller gave', () => {
    const inp = input();
    const stored = buildZScores(inp, modelFor(inp), 43.3, {}) as any;
    expect(stored.available).toBe(true);
    expect(JSON.stringify(stored)).not.toContain('43.3');
    expect((buildZScores(inp, modelFor(inp), 43.3, { age: 30 }) as any).compared_at_age).toBe(30);
  });

  it('gives an overview per condition with the largest deviations first', () => {
    const inp = input();
    const out = buildZScores(inp, modelFor(inp, { 'rel.theta.Fz': 2.6, 'abs.alpha1.O1': -1.2 }), 40, {}) as any;
    expect(out.view).toBe('overview');
    expect(Object.keys(out.conditions).sort()).toEqual(['ec', 'eo']);
    const ec = out.conditions.ec;
    expect(ec.largest_overall[0]).toMatchObject({ feature: 'rel.theta.Fz', z: 2.6 });
    expect(ec.measures.band_power_relative).toMatchObject({ beyond_2: 1 });
    expect(ec.measures.band_power_absolute.largest[0].feature).toBe('abs.alpha1.O1');
    expect(ec.measures.microstates.features).toBeGreaterThan(0);
    expect(out.cohort.sources).toEqual(['Author A. An open dataset. Journal (2024).']);
    for (const m of Object.keys(ec.measures)) expect(ZSCORE_MEASURE_NAMES).toContain(m);
  });

  it('lists one measure, narrowed by band and channel, in pages', () => {
    const inp = input();
    const model = modelFor(inp, { 'rel.theta.Fz': 2.6 });
    const rel = buildZScores(inp, model, 40, { measure: 'band_power_relative' }) as any;
    expect(rel).toMatchObject({ view: 'measure', condition: 'ec', total: 19 * 8, page: 1, next_page: null, beyond_2: 1 });
    expect(rel.items[0]).toEqual({ feature: 'rel.theta.Fz', value: expect.any(Number), z: 2.6, p5: expect.any(Number), p50: expect.any(Number), p95: expect.any(Number) });
    const fz = buildZScores(inp, model, 40, { measure: 'band_power_relative', channel: 'fz', band: 'theta', condition: 'eo' }) as any;
    expect(fz.items.map((i: any) => i.feature)).toEqual(['rel.theta.Fz']);
    const psd = buildZScores(inp, model, 40, { measure: 'psd_absolute' }) as any;
    expect(psd.items).toHaveLength(200);
    expect(psd.next_page).toBe(2);
    const ms = buildZScores(inp, model, 40, { measure: 'microstates' }) as any;
    expect(ms.items.every((i: any) => /^ms(dur|occ|cov)\.[A-D]$/.test(i.feature))).toBe(true);
  });

  it('rejects an unknown measure, a missing condition and an empty match', () => {
    const inp = input({ conditions: ['eo'] });
    const model = modelFor(inp);
    expect(() => buildZScores(inp, model, 40, { measure: 'nope' })).toThrow(McpUserError);
    expect(() => buildZScores(inp, model, 40, { condition: 'ec' })).toThrow(/no ec comparison/);
    expect(() => buildZScores(inp, model, 40, { measure: 'alpha_peak', channel: 'Nope' })).toThrow(/No alpha_peak z-scores match/);
  });
});
