import { describe, it, expect } from 'vitest';
import { BAND_NAMES, type AnalysisResults, type BandPower, type Condition, type DetectedEventResult } from '@/lib/analysis-results';
import { CHANNELS_10_20 } from '@/lib/eeg-labels';
import type { ComparedFeature } from '@/lib/reference-comparison';
import { CATALOG, DISCLAIMER, NOT_REPORTED } from '../catalog';
import { findClusters } from '../clusters';
import { DEFAULT_THRESHOLDS } from '../config';
import { detectPatterns, evaluatePatterns, type PatternInput } from '../detect';

type Features = Record<string, ComparedFeature>;
const f = (z: number, value = 1): ComparedFeature => [value, z, 0, 0, 0];

/** Band power with the same value everywhere, then the posterior alpha set per site. */
function bandPower(posteriorAlpha = 10): BandPower {
  const bp: BandPower = {};
  for (const ch of CHANNELS_10_20) {
    bp[ch] = Object.fromEntries(BAND_NAMES.map((b) => [b, { absolute: 1, relative: 0.1 }])) as BandPower[string];
  }
  for (const ch of ['O1', 'O2', 'Pz', 'P3', 'P4']) {
    bp[ch].alpha1 = { absolute: posteriorAlpha / 2, relative: 0.3 };
    bp[ch].alpha2 = { absolute: posteriorAlpha / 2, relative: 0.3 };
  }
  return bp;
}

/** Every feature the rules read, at z = 0. */
function quiet(): Features {
  const out: Features = {};
  for (const ch of CHANNELS_10_20) {
    for (const b of BAND_NAMES) out[`rel.${b}.${ch}`] = f(0);
    out[`lzc.${ch}`] = f(0);
    for (let hz = 1; hz <= 45; hz++) {
      out[`psdrel.${hz}.${ch}`] = f(0);
      out[`psd.${hz}.${ch}`] = f(0);
    }
  }
  for (const pair of ['Fp1-Fp2', 'F7-F8', 'F3-F4', 'T7-T8', 'C3-C4', 'P7-P8', 'P3-P4', 'O1-O2']) {
    for (const b of BAND_NAMES) out[`asym.${b}.${pair}`] = f(0);
  }
  CHANNELS_10_20.forEach((a, i) => CHANNELS_10_20.slice(i + 1).forEach((b) => (out[`coh.alpha.${a}.${b}`] = f(0, 0.4))));
  for (const k of ['tbr.central', 'tbr.frontal', 'atr.occipital', 'atr.parietal']) out[k] = f(0);
  for (const ch of ['O1', 'O2', 'Pz', 'P3', 'P4']) out[`iaf.${ch}`] = f(0, 10);
  return out;
}

const eventId = (startSec: number) => `ev-${Math.round(startSec * 100)}`;

const slowEvent = (startSec: number, side: string, channels: string[], pattern = 'intermittent-theta'): DetectedEventResult => ({
  id: eventId(startSec),
  category: 'slowing',
  pattern,
  startSec,
  endSec: startSec + 1.05,
  channels,
  confidence: 0.6,
  evidence: { side },
  handling: 'noted',
  source: 'detector',
});

function input(over: Omit<Partial<PatternInput>, 'results'> & { results?: Partial<AnalysisResults> } = {}): PatternInput {
  return {
    features: { eo: quiet(), ec: quiet() },
    ...over,
    results: {
      band_power: { eo: bandPower(5), ec: bandPower(10) },
      events: [],
      vigilance: { ec: { window_sec: 2, windows: 90, has_alpha: true, awake_fraction: 1, drowsy_onset_s: null, transitions: 0, states: 'A'.repeat(90), t: [], alpha: [], slow: [] } },
      segments: { eo: { start: 0, end: 600 }, ec: { start: 600, end: 1200 } },
      ...over.results,
    } as PatternInput['results'],
  };
}

const ids = (i: PatternInput) => detectPatterns(i).fired.map((p) => p.id);

describe('pattern layer', () => {
  it('reports nothing on a recording that sits inside the cohort, and says what it looked at', () => {
    const block = detectPatterns(input());
    expect(block.fired).toEqual([]);
    expect(block.assessed).toEqual(
      expect.arrayContaining(['generalized_slowing', 'lateralized_slowing', 'slow_posterior_rhythm', 'reduced_alpha_reactivity', 'excess_beta', 'reduced_posterior_alpha', 'alpha_coherence_low', 'vigilance_instability', 'deviation_cluster', 'cognitive_decline_like', 'inattentive_like', 'hyperarousal_like'])
    );
    // what z-scores cannot find is said, never reported as absent
    expect(block.not_assessed.map((n) => n.id)).toContain('epileptiform');
    expect(block.disclaimer).toBe(DISCLAIMER);
    expect(block.not_reported.map((n) => n.id)).toEqual(['depression_like', 'anxiety_like', 'microstate_patterns']);
    expect(JSON.stringify(block)).not.toMatch(/not detected/i);
  });

  it('every pattern and every pattern left out carries its sources', () => {
    for (const meta of [...Object.values(CATALOG), ...NOT_REPORTED]) {
      expect(meta.references.length).toBeGreaterThanOrEqual(2);
      for (const r of meta.references) {
        expect(r.url).toMatch(/^https:\/\/(doi\.org|pubmed\.ncbi\.nlm\.nih\.gov|www\.ncbi\.nlm\.nih\.gov|elifesciences\.org)\//);
        expect(r.citation.length).toBeGreaterThan(30);
        expect(r.finding.length).toBeGreaterThan(30);
      }
    }
    for (const meta of Object.values(CATALOG).filter((m) => m.tier === 2)) expect(meta.associated_with).toMatch(/screen, not a diagnosis/i);
  });

  it('finds a cluster from a seed with two neighbours, across electrodes and across bins, and merges what touches', () => {
    const feats = quiet();
    feats['psdrel.6.Fz'] = f(3.24);
    feats['psdrel.6.Cz'] = f(3.3);
    feats['psdrel.7.Cz'] = f(3.18);
    feats['psdrel.20.O1'] = f(4); // alone: no cluster
    feats['psdrel.30.P3'] = f(-2.4);
    feats['psdrel.30.Pz'] = f(-1.6);
    feats['psdrel.31.P3'] = f(-1.7);
    const found = findClusters(feats, 'psdrel', 'eo');
    expect(found).toHaveLength(2);
    expect(found[0]).toMatchObject({ sign: 1, peak: { site: 'Cz', hz: 6, z: 3.3 }, sites: ['Fz', 'Cz'], hz: [6, 7], size: 3 });
    expect(found[1]).toMatchObject({ sign: -1, peak: { site: 'P3', hz: 30 }, sites: ['P3', 'Pz'], hz: [30, 31] });
    // a suspect electrode is left out, which can break a cluster apart
    expect(findClusters(feats, 'psdrel', 'eo', new Set(['Fz']))).toHaveLength(1);
  });

  it('generalized slowing needs half the channels, in every condition recorded', () => {
    const slow = (n: number) => {
      const x = quiet();
      CHANNELS_10_20.slice(0, n).forEach((ch) => (x[`rel.theta.${ch}`] = f(2.4)));
      return x;
    };
    expect(ids(input({ features: { eo: slow(12), ec: slow(12) } }))).toContain('generalized_slowing');
    expect(ids(input({ features: { eo: slow(12), ec: slow(5) } }))).not.toContain('generalized_slowing');
    // drowsy with eyes closed and too little awake time to recompute: held back, and said so
    const drowsy = input({ features: { eo: slow(12), ec: slow(12) } });
    drowsy.results.vigilance!.ec = { ...drowsy.results.vigilance!.ec!, awake_fraction: 0.3, drowsy_onset_s: 40 };
    const block = detectPatterns(drowsy);
    expect(block.fired.map((p) => p.id)).not.toContain('generalized_slowing');
    expect(block.suppressed).toEqual([expect.objectContaining({ id: 'generalized_slowing', gate: 'vigilance' })]);
  });

  it('lateralized slowing from the spectra: two neighbouring pairs, the larger side itself slow, never from frontal pairs alone', () => {
    const lateral = (pairs: string[], z: number, slowSite?: string, lowSite?: string) => {
      const x = quiet();
      for (const p of pairs) x[`asym.theta.${p}`] = f(z);
      if (slowSite) x[`rel.theta.${slowSite}`] = f(1.4);
      if (lowSite) x[`rel.theta.${lowSite}`] = f(-2.3);
      return x;
    };
    // ln(right) − ln(left) negative: the left is larger
    const left = detectPatterns(input({ features: { ec: lateral(['T7-T8', 'P7-P8'], -2.3, 'T7'), eo: quiet() } })).fired.find((p) => p.id === 'lateralized_slowing')!;
    expect(left).toMatchObject({ side: 'left', route: 'spectral', sites: ['T7', 'P7'], bands: ['theta'], conditions: ['ec'], tier: 1 });
    expect(left.label).toBe('Lateralized slowing, left, maximal temporal');
    expect(left.evidence.map((e) => e.feature)).toEqual(expect.arrayContaining(['asym.theta.T7-T8', 'asym.theta.P7-P8', 'rel.theta.T7']));

    expect(ids(input({ features: { ec: lateral(['Fp1-Fp2', 'F7-F8'], -3, 'F7'), eo: quiet() } }))).not.toContain('lateralized_slowing');
    expect(ids(input({ features: { ec: lateral(['T7-T8'], -2.3, 'T7'), eo: quiet() } }))).not.toContain('lateralized_slowing');
    // one pair, beyond 2.5 in both conditions
    expect(ids(input({ features: { ec: lateral(['C3-C4'], 2.6, 'C4'), eo: lateral(['C3-C4'], 2.7, 'C4') } }))).toContain('lateralized_slowing');
    // the smaller side below the cohort instead: an attenuation on that side, not slowing on the other
    const att = detectPatterns(input({ features: { ec: lateral(['T7-T8', 'P7-P8'], -2.3, undefined, 'T8'), eo: quiet() } }));
    expect(att.fired.map((p) => p.id)).toEqual(['lateralized_attenuation']);
    expect(att.fired[0].side).toBe('right');
    // neither side outside the cohort: nothing is called, and the reason is given
    const neither = detectPatterns(input({ features: { ec: lateral(['T7-T8', 'P7-P8'], -2.3), eo: quiet() } }));
    expect(neither.fired).toEqual([]);
    expect(neither.suppressed[0]).toMatchObject({ id: 'lateralized_slowing', gate: 'side_excess' });
  });

  it('excess beta is held back when the temporal sites also carry 30-45 Hz power', () => {
    const beta = (emg: boolean) => {
      const x = quiet();
      for (const ch of ['Fp1', 'Fp2', 'F3', 'Fz', 'F4', 'C3', 'Cz']) x[`rel.hibeta.${ch}`] = f(2.5);
      if (emg) x['rel.lowgamma.T7'] = f(2.8);
      return x;
    };
    const clean = detectPatterns(input({ features: { eo: quiet(), ec: beta(false) } }));
    expect(clean.fired.map((p) => p.id)).toEqual(['excess_beta', 'hyperarousal_like']);
    expect(clean.fired[1]).toMatchObject({ tier: 2, confidence: 'low' });
    const muscle = detectPatterns(input({ features: { eo: quiet(), ec: beta(true) } }));
    expect(muscle.fired).toEqual([]);
    expect(muscle.suppressed[0]).toMatchObject({ id: 'excess_beta', gate: 'emg' });
  });

  it('without z-scores gives only what needs no cohort, and says why the rest is missing', () => {
    const block = detectPatterns(input({ features: {}, noScoresReason: 'Enter the age of the person recorded.' }));
    expect(block.assessed.sort()).toEqual(['lateralized_slowing', 'reduced_alpha_reactivity', 'vigilance_instability']);
    expect(block.not_assessed.filter((n) => n.reason === 'Enter the age of the person recorded.').map((n) => n.id)).toEqual(
      expect.arrayContaining(['generalized_slowing', 'deviation_cluster', 'excess_beta', 'inattentive_like'])
    );
  });

  it('a calibrated threshold replaces the default, and the cohort fire rate travels with the finding', () => {
    const slow = quiet();
    CHANNELS_10_20.slice(0, 12).forEach((ch) => (slow[`rel.theta.${ch}`] = f(2.4)));
    const base = { features: { eo: slow, ec: slow } };
    const calibration = { n: 800, thresholds: { ...DEFAULT_THRESHOLDS, generalized_slowing: 0.7 }, fire_rates: { generalized_slowing: 0.012 }, cluster_mass: {} };
    expect(ids(input({ ...base, calibration }))).not.toContain('generalized_slowing');
    const fired = detectPatterns(input({ ...base, calibration: { ...calibration, thresholds: DEFAULT_THRESHOLDS } })).fired.find((p) => p.id === 'generalized_slowing')!;
    expect(fired.cohort_fire_rate).toBe(0.012);
    // a cluster is a finding only when few cohort recordings have one as large
    const withCluster = quiet();
    withCluster['psdrel.6.Fz'] = f(2.2);
    withCluster['psdrel.6.Cz'] = f(2.1);
    withCluster['psdrel.7.Cz'] = f(1.8);
    const common = { n: 800, thresholds: DEFAULT_THRESHOLDS, fire_rates: {}, cluster_mass: { both: { psdrel: Array.from({ length: 101 }, (_, i) => i), psd: Array.from({ length: 101 }, (_, i) => i) } } };
    const block = detectPatterns(input({ features: { eo: withCluster, ec: quiet() }, calibration: common }));
    expect(block.clusters).toHaveLength(1);
    expect(block.clusters[0].cohort_rate).toBeGreaterThan(0.9);
    expect(block.fired).toEqual([]);
  });
});

// The benchmarked recording of the specification (section 9), as the numbers Squiggly computed for
// it. No part of the recording is in the repository.
describe('benchmark recording', () => {
  const eo = quiet();
  const ec = quiet();
  eo['psdrel.6.Fz'] = f(3.24, 0.1415);
  eo['psdrel.6.Cz'] = f(3.3, 0.1083);
  eo['psdrel.7.Cz'] = f(3.18, 0.1035);
  Object.entries({ T8: 2.28, O1: 2.27, O2: 2.22, P7: 2.18, T7: 2.13, P8: 2.01 }).forEach(([ch, z]) => (eo[`psdrel.8.${ch}`] = f(z)));
  Object.entries({ Pz: 2.18, P4: 1.89, O2: 1.81 }).forEach(([ch, z]) => (ec[`psdrel.12.${ch}`] = f(z)));
  ec['tbr.central'] = f(1.36, 2.301);
  eo['tbr.central'] = f(1.07, 1.998);
  ec['tbr.frontal'] = f(0.87, 2.613);
  eo['tbr.frontal'] = f(0.33, 2.064);
  // 25 of the 52 coherence pairs at z ≤ −2 include P8
  const others = CHANNELS_10_20.filter((ch) => ch !== 'P8');
  const bands = ['delta', 'theta', 'alpha', 'beta'];
  for (let i = 0; i < 25; i++) ec[`coh.${bands[i % 4]}.${others[i % 18]}.P8`] = f(i === 0 ? -5.07 : -2.4, 0.01);
  // the other 27, spread so that no other electrode stands out
  for (let i = 0; i < 27; i++) ec[`coh.${bands[Math.floor(i / 9)]}.${others[i % 9]}.${others[9 + ((i + Math.floor(i / 9)) % 9)]}`] = f(-2.2, 0.05);

  const recording = () =>
    input({
      features: { eo, ec },
      results: {
        // posterior alpha +0.2% from eyes open to eyes closed
        band_power: { eo: bandPower(10), ec: bandPower(10.02) },
        events: [
          slowEvent(349.67, 'left', ['F7', 'T7']),
          slowEvent(913.83, 'left', ['F7', 'T7']),
          slowEvent(945.42, 'left', ['T7', 'F7']),
          slowEvent(1094.24, 'left', ['F7', 'T7']),
          slowEvent(297.2, 'bilateral', ['F7', 'F8']),
        ],
        vigilance: { ec: { window_sec: 2, windows: 300, has_alpha: true, awake_fraction: 0.2, drowsy_onset_s: 110, transitions: 9, states: '', t: [], alpha: [], slow: [] } },
      },
    });

  it('marks P8 as a suspect electrode', () => {
    const block = detectPatterns(recording());
    expect(block.suspect_channels.map((s) => s.channel)).toEqual(['P8']);
    expect(block.suspect_channels[0].reason).toMatch(/25 of the 52 coherence pairs/);
  });

  it('finds the three deviation clusters a clinical system printed for it', () => {
    const { clusters, fired } = detectPatterns(recording());
    const rel = clusters.filter((k) => k.family === 'psdrel');
    expect(rel).toHaveLength(3);
    expect(rel[0]).toMatchObject({ condition: 'eo', sites: ['Fz', 'Cz'], hz: [6, 7], peak: { site: 'Cz', hz: 6, z: 3.3 } });
    expect(rel.find((k) => k.condition === 'eo' && k.hz[0] === 8)!.sites).toEqual(['T7', 'P7', 'O1', 'O2']);
    expect(rel.find((k) => k.condition === 'ec')).toMatchObject({ sites: ['Pz', 'P4', 'O2'], hz: [12, 12], peak: { site: 'Pz', hz: 12, z: 2.18 } });
    expect(fired.filter((p) => p.id === 'deviation_cluster')).toHaveLength(3);
    expect(fired.find((p) => p.id === 'deviation_cluster')!.label).toBe('Excess relative power at 6-8 Hz over Fz, Cz (eyes open), peak Cz 6 Hz z +3.3');
  });

  it('reports lateralized slowing on the left, maximal temporal, from the detected bursts', () => {
    const p = detectPatterns(recording()).fired.find((x) => x.id === 'lateralized_slowing')!;
    expect(p).toMatchObject({ side: 'left', route: 'events', sites: ['F7', 'T7'], bands: ['theta'], review: 'unreviewed', tier: 1 });
    expect(p.label).toBe('Lateralized slowing, left, maximal temporal');
    expect(p.events!.map((e) => e.start_s)).toEqual([349.67, 913.83, 945.42, 1094.24]);
    expect(p.conditions).toEqual(['eo', 'ec']);
    expect(p.note).toMatch(/not yet reviewed/);
    // confirmed by the analyst, or dismissed
    const confirmed = recording();
    confirmed.reviews = Object.fromEntries([349.67, 913.83, 945.42, 1094.24].map((t) => [eventId(t), 'confirmed']));
    expect(detectPatterns(confirmed).fired.find((x) => x.id === 'lateralized_slowing')).toMatchObject({ review: 'confirmed', confidence: 'high' });
    const dismissed = recording();
    dismissed.reviews = { [eventId(349.67)]: 'dismissed', [eventId(913.83)]: 'dismissed' };
    expect(detectPatterns(dismissed).fired.map((x) => x.id)).not.toContain('lateralized_slowing');
  });

  it('reports early drowsiness, and holds the flat alpha reactivity back as state-related', () => {
    const block = detectPatterns(recording());
    expect(block.fired[0].id).toBe('vigilance_instability');
    expect(block.state).toMatchObject({ ec_awake_fraction: 0.2, ec_drowsy_onset_s: 110 });
    // +0.2% is the drowsiness, not the reactivity: it is said, and not counted as a finding
    expect(block.fired.map((p) => p.id)).not.toContain('reduced_alpha_reactivity');
    const held = block.suppressed.find((x) => x.id === 'reduced_alpha_reactivity')!;
    expect(held.gate).toBe('vigilance');
    expect(held.reason).toMatch(/^State-related: posterior alpha changes \+0\.2% from eyes open to eyes closed/);
    expect(block.assessed).toContain('reduced_alpha_reactivity');
  });

  it('alpha reactivity: read over awake epochs, a finding only when it is low there too, and not read without an alpha rhythm', () => {
    const awake = (alpha: number) => ({ ec: { seconds: 120, epochs: 60, band_power: bandPower(alpha), psd: { freqs: [], channels: {} }, alpha_peak: {} } });
    const partlyDrowsy = (awakeAlpha: number) => {
      const r = recording();
      r.results.vigilance!.ec = { ...r.results.vigilance!.ec!, awake_fraction: 0.6, drowsy_onset_s: 300 };
      r.results.awake = awake(awakeAlpha);
      return detectPatterns(r);
    };
    // alpha doubles over the awake epochs: state-related, held back
    expect(partlyDrowsy(20).suppressed.map((x) => x.id)).toContain('reduced_alpha_reactivity');
    // flat over the awake epochs too: a finding
    const low = partlyDrowsy(10.5).fired.find((p) => p.id === 'reduced_alpha_reactivity')!;
    expect(low.label).toBe('Posterior alpha changes +5.0% from eyes open to eyes closed (awake epochs)');
    expect(low.gates.vigilance).toBe('pass, awake epochs only');
    // awake throughout and flat: a finding
    const alert = recording();
    alert.results.vigilance!.ec = { ...alert.results.vigilance!.ec!, awake_fraction: 0.97, drowsy_onset_s: null };
    expect(detectPatterns(alert).fired.map((p) => p.id)).toContain('reduced_alpha_reactivity');
    // no alpha rhythm at all
    const none = recording();
    none.results.vigilance!.ec = { ...none.results.vigilance!.ec!, has_alpha: false, awake_fraction: null, drowsy_onset_s: null };
    const block = detectPatterns(none);
    expect(block.not_assessed.map((n) => n.id)).toEqual(expect.arrayContaining(['reduced_alpha_reactivity', 'vigilance_instability']));
    expect(block.fired.map((p) => p.id)).not.toContain('reduced_alpha_reactivity');
  });

  it('does not fire the theta/beta screen, which the old threshold fired on this recording', () => {
    const { block, scores } = evaluatePatterns(recording());
    expect(block.fired.map((p) => p.id)).not.toContain('inattentive_like');
    expect(block.assessed).toContain('inattentive_like');
    expect(scores.inattentive_like).toBeLessThan(DEFAULT_THRESHOLDS.inattentive_like);
    // nor a screen that rests on the state-related reactivity
    expect(block.fired.filter((p) => p.tier === 2)).toEqual([]);
  });

  it('orders the summary: state first, then findings by size, then screens', () => {
    const order = detectPatterns(recording()).fired.map((p) => p.id);
    expect(order[0]).toBe('vigilance_instability');
    expect(order.indexOf('deviation_cluster')).toBeGreaterThan(0);
  });
});

describe('denoising check', () => {
  it('says so when a lateral slow excess was there before denoising and is gone after it', () => {
    const ec = quiet();
    // cohort median 10 µV², 95th percentile 20: one SD is about 0.183 on the log scale
    ec['abs.delta.F7'] = [11, 0.2, 5, 10, 20];
    ec['abs.delta.F8'] = [11, 0.2, 5, 10, 20];
    const prePost = [
      { label: 'F7', pre: { delta: 30, theta: 5 }, post: { delta: 11, theta: 5 } },
      { label: 'F8', pre: { delta: 12, theta: 5 }, post: { delta: 11, theta: 5 } },
    ];
    const block = detectPatterns(input({ features: { eo: quiet(), ec }, results: { qc_report: { pipeline: { band_power_pre_post: prePost } } as never } }));
    expect(block.notices).toEqual([expect.objectContaining({ id: 'removed_by_denoising', sites: ['F7'], bands: ['delta'] })]);
    expect(block.fired).toEqual([]);
    // nothing to say when the cleaning changed little
    const same = detectPatterns(input({ features: { eo: quiet(), ec }, results: { qc_report: { pipeline: { band_power_pre_post: [prePost[1]] } } as never } }));
    expect(same.notices).toEqual([]);
  });
});
