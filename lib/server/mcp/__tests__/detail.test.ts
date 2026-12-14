import { describe, it, expect } from 'vitest';
import { buildDetail } from '@/lib/server/mcp/detail';
import { McpUserError } from '@/lib/server/mcp/errors';
import { LEAKY_WARNINGS, SECRETS, makeEvent, makeInput, makeRecording, makeResults } from './fixtures';

const rec = () => makeRecording({ condition_type: 'BOTH' });
const input = (opts = {}, over = {}) => makeInput(rec(), makeResults(opts), over);
const dump = (o: unknown) => JSON.stringify(o);

describe('buildDetail', () => {
  it('rejects an unknown section', () => {
    expect(() => buildDetail(input(), 'nope' as never, {})).toThrow(McpUserError);
    expect(() => buildDetail(input(), 'nope' as never, {})).toThrow(/Unknown section/);
  });

  it('refuses analyses that are not ready', () => {
    expect(() => buildDetail(input({}, { status: 'processing' }), 'psd', {})).toThrow(/still processing/);
    expect(() => buildDetail(input({}, { status: 'failed' }), 'psd', {})).toThrow(/failed/);
    expect(() => buildDetail(input({ legacy: true }), 'psd', {})).toThrow(/Re-Analyze in Squiggly/);
  });

  describe('band_power', () => {
    it('lists every channel and band for a condition, abs and rel', () => {
      const out = buildDetail(input(), 'band_power', { condition: 'ec' }) as any;
      expect(out.condition).toBe('ec');
      expect(Object.keys(out.channels)).toHaveLength(19);
      expect(Object.keys(out.channels.Fz)).toHaveLength(8);
      expect(out.channels.Fz.alpha1).toEqual({ abs: expect.any(Number), rel: expect.any(Number) });
    });
    it('defaults to ec and falls back to eo; filters by channel', () => {
      expect((buildDetail(input({ conditions: ['eo'] }), 'band_power', {}) as any).condition).toBe('eo');
      const out = buildDetail(input(), 'band_power', { channel: 'Cz' }) as any;
      expect(Object.keys(out.channels)).toEqual(['Cz']);
      expect(() => buildDetail(input(), 'band_power', { channel: 'Nope' })).toThrow(/Valid channels: .*Cz/);
      expect(() => buildDetail(input({ conditions: ['eo'] }), 'band_power', { condition: 'ec' })).toThrow(/ec/);
    });
    it('honors the band filter', () => {
      const out = buildDetail(input(), 'band_power', { band: 'theta' }) as any;
      expect(Object.keys(out.channels)).toHaveLength(19);
      for (const bands of Object.values(out.channels)) expect(Object.keys(bands as object)).toEqual(['theta']);
      expect(out.band).toBe('theta');
      expect(() => buildDetail(input(), 'band_power', { band: 'gamma9' })).toThrow(/Valid bands: .*alpha1/);
    });
    it('honors the region filter, alone or with a channel', () => {
      const out = buildDetail(input(), 'band_power', { region: 'occipital' }) as any;
      expect(Object.keys(out.channels).sort()).toEqual(['O1', 'O2']);
      expect(out.region).toBe('occipital');
      expect(Object.keys(out.channels.O1)).toHaveLength(8);
      const one = buildDetail(input(), 'band_power', { region: 'occipital', channel: 'O2', band: 'alpha1' }) as any;
      expect(one.channels).toEqual({ O2: { alpha1: expect.any(Object) } });
      expect(() => buildDetail(input(), 'band_power', { region: 'nowhere' })).toThrow(/Valid regions: .*frontal/);
      expect(() => buildDetail(input(), 'band_power', { region: 'occipital', channel: 'Fz' })).toThrow(/not in the occipital region/);
    });
  });

  describe('connectivity', () => {
    it('returns at most 200 pairs, sorted descending, default alpha', () => {
      const out = buildDetail(input({ connectivityPairs: 300 }), 'connectivity', {}) as any;
      expect(out.band).toBe('alpha');
      expect(out.total_pairs).toBe(300);
      expect(out.pairs).toHaveLength(200);
      const v = out.pairs.map((p: any) => p.value);
      expect([...v].sort((a, b) => b - a)).toEqual(v);
      expect(Object.keys(out.pairs[0]).sort()).toEqual(['ch1', 'ch2', 'value']);
    });
    it('rejects an unknown band, listing valid ones', () => {
      expect(() => buildDetail(input(), 'connectivity', { band: 'gamma' })).toThrow(/delta, theta, alpha, beta/);
    });
  });

  describe('psd', () => {
    it('averages 0.25 Hz data into 45 one-Hz bins starting at 1-2 Hz', () => {
      const out = buildDetail(input({ psdStepHz: 0.25 }), 'psd', { channel: 'Cz' }) as any;
      expect(out.bins).toHaveLength(45);
      expect(out.bins[0]).toMatchObject({ hz_lo: 1, hz_hi: 2 });
      expect(out.bins[44].hz_lo).toBe(45);
      // 1.0, 1.25, 1.5, 1.75 averaged: 10/(1+f) + 0.01 * channel index (Cz)
      expect(out.bins[0].power).toBeGreaterThan(out.bins[1].power);
    });
    it('averages a region over its channels', () => {
      const out = buildDetail(input(), 'psd', { region: 'occipital', condition: 'eo' }) as any;
      expect(out.region).toBe('occipital');
      expect(out.bins).toHaveLength(45);
      expect(() => buildDetail(input(), 'psd', { region: 'nowhere' })).toThrow(/frontal/);
    });
    it('needs a channel or region, and a known channel', () => {
      expect(() => buildDetail(input(), 'psd', {})).toThrow(McpUserError);
      expect(() => buildDetail(input(), 'psd', { channel: 'Nope' })).toThrow(/Valid channels/);
    });
  });

  describe('events', () => {
    it('pages 100 at a time, 1-based, with next_page', () => {
      const events = Array.from({ length: 250 }, () => makeEvent());
      const i = input({ events });
      const p0 = buildDetail(i, 'events', {}) as any;
      expect(p0.page).toBe(1);
      expect(p0.items).toHaveLength(100);
      expect(p0.next_page).toBe(2);
      expect(p0.total).toBe(250);
      expect(buildDetail(i, 'events', { page: 1 })).toEqual(p0);
      const p2 = buildDetail(i, 'events', { page: 2 }) as any;
      expect(p2.items).toHaveLength(100);
      expect(p2.items[0].id).not.toBe(p0.items[0].id);
      expect(p2.next_page).toBe(3);
      expect((buildDetail(i, 'events', { page: 3 }) as any).items).toHaveLength(50);
      expect((buildDetail(i, 'events', { page: 3 }) as any).next_page).toBeNull();
      expect(dump(p0)).not.toContain(SECRETS.evidence);
      expect(Object.keys(p0.items[0]).sort()).toEqual(
        ['category', 'channels', 'condition', 'confidence', 'end_s', 'handling', 'id', 'pattern', 'review', 'start_s'],
      );
    });
    it('page 1 with fewer than 100 events returns all of them', () => {
      const events = Array.from({ length: 7 }, () => makeEvent());
      const out = buildDetail(input({ events }), 'events', { page: 1 }) as any;
      expect(out.items).toHaveLength(7);
      expect(out.page).toBe(1);
      expect(out.next_page).toBeNull();
    });
    it('applies review decisions from config', () => {
      const e = makeEvent({ category: 'epileptiform' });
      const i = input({ events: [e] }, { config: { event_reviews: { [e.id]: 'confirmed' } } });
      expect((buildDetail(i, 'events', {}) as any).items[0].review).toBe('confirmed');
    });
  });

  describe('sloreta', () => {
    it('returns band stats per condition without engine internals', () => {
      const out = buildDetail(input({ sloreta: true }), 'sloreta', {}) as any;
      expect(Object.keys(out.conditions.eo)).toHaveLength(8);
      expect(out.conditions.ec.delta).toMatchObject({ max: 3.14, mean: 1.23, peak: { region: 'left frontal', mni: [-32.4, 18.6, 44.2] } });
      const s = dump(out);
      for (const bad of ['kernel_id', 'head_model_id', 'values_path', 'spectra_path', SECRETS.kernelId, SECRETS.headModelId, 'visuals/']) {
        expect(s).not.toContain(bad);
      }
    });
    it('explains when sLORETA is absent', () => {
      expect(() => buildDetail(input(), 'sloreta', {})).toThrow(McpUserError);
    });
  });

  describe('hrv', () => {
    it('gives the summary and downsamples each series to at most 120 points', () => {
      const out = buildDetail(input({ hrv: true, hrvSeriesLength: 1000 }), 'hrv', {}) as any;
      expect(out.summary.rmssd_ms).toBe(39.9);
      expect(out.series.nn_ms.t).toHaveLength(120);
      expect(out.series.nn_ms.v).toHaveLength(120);
      expect(out.series.nn_ms.t[0]).toBeLessThan(out.series.nn_ms.t[1]);
    });
    it('keeps short series as they are', () => {
      const out = buildDetail(input({ hrv: true }), 'hrv', {}) as any;
      expect(out.series.nn_ms).toEqual({ t: [0, 1, 2], v: [850, 860, 855] });
    });
  });

  describe('qc', () => {
    it('returns the quality block, capped spans and bad channels with reasons', () => {
      const spans: [number, number][] = Array.from({ length: 300 }, (_, k) => [k, k + 0.5]);
      const out = buildDetail(
        input({ warnings: LEAKY_WARNINGS, timeline: { spans, bad_channels: [{ label: 'T7', reasons: ['flat'], interpolated: true }] } }),
        'qc',
        {},
      ) as any;
      expect(out.quality.confidence).toBeDefined();
      expect(out.rejected_spans).toHaveLength(200);
      expect(out.rejected_spans_total).toBe(300);
      expect(out.bad_channels).toEqual([{ label: 'T7', reasons: ['flat'], interpolated: true }]);
      const s = dump(out);
      expect(s).not.toMatch(/https?:\/\//);
      expect(s).not.toContain(SECRETS.kernelId);
    });
    it('sanitizes and caps bad-channel labels and reasons', () => {
      const reasons = ['see https://storage.example.test/x.edf', '/var/task/x/KERN_SECRET.bin', 'x'.repeat(200), ...Array.from({ length: 20 }, (_, k) => `flat ${k}`)];
      const bad = [
        { label: 'T7', reasons, interpolated: true },
        { label: '../etc', reasons: ['flat'], interpolated: false },
        ...Array.from({ length: 80 }, (_, k) => ({ label: `C${k}`, reasons: [], interpolated: false })),
      ];
      const out = buildDetail(input({ timeline: { spans: [], bad_channels: bad } }), 'qc', {}) as any;
      expect(out.bad_channels).toHaveLength(64);
      expect(out.bad_channels.map((b: any) => b.label)).not.toContain('../etc');
      const t7 = out.bad_channels[0];
      expect(t7.reasons.length).toBeLessThanOrEqual(10);
      expect(t7.reasons.every((r: string) => r.length > 0 && r.length <= 80)).toBe(true);
      const s = dump(out.bad_channels);
      for (const bad of ['http', 'storage.example', '/var/task', 'KERN_SECRET', '../etc']) expect(s).not.toContain(bad);
    });
    it('works without a timeline', () => {
      const out = buildDetail(input(), 'qc', {}) as any;
      expect(out.rejected_spans).toEqual([]);
    });
  });

  it('never leaks identifying data from any section', () => {
    const i = input({ hrv: true, sloreta: true, events: [makeEvent()], warnings: LEAKY_WARNINGS });
    for (const section of ['band_power', 'connectivity', 'events', 'sloreta', 'hrv', 'qc'] as const) {
      const s = dump(buildDetail(i, section, {}));
      for (const v of Object.values(SECRETS)) expect(s).not.toContain(v);
    }
    expect(dump(buildDetail(i, 'psd', { channel: 'Fz' }))).not.toContain(SECRETS.filename);
  });
});

describe('buildDetail: sections added for full metric coverage', () => {
  const screens = () => input({ screens: true, events: [makeEvent()] });

  it('coherence lists every pair on the chosen reference, strongest first, with paging and a channel filter', () => {
    const out = buildDetail(input(), 'coherence', {}) as any;
    expect(out).toMatchObject({ condition: 'ec', band: 'alpha', reference: 'average', n_epochs: 50, chance_level: 0.02, total_pairs: 171, page: 1, next_page: null });
    expect(out.available_references).toEqual(['average', 'linked_ears', 'laplacian']);
    expect(out.pairs).toHaveLength(171);
    expect(out.pairs[0].value).toBeGreaterThanOrEqual(out.pairs[170].value);

    const lap = buildDetail(input(), 'coherence', { reference: 'laplacian', band: 'theta', condition: 'eo', channel: 'Fz' }) as any;
    expect(lap).toMatchObject({ reference: 'laplacian', band: 'theta', condition: 'eo', channel: 'Fz', total_pairs: 18 });
    expect(lap.pairs.every((p: any) => p.ch1 === 'Fz' || p.ch2 === 'Fz')).toBe(true);
    // the references differ: linked ears sits 0.2 above the Laplacian in the fixture
    const le = buildDetail(input(), 'coherence', { reference: 'linked_ears', band: 'theta', condition: 'eo', channel: 'Fz' }) as any;
    expect(le.pairs[0].value).toBeGreaterThan(lap.pairs[0].value);

    expect(() => buildDetail(input(), 'coherence', { reference: 'mastoid' })).toThrow(/average, linked_ears, laplacian/);
    expect(() => buildDetail(input(), 'coherence', { channel: 'Nope' })).toThrow(/Valid channels/);
    expect(() => buildDetail(input(), 'coherence', { band: 'gamma' })).toThrow(/Valid bands/);
  });

  it('coherence says which references exist when the asked one is absent', () => {
    const i = input();
    delete (i.results!.connectivity.ec as any).coherence_refs;
    expect(() => buildDetail(i, 'coherence', { reference: 'laplacian' })).toThrow(/Available references: average/);
    delete (i.results!.connectivity.ec as any).coherence;
    delete (i.results!.connectivity.eo as any).coherence;
    delete (i.results!.connectivity.eo as any).coherence_refs;
    expect(() => buildDetail(i, 'coherence', {})).toThrow(/no coherence/);
  });

  it('connectivity pages past 200 pairs and filters by channel', () => {
    const big = input({ connectivityPairs: 450 });
    const p1 = buildDetail(big, 'connectivity', {}) as any;
    expect(p1).toMatchObject({ total_pairs: 450, page: 1, next_page: 2, measure: 'wPLI' });
    expect(p1.pairs).toHaveLength(200);
    const p3 = buildDetail(big, 'connectivity', { page: 3 }) as any;
    expect(p3.pairs).toHaveLength(50);
    expect(p3.next_page).toBeNull();
    expect((buildDetail(input(), 'connectivity', { channel: 'O1' }) as any).total_pairs).toBe(18);
  });

  it('network gives the per-channel and per-region values for every band, or one', () => {
    const out = buildDetail(input(), 'network', {}) as any;
    expect(Object.keys(out.bands)).toEqual(['delta', 'theta', 'alpha', 'beta']);
    expect(out.bands.alpha).toMatchObject({ global_efficiency: 0.432, small_worldness: 1.43 });
    expect(Object.keys(out.bands.alpha.clustering_by_channel)).toHaveLength(19);
    expect(Object.keys(out.bands.alpha.node_strength)).toHaveLength(19);
    expect(out.bands.alpha.regional_connectivity).toEqual({ frontal: 0.3, central: 0.31, parietal: 0.32, occipital: 0.33, temporal: 0.34 });
    expect(Object.keys((buildDetail(input(), 'network', { band: 'beta' }) as any).bands)).toEqual(['beta']);
  });

  it('alpha_peak and complexity cover every channel with both of their values', () => {
    const peak = buildDetail(input(), 'alpha_peak', { condition: 'eo' }) as any;
    expect(Object.keys(peak.channels)).toHaveLength(19);
    expect(peak.channels.Fp1).toEqual({ peak_hz: 9.8, peak_power: 5 });
    expect(peak.mean_hz).toBeCloseTo(9.9, 1);
    expect(peak.posterior_mean_hz).not.toBeNull();

    const lzc = buildDetail(input(), 'complexity', {}) as any;
    expect(Object.keys(lzc.channels)).toHaveLength(19);
    expect(lzc.channels.Fp1).toEqual({ lzc: 30, normalized: 0.7 });
  });

  it('microstates gives each class per condition, or says why there are none', () => {
    const withMs = input();
    const ms = (withMs.results as any).microstates;
    const first = Object.keys(ms)[0];
    const both = buildDetail(withMs, 'microstates', {}) as any;
    expect(both.conditions[first].seconds_analysed).toBe(172);
    expect(both.conditions[first].variance_explained).toBe(0.681);
    expect(both.conditions[first].classes.C).toEqual({ duration_ms: 71.2, occurrence_per_s: 3.21, coverage: 0.25, variance_explained: 0.17 });
    expect(Object.keys((buildDetail(withMs, 'microstates', { condition: first as 'eo' | 'ec' }) as any).conditions)).toEqual([first]);
    expect(JSON.stringify(both)).not.toContain('templates');

    ms[first] = { unavailable: 'Microstates need at least 60 seconds of clean data in this condition.' };
    expect((buildDetail(withMs, 'microstates', {}) as any).conditions[first]).toEqual({ unavailable: 'Microstates need at least 60 seconds of clean data in this condition.' });

    delete (withMs.results as any).microstates;
    expect(() => buildDetail(withMs, 'microstates', {})).toThrow(/Re-analyzing/);
  });

  it('psd_map gives every channel in the same 1 Hz bins as psd', () => {
    const map = buildDetail(input(), 'psd_map', { condition: 'eo' }) as any;
    expect(map.hz_lo).toHaveLength(45);
    expect(map.hz_lo[0]).toBe(1);
    expect(Object.keys(map.channels)).toHaveLength(19);
    const one = buildDetail(input(), 'psd', { condition: 'eo', channel: 'Cz' }) as any;
    expect(map.channels.Cz).toEqual(one.bins.map((b: any) => b.power));
    expect(Object.keys((buildDetail(input(), 'psd_map', { region: 'occipital' }) as any).channels)).toEqual(['O1', 'O2']);
  });

  it('spectrogram bins one channel to 1 Hz and at most 40 time steps', () => {
    const out = buildDetail(input(), 'spectrogram', { channel: 'Fp1', condition: 'eo' }) as any;
    expect(out).toMatchObject({ channel: 'Fp1', condition: 'eo', units: 'dB', bin_width_hz: 1 });
    expect(out.times_s).toHaveLength(40);
    expect(out.power_db).toHaveLength(40);
    expect(out.power_db[0]).toHaveLength(45);
    // fixture power is t - f: the first step averages frames 0 and 1 (t 0, 1), bin 1-2 Hz holds 1.0 and 1.5 Hz
    expect(out.power_db[0][0]).toBe(-0.75);
    expect(out.times_s[0]).toBe(1);
    expect(() => buildDetail(input(), 'spectrogram', {})).toThrow(/Give a channel/);
    expect(() => buildDetail(input(), 'spectrogram', { channel: 'Nope' })).toThrow(/No spectrogram/);
    // listed in the file but not inline, and no file loaded
    expect(() => buildDetail(input(), 'spectrogram', { channel: 'Cz' })).toThrow(/not available right now/);
    // the same channel once the caller has loaded it from the file
    const loaded = buildDetail(input(), 'spectrogram', { channel: 'Cz' }, { condition: 'ec', data: (input().results!.spectrograms!.ec as any).Fp1 }) as any;
    expect(loaded).toMatchObject({ channel: 'Cz', condition: 'ec' });
  });

  it('screens reports the detector summaries, segments and reference, with engine text cleaned', () => {
    const out = buildDetail(screens(), 'screens', {}) as any;
    expect(out.segments).toEqual({ eo: { start_s: 0, end_s: 150 }, ec: { start_s: 150, end_s: 300 } });
    expect(out.reference).toMatchObject({ recorded: 'LE', recorded_source: 'detected', applied: 'average' });
    expect(out.reference.basis).toContain('19 of 19 channels');
    expect(out.mu_rhythm.ec.sites.C3).toMatchObject({ bursts: 12, bursts_per_min: 4.81, sharpness_ratio: 1.41 });
    expect(out.normal_variants.eo.beta_spindles).toMatchObject({ beta_peak_hz: 21.5, spindles: 7 });
    expect(out.normal_variants.eo.low_voltage_fast.flagged).toBe(true);
    expect(out.normal_variants.ec.fast_alpha_variant).toMatchObject({ alpha_hz: 10, reactivity: null });
    expect(out.paroxysmal_slowing.eo.patterns).toEqual({ firda: 1, 'polymorphic-delta': 1 });
    expect(out.periodic_artifacts.removed_before_cleaning).toBe(true);
    expect(out.periodic_artifacts.artifacts[0]).toMatchObject({ fundamental_hz: 16.7, harmonics: [1, 2, 3] });
    expect(out.periodic_artifacts.artifacts[0].channels.map((c: any) => c.label)).toEqual(['Fp1']);
    expect(out.event_detection).toMatchObject({ coverage_tier: 'A', epochs_rejected_by_detection: 1 });
    const text = dump(out);
    for (const secret of ['KERN_SECRET', '/var/task', 'Anna', '.edf']) expect(text).not.toContain(secret);
    expect(() => buildDetail(input(), 'screens', {})).toThrow(/no detector screens/);
  });

  it('qc adds the cleaning steps and the rejected epochs with their reasons', () => {
    const out = buildDetail(input(), 'qc', {}) as any;
    expect(out.cleaning).toMatchObject({ artifact_mode: 'pipeline', profile: 'full', asr: { ran: true, k: 20, fraction_windows_modified: 0.04 }, original_sample_rate_hz: 256, n_channels: 19 });
    expect(out.rejected_epochs).toEqual([{ start_s: 20, end_s: 22, reason: 'amplitude', condition: 'eo' }]);
    expect((buildDetail(input(), 'qc', { condition: 'ec' }) as any).rejected_epochs_total).toBe(0);
  });

  it('hrv and sloreta carry their context fields without engine ids', () => {
    const hrv = buildDetail(input({ hrv: true }), 'hrv', {}) as any;
    expect(hrv).toHaveProperty('channel');
    expect(hrv).toHaveProperty('sample_rate_hz');
    expect(Array.isArray(hrv.notes)).toBe(true);
    const sl = buildDetail(input({ sloreta: true }), 'sloreta', {}) as any;
    expect(sl.voxel_count).toBeGreaterThan(0);
    expect(sl.bands[0]).toHaveProperty('band');
    expect(dump(sl)).not.toContain(SECRETS.kernelId);
    expect(dump(sl)).not.toContain(SECRETS.headModelId);
  });

  it('never returns the spectrograms file path', () => {
    for (const section of ['spectrogram', 'psd_map', 'qc'] as const) {
      expect(dump(buildDetail(input(), section, { channel: 'Fp1' }))).not.toContain('spectrograms.json');
    }
  });
});
