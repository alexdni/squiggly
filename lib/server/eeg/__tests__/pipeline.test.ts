import { MICROSTATE_TEMPLATE_ID } from '@/lib/microstate-templates';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeEdf } from '../export/writers';
import { readEdfHeader } from '../io/edf';
import { AnalysisJobError, buildPipelineConfig, effectiveProfile, removeMains, resolvePreprocessing, runAnalysis, spansFromKeep } from '../pipeline';
import { ensureKernel } from '../sloreta/compute';
import { runTheraq } from '../theraqJob';
import { edfBytes, FS, LABELS, rng, synthetic } from './synthetic';

describe('runAnalysis', () => {
  const seconds = 120;
  const bytes = edfBytes(synthetic(seconds, { burstAt: 30 }));
  const segments = { eo: { start: 0, end: 60 }, ec: { start: 60, end: 120 } };

  it('computes coherence on linked ears only for recordings labelled that way', () => {
    const analyse = (input: Uint8Array) =>
      runAnalysis({ bytes: input, format: 'edf', segments, preprocessing: { profile: 'full' }, engine: 'test' }).results
        .connectivity.ec!;
    const labelled = analyse(bytes.slice());
    const linkedEars = labelled.coherence_refs!.linked_ears!;
    expect(linkedEars.n_epochs).toBe(labelled.coherence!.n_epochs);
    expect(linkedEars.matrices.alpha.channels).toEqual(labelled.coherence!.matrices.alpha.channels);
    expect(linkedEars.matrices.alpha.matrix).not.toEqual(labelled.coherence!.matrices.alpha.matrix);
    expect(labelled.coherence_refs!.laplacian).toBeDefined();

    const plain = writeEdf({ labels: [...LABELS], data: synthetic(seconds, { burstAt: 30 }), sampleRate: FS }, { bdf: false });
    const unlabelled = analyse(plain);
    expect(unlabelled.coherence_refs!.linked_ears).toBeUndefined();
    expect(unlabelled.coherence_refs!.laplacian).toBeDefined();
    expect(unlabelled.coherence).toBeDefined();
  });

  it('applies the chosen reference to the metrics and leaves detectors and coherence on average', () => {
    const run = (input: Uint8Array, preprocessing: Record<string, unknown>) =>
      runAnalysis({ bytes: input, format: 'edf', segments, preprocessing: { profile: 'full', ...preprocessing }, engine: 'test' });
    const power = (r: ReturnType<typeof run>) => JSON.stringify(r.results.band_power.ec);

    const byDefault = run(bytes.slice(), {});
    const average = run(bytes.slice(), { reference: 'average' });
    expect(byDefault.results.reference).toEqual({
      recorded: 'LE',
      recorded_source: 'detected',
      evidence: '19 of 19 channels labelled -LE',
      applied: 'average',
    });
    expect(power(average)).toBe(power(byDefault));
    expect(Array.from(average.cleaned.bytes)).toEqual(Array.from(byDefault.cleaned.bytes));

    const le = run(bytes.slice(), { reference: 'linked_ears' });
    expect(le.results.reference!.applied).toBe('linked_ears');
    expect(power(le)).not.toBe(power(average));
    expect(le.results.psd!.ec).not.toEqual(average.results.psd!.ec);
    expect(Array.from(le.cleaned.bytes)).not.toEqual(Array.from(average.cleaned.bytes));
    expect(le.results.events).toEqual(average.results.events);
    expect(le.results.connectivity.ec!.coherence).toEqual(average.results.connectivity.ec!.coherence);
    expect(le.results.connectivity.ec!.coherence_refs).toEqual(average.results.connectivity.ec!.coherence_refs);
    expect(le.results.qc_report.final_epochs_ec).toBe(average.results.qc_report.final_epochs_ec);
    // on a linked-ears recording, "as recorded" is linked ears
    expect(power(run(bytes.slice(), { reference: 'as_recorded' }))).toBe(power(le));

    const plain = writeEdf({ labels: [...LABELS], data: synthetic(seconds, { burstAt: 30 }), sampleRate: FS }, { bdf: false });
    const fallback = run(plain.slice(), { reference: 'linked_ears' });
    expect(fallback.results.reference).toMatchObject({ recorded: 'unknown', recorded_source: 'detected', applied: 'average' });
    expect(fallback.results.qc_report.warnings!.join(' ')).toMatch(/Linked-ears reference is not available/);

    const declared = run(plain.slice(), { reference: 'linked_ears', recorded_reference: 'LE' });
    expect(declared.results.reference).toEqual({ recorded: 'LE', recorded_source: 'declared', applied: 'linked_ears' });
    expect(declared.results.connectivity.ec!.coherence_refs!.linked_ears).toBeDefined();
    expect(power(declared)).not.toBe(power(fallback));
  }, 120_000);

  it('cleans, epochs and extracts features end to end', () => {
    const stages: string[] = [];
    const { results, cleaned, spectrogramFile } = runAnalysis(
      { bytes: bytes.slice(), format: 'edf', segments, preprocessing: { profile: 'full' }, engine: 'test' },
      (s) => stages.push(s)
    );
    expect(stages).toEqual(['loading', 'periodic', 'cleaning', 'epoching', 'features', 'mu', 'slowing', 'variants', 'microstates', 'spectrograms', 'exporting']);

    const qc = results.qc_report;
    expect(qc.artifact_mode).toBe('pipeline');
    expect(qc.profile).toBe('full');
    expect(qc.n_channels).toBe(19);
    expect(qc.final_epochs_eo).toBeGreaterThan(15);
    expect(qc.final_epochs_ec).toBeGreaterThan(20);
    expect(results.processing_metadata.engine).toBe('test');
    // Python-compatible conventions the UI and AI prompt rely on
    expect(qc.artifact_rejection_rate).toBeGreaterThan(0);
    expect(qc.artifact_rejection_rate).toBeLessThan(100);
    expect(qc.artifact_rejection_rate).toBe(Math.round(qc.artifact_rejection_rate * 100) / 100);
    expect(results.cleaned_file_format).toBe('.edf');
    // the segments it ran on, so the view can tell when the labels change afterwards
    expect(results.segments).toEqual(segments);

    // microstates: fitted where there is a minute of clean data, a reason where there is not
    for (const c of ['eo', 'ec'] as const) {
      const ms = results.microstates![c]!;
      if ('classes' in ms) {
        expect(ms.templates).toBe(MICROSTATE_TEMPLATE_ID);
        expect(ms.seconds).toBeGreaterThanOrEqual(60);
        expect(Object.keys(ms.classes)).toEqual(['A', 'B', 'C', 'D']);
        expect(Object.values(ms.classes).reduce((t, v) => t + v.coverage, 0)).toBeCloseTo(1, 6);
      } else {
        expect(ms.unavailable).toMatch(/at least 60 seconds/);
      }
    }

    // QC timeline: whole-recording + per-channel rejected spans, burst at 30 s rejected
    const tl = qc.timeline!;
    expect(tl.duration_sec).toBeCloseTo(seconds, 1);
    expect(tl.labels).toHaveLength(19);
    expect(Object.keys(tl.channel_spans)).toEqual(tl.labels);
    expect(tl.spans.some(([s0, s1]) => s0 <= 30.5 && s1 >= 30.5)).toBe(true);
    for (const [s0, s1] of tl.spans) expect(s1).toBeGreaterThanOrEqual(s0);

    // The burst at 30–31 s must not survive into a kept epoch.
    const burstRejected = results.rejected_epochs.some((r) => r.start <= 30.5 && r.end >= 30.5);
    expect(burstRejected).toBe(true);
    for (const r of results.rejected_epochs) {
      expect(r.end - r.start).toBeCloseTo(2, 6);
      expect(['eo', 'ec']).toContain(r.condition);
    }

    // EC alpha is ~3x EO alpha posteriorly → much higher alpha power in EC
    const eo = results.band_power.eo!;
    const ec = results.band_power.ec!;
    expect(ec.O1.alpha2.absolute).toBeGreaterThan(3 * eo.O1.alpha2.absolute);
    expect(results.alpha_peak.ec!.O1.peak_frequency).toBeCloseTo(10, 0);

    // first channel inline; every channel in the spectrograms file
    expect(Object.keys(results.spectrograms!.eo!)).toEqual(['Fp1']);
    expect(results.spectrogram_channels).toEqual(LABELS);
    const file = JSON.parse(new TextDecoder().decode(spectrogramFile!));
    expect(Object.keys(file.eo)).toEqual(LABELS);
    expect(Object.keys(file.ec)).toEqual(LABELS);

    const header = readEdfHeader(cleaned.bytes);
    expect(cleaned.format).toBe('edf');
    expect(header.signals.map((s) => s.label)).toEqual(LABELS);
    expect(header.nRecords).toBe(seconds);
  }, 120_000);

  it('localizes only the kept epochs with sLORETA when a kernel is registered', async () => {
    const rand = rng(11);
    const nVox = 40;
    const W = new Float32Array(nVox * 3 * LABELS.length).map(() => rand() - 0.5);
    const bin = new Uint8Array(W.buffer);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bin));
    const kernelId = await ensureKernel({
      bin,
      manifest: {
        kernelId: 'toy-pipeline',
        headModelId: 'toy',
        conductivities: {},
        montage: { channelNames: LABELS, referenceType: 'average', system: '10-20' },
        designSampleRate: FS,
        voxelCount: nVox,
        orientationsPerVoxel: 3,
        alpha: 1,
        assumedSnr: 3,
        effectiveRankAtBuild: 18,
        averageReferenceApplied: true,
        sensitivityThreshold: 0,
        zeroedOrientationComponents: 0,
        atlasVersion: 'toy',
        buildCommit: 'test',
        checksum: Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join(''),
      },
      voxels: {
        coordsMni: Array.from({ length: nVox }, (_, i) => [i, 0, 0]),
        labels: Array.from({ length: nVox }, () => 'toy'),
        lowSensitivity: Array.from({ length: nVox }, () => false),
      },
    });

    const stages: string[] = [];
    const { results, sloretaValues, sloretaSpectra } = runAnalysis(
      { bytes: bytes.slice(), format: 'edf', segments, preprocessing: { profile: 'full' }, engine: 'test', sloreta: { kernelId } },
      (s) => stages.push(s)
    );
    expect(stages).toContain('sloreta');
    const s = results.sloreta!;
    expect(s.conditions).toEqual(['eo', 'ec']);
    // Feature epochs are also 2 s, so sLORETA sees exactly the epochs the features kept.
    expect(s.epochs_used).toEqual({ eo: results.qc_report.final_epochs_eo, ec: results.qc_report.final_epochs_ec });
    expect(sloretaValues).toHaveLength(2 * s.bands.length * nVox);
    expect(s.stats.ec!.alpha2!.max).toBeGreaterThan(0);
    // Time lapse over the whole recording: 2 s windows, 1 s hop, the 30–31 s burst rejected.
    const tl = s.timeline!;
    expect(tl.n_windows).toBe(seconds - 1);
    expect(tl.rejected).toEqual(expect.arrayContaining([29, 30]));
    expect(tl.rejected.length).toBeLessThan(tl.n_windows / 2);
    expect(sloretaSpectra).toHaveLength(tl.n_windows * s.bands.length * 190);
  }, 120_000);

  it('notes, but does not fail, when the kernel is unavailable', () => {
    const { results, sloretaValues } = runAnalysis({
      bytes: bytes.slice(),
      format: 'edf',
      segments,
      preprocessing: { profile: 'full' },
      engine: 'test',
      sloreta: { unavailable: 'no kernel' },
    });
    expect(results.sloreta).toBeUndefined();
    expect(sloretaValues).toBeUndefined();
    expect(results.qc_report.warnings).toContain('Source localization unavailable: no kernel');
  }, 120_000);

  it('manual mode only rejects annotated epochs', () => {
    const { results } = runAnalysis({
      bytes: bytes.slice(),
      format: 'edf',
      segments,
      preprocessing: { artifact_mode: 'manual' },
      manualArtifacts: [{ start: 29.5, end: 31.5 }],
      engine: 'test',
    });
    expect(results.qc_report.artifact_mode).toBe('manual');
    expect(results.qc_report.asr?.ran).toBe(false);
    expect(results.rejected_epochs.map((r) => [r.start, r.reason])).toEqual([
      [28, 'manual'],
      [30, 'manual'],
    ]);
  }, 60_000);

  it('pipeline mode also rejects epochs a marked artifact overlaps', () => {
    const { results } = runAnalysis({
      bytes: bytes.slice(),
      format: 'edf',
      segments,
      preprocessing: { profile: 'full' },
      manualArtifacts: [{ start: 29.5, end: 31.5 }],
      engine: 'test',
    });
    expect(results.qc_report.artifact_mode).toBe('pipeline');
    expect(results.qc_report.manual_artifact_epochs_count).toBe(1);
    const manual = results.rejected_epochs.filter((r) => r.reason === 'manual').map((r) => r.start);
    expect(manual).toEqual([28, 30]);
  }, 120_000);

  it('fails with a clear error when every epoch is rejected', () => {
    expect(() =>
      runAnalysis({
        bytes: bytes.slice(),
        format: 'edf',
        segments: { eo: { start: 29, end: 32 } },
        preprocessing: { profile: 'legacy', rejection_threshold_uv: 20 },
        engine: 'test',
      })
    ).toThrow(AnalysisJobError);
  }, 60_000);
});

describe('GEDAI denoising', () => {
  // GEDAIviewer's demo: 60 s, 19 channels, eye artifact at 16-20 s and muscle artifact at 36-40 s
  const demo = () => new Uint8Array(readFileSync(path.join(__dirname, '../__fixtures__/gedai/demo_eeg_19ch_60s.edf')));
  const analyse = (bytes: Uint8Array, preprocessing: Record<string, unknown>, end = 60) =>
    runAnalysis({ bytes, format: 'edf', segments: { eo: { start: 0, end } }, preprocessing, engine: 'test' }).results
      .qc_report;

  it('is the default profile and reports what it removed, second by second', () => {
    const qc = analyse(demo(), {});
    expect(qc.profile).toBe('gedai');
    expect(qc.gedai).toMatchObject({ ran: true, strength: 'auto', dipole_shield: true, enova_epoch_sec: 1 });
    expect(qc.gedai!.n_channels).toBeGreaterThanOrEqual(15);
    expect(qc.gedai!.mean_enova).toBeGreaterThan(0.01);
    expect(qc.gedai!.median_enova).toBeLessThan(0.4);
    const e = qc.gedai!.enova_per_epoch;
    expect(e).toHaveLength(60);
    // far more is removed in the artifact windows than in the clean start
    expect(Math.max(e[17], e[18])).toBeGreaterThan(3 * e[1]);
    expect(Math.max(e[37], e[38])).toBeGreaterThan(3 * e[1]);
    expect(Object.keys(qc.gedai!.enova_per_channel).length).toBe(qc.gedai!.n_channels);
    expect(qc.ica_components_removed).toBe(0);
    expect(qc.warnings!.some((w) => /GEDAI/.test(w))).toBe(false);
  }, 120_000);

  it('applies the chosen strength', () => {
    expect(analyse(demo(), { gedai_strength: 'auto-' }).gedai).toMatchObject({ ran: true, strength: 'auto-' });
    // The strong preset removes over 40% of this recording per second, so the guard sends it to ASR + ICA
    const strong = analyse(demo(), { gedai_strength: 'auto+' });
    expect(strong.profile).toBe('full');
    expect(strong.warnings!.some((w) => /GEDAI denoising was not applied/.test(w))).toBe(true);
  }, 120_000);

  it('runs ASR + ICA instead, with a warning, when the recording does not fit the head model', () => {
    // One signal common to every channel (so channel QC sees correlated neighbours) plus each
    // channel's own noise. The average reference removes the common part, and what is left has no
    // spatial structure: nothing in it looks like a brain source seen across the scalp.
    const rand = rng(11);
    const n = 120 * FS;
    const common = new Float64Array(n);
    for (let i = 1; i < n; i++) common[i] = 0.95 * common[i - 1] + (rand() - 0.5) * 30;
    const independent = LABELS.map(() => {
      const x = new Float64Array(n);
      let slow = 0;
      for (let i = 0; i < n; i++) {
        slow = 0.95 * slow + (rand() - 0.5) * 12;
        x[i] = common[i] + slow;
      }
      return x;
    });
    const qc = analyse(writeEdf({ labels: [...LABELS], data: independent, sampleRate: FS }, { bdf: false }), {}, 120);
    expect(qc.profile).toBe('full');
    expect(qc.gedai).toBeUndefined();
    expect(qc.asr).toBeDefined();
    expect(qc.warnings!.some((w) => /GEDAI denoising was not applied.*does not fit the head model/.test(w))).toBe(true);
  }, 120_000);

  it('runs ASR + ICA instead, with a warning, on a recording with too few channels', () => {
    const bytes = writeEdf({ labels: LABELS.slice(0, 3), data: synthetic(120).slice(0, 3), sampleRate: FS }, { bdf: false });
    const qc = analyse(bytes, {}, 120);
    expect(qc.profile).toBe('full');
    expect(qc.gedai).toBeUndefined();
    expect(qc.warnings!.some((w) => /GEDAI denoising needs at least 4/.test(w))).toBe(true);
  }, 120_000);
});

describe('config mapping', () => {
  it('maps Python-era configs onto the default pipeline profile', () => {
    const cfg = resolvePreprocessing({ artifact_mode: 'ica', ica_method: 'sobi' } as never);
    expect(cfg.artifact_mode).toBe('pipeline');
    expect(cfg.profile).toBe('gedai');
    expect(cfg.gedai_strength).toBe('auto');
  });

  it('passes the GEDAI strength to the engine and ignores ASR k on that profile', () => {
    const cfg = resolvePreprocessing({ profile: 'gedai', gedai_strength: 'auto+', asr_k: 12 });
    const built = buildPipelineConfig(cfg, 250);
    expect(built.profile).toBe('gedai');
    expect(built.gedai).toEqual({ strength: 'auto+', maxMedianEnova: 0.4 });
    expect(built.asr).toBeUndefined();
    expect(resolvePreprocessing({ gedai_strength: 'max' } as never).gedai_strength).toBe('auto');
  });

  it('falls back to ASR + ICA when there are too few channels for GEDAI', () => {
    const cfg = resolvePreprocessing({});
    expect(effectiveProfile(cfg, 19)).toBe('gedai');
    expect(effectiveProfile(cfg, 4)).toBe('gedai');
    expect(effectiveProfile(cfg, 2)).toBe('full');
    expect(effectiveProfile(resolvePreprocessing({ profile: 'aggressive' }), 2)).toBe('aggressive');
  });

  it('only overrides ASR k when the user set it', () => {
    const base = resolvePreprocessing({ profile: 'conservative' });
    expect(buildPipelineConfig(base, 250).asr).toBeUndefined();
    const set = resolvePreprocessing({ profile: 'conservative', asr_k: 12 });
    expect(buildPipelineConfig(set, 250).asr).toEqual({ k: 12 });
  });

  it('keeps the low-pass below Nyquist for low-rate devices', () => {
    const cfg = buildPipelineConfig(resolvePreprocessing({}), 64);
    expect(cfg.filter?.lowPassHz).toBeCloseTo(28.8, 6);
  });
});

describe('runTheraq', () => {
  it('runs all four phases through cleaning and the TheraQ engine', () => {
    const phase = () => ({ bytes: edfBytes(synthetic(60)), format: 'edf' as const });
    const out = runTheraq({
      phases: { EO1: phase(), EC: phase(), EO2: phase(), TASK: phase() },
      preprocessing: {},
      engine: 'test',
    });
    expect(Object.keys(out.phases ?? {})).toEqual(expect.arrayContaining(['EO1', 'EC', 'EO2', 'TASK']));
    expect(out.metrics?.length).toBeGreaterThan(0);
  }, 180_000);
});

describe('spansFromKeep', () => {
  it('turns runs of rejected samples into [start, end] seconds', () => {
    const keep = Uint8Array.from([1, 0, 0, 1, 1, 0, 0, 0]);
    expect(spansFromKeep(keep, 2)).toEqual([
      [0.5, 1],
      [2.5, 3.5],
    ]);
    expect(spansFromKeep(new Uint8Array(4).fill(1), 2)).toEqual([]);
  });
});

describe('mains hum', () => {
  it('removeMains suppresses off-centre hum and its harmonics, leaving EEG-band signal', () => {
    const n = FS * 20;
    const alpha = Float64Array.from({ length: n }, (_, i) => 20 * Math.sin((2 * Math.PI * 10 * i) / FS));
    const x = Float64Array.from(alpha, (v, i) => v + 5000 * Math.sin((2 * Math.PI * 59.95 * i) / FS) + 800 * Math.sin((2 * Math.PI * 120 * i) / FS));
    const [y] = removeMains([x], FS, 60);
    let err = 0;
    for (let i = 2 * FS; i < n - 2 * FS; i++) err = Math.max(err, Math.abs(y[i] - alpha[i]));
    // The Q-30 notch (2 Hz wide) leaves ~0.25 % of hum 0.05 Hz off-centre (12 µV of 5 mV); the
    // pipeline's 45 Hz low-pass then removes ~96 % of that. 120 Hz is notched completely.
    expect(err).toBeLessThan(0.005 * 5000);
  });

  it('a recording with heavy 60 Hz hum (dry electrodes) is not rejected wholesale', () => {
    // Regression: with the 45 Hz analysis low-pass the pipeline skipped its own 60 Hz notch, so
    // ~5 mV of hum left ~250 µV in every window and every epoch was rejected.
    const seconds = 60;
    const data = synthetic(seconds).map((ch, c) =>
      Float64Array.from(ch, (v, i) => v + 5000 * Math.sin((2 * Math.PI * 59.95 * i) / FS + c))
    );
    const { results } = runAnalysis({
      bytes: edfBytes(data),
      format: 'edf',
      segments: { eo: { start: 0, end: seconds } },
      preprocessing: { profile: 'conservative' },
      engine: 'test',
    });
    expect(results.qc_report.final_epochs_eo).toBeGreaterThan(20);
  }, 120_000);
});
