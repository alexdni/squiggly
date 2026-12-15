import 'server-only';
// Bounded drill-down of one analysis for get_analysis_detail. Like the summary, every section is
// built from allowlisted fields: nothing is copied wholesale from results or config.

import {
  BAND_NAMES,
  CONNECTIVITY_BAND_NAMES,
  type AnalysisResults,
  type BandName,
  type Condition,
  type Coherence,
  type ConnectivityBandName,
  type SpectrogramData,
  type TimeSeries,
} from '@/lib/analysis-results';
import { HZ_BINS, binChannels, binSpectra } from '@/lib/psd-bins';
import { REGIONAL_CHANNELS } from '@/lib/constants';
import { McpUserError } from './errors';
import { analysisEvents, eventOrder, type EventSource } from './events';
import { isNum, mean, sig3 } from './num';
import { CHANNEL_LABEL_RE, engineText, isLegacyResults, qualityBlock } from './quality';
import { conditionOf } from './sessions';
import type { AnalysisInput } from './summary';

export const DETAIL_SECTIONS = [
  'band_power',
  'connectivity',
  'coherence',
  'network',
  'alpha_peak',
  'complexity',
  'microstates',
  'zscores',
  'psd',
  'psd_map',
  'spectrogram',
  'events',
  'screens',
  'sloreta',
  'hrv',
  'qc',
] as const;
export type DetailSection = (typeof DETAIL_SECTIONS)[number];

export interface DetailFilter {
  condition?: Condition;
  band?: string;
  channel?: string;
  region?: string;
  page?: number;
  /** coherence only: the reference it was computed on */
  reference?: string;
}

/** A channel's spectrogram from the analysis's spectrograms file, loaded by the caller. */
export type SpectrogramLoader = { condition: Condition; data: SpectrogramData } | null | undefined;

const MAX_PAIRS = 200;
const EVENTS_PER_PAGE = 100;
const MAX_SERIES_POINTS = 120;
const MAX_SPANS = 200;
const CONNECTIVITY_DEFAULT_BAND: ConnectivityBandName = 'alpha';

/**
 * `spectrogram` is the requested channel's data when the caller has loaded it from the spectrograms
 * file; without it the section falls back to the channels stored inline in the results.
 */
export function buildDetail(input: AnalysisInput, section: DetailSection, filter: DetailFilter, spectrogram?: SpectrogramLoader): object {
  if (!(DETAIL_SECTIONS as readonly string[]).includes(section)) {
    throw new McpUserError(`Unknown section "${String(section)}". Valid sections: ${DETAIL_SECTIONS.join(', ')}.`);
  }
  const results = readyResults(input);
  switch (section) {
    case 'band_power':
      return bandPower(results, filter);
    case 'connectivity':
      return connectivity(results, filter);
    case 'coherence':
      return coherence(results, filter);
    case 'network':
      return network(results, filter);
    case 'alpha_peak':
      return alphaPeak(results, filter);
    case 'complexity':
      return complexity(results, filter);
    case 'microstates':
      return microstates(results, filter);
    case 'zscores':
      // needs the reference model and the recording's age, which the tool handler loads (see zscores.ts)
      throw new McpUserError('The zscores section is not available here.');
    case 'psd':
      return psd(results, filter);
    case 'psd_map':
      return psdMap(results, filter);
    case 'spectrogram':
      return spectrogramSection(results, filter, spectrogram);
    case 'events':
      return events(input, filter);
    case 'screens':
      return screens(results);
    case 'sloreta':
      return sloreta(results);
    case 'hrv':
      return hrv(results);
    case 'qc':
      return qc(results, filter);
  }
}

/** The analysis' results, or an explanation of why there are none. */
function readyResults(input: AnalysisInput): AnalysisResults {
  if (input.status === 'pending' || input.status === 'processing') {
    throw new McpUserError(`This analysis is still ${input.status}. Try again once it has completed.`);
  }
  if (input.status === 'failed') throw new McpUserError('This analysis failed, so there are no results to show.');
  if (input.status !== 'completed' || !input.results) {
    throw new McpUserError('This analysis has no results yet. Try again once it has completed.');
  }
  if (isLegacyResults(input.results)) {
    throw new McpUserError('This analysis was made by an older engine. Re-Analyze in Squiggly to make it available.');
  }
  return input.results;
}

/** The requested condition, else ec when this analysis has it, else eo. */
function pickCondition(has: (c: Condition) => boolean, wanted: Condition | undefined, what: string): Condition {
  if (wanted) {
    if (wanted !== 'eo' && wanted !== 'ec') throw new McpUserError(`Unknown condition "${String(wanted)}". Valid conditions: eo, ec.`);
    if (!has(wanted)) {
      const avail = (['eo', 'ec'] as const).filter(has);
      throw new McpUserError(`This analysis has no ${what} for ${wanted}. Available: ${avail.join(', ') || 'none'}.`);
    }
    return wanted;
  }
  const c = (['ec', 'eo'] as const).find(has);
  if (!c) throw new McpUserError(`This analysis has no ${what}.`);
  return c;
}

const REGION_NAMES = Object.keys(REGIONAL_CHANNELS);

/** The channels a region filter allows, or an explanation when the region is unknown. */
function regionChannels(region: string): string[] {
  const chs = (REGIONAL_CHANNELS as Record<string, string[]>)[region];
  if (!chs) throw new McpUserError(`Unknown region "${region}". Valid regions: ${REGION_NAMES.join(', ')}.`);
  return chs;
}

function bandPower(results: AnalysisResults, f: DetailFilter) {
  const condition = pickCondition((c) => !!results.band_power?.[c], f.condition, 'band power');
  const bp = results.band_power[condition]!;
  const names = Object.keys(bp);
  if (f.band && !(BAND_NAMES as readonly string[]).includes(f.band)) {
    throw new McpUserError(`Unknown band "${f.band}". Valid bands: ${BAND_NAMES.join(', ')}.`);
  }
  if (f.channel && !bp[f.channel]) throw new McpUserError(`Unknown channel "${f.channel}". Valid channels: ${names.join(', ')}.`);
  let selected = f.channel ? [f.channel] : names;
  if (f.region) {
    const inRegion = regionChannels(f.region);
    if (f.channel && !inRegion.includes(f.channel)) {
      throw new McpUserError(`Channel "${f.channel}" is not in the ${f.region} region (${inRegion.join(', ')}).`);
    }
    selected = selected.filter((ch) => inRegion.includes(ch));
    if (!selected.length) throw new McpUserError(`No ${f.region} channels in this analysis. Valid channels: ${names.join(', ')}.`);
  }
  const bands = f.band ? [f.band as BandName] : BAND_NAMES;
  const channels: Record<string, Partial<Record<BandName, { abs: number; rel: number }>>> = {};
  for (const ch of selected) {
    channels[ch] = Object.fromEntries(bands.map((b) => [b, { abs: sig3(bp[ch][b]?.absolute), rel: sig3(bp[ch][b]?.relative) }]));
  }
  return {
    condition,
    ...(f.region ? { region: f.region } : {}),
    ...(f.band ? { band: f.band } : {}),
    units: { abs: 'µV²', rel: 'fraction of 1-45 Hz total' },
    channels,
  };
}

/** 1-based page of a sorted pair list, MAX_PAIRS per page, optionally only the pairs touching one channel. */
function pagePairs(all: { ch1: string; ch2: string; value: number }[], f: DetailFilter, known: string[]) {
  if (f.channel && !known.includes(f.channel)) {
    throw new McpUserError(`Unknown channel "${f.channel}". Valid channels: ${known.join(', ')}.`);
  }
  const selected = f.channel ? all.filter((p) => p.ch1 === f.channel || p.ch2 === f.channel) : all;
  const page = Number.isInteger(f.page) && (f.page as number) >= 1 ? (f.page as number) : 1;
  const start = (page - 1) * MAX_PAIRS;
  return {
    ...(f.channel ? { channel: f.channel } : {}),
    total_pairs: selected.length,
    page,
    pairs: selected.slice(start, start + MAX_PAIRS).map((p) => ({ ch1: p.ch1, ch2: p.ch2, value: sig3(p.value) })),
    next_page: start + MAX_PAIRS < selected.length ? page + 1 : null,
  };
}

function connectivityBand(f: DetailFilter): ConnectivityBandName {
  const band = (f.band ?? CONNECTIVITY_DEFAULT_BAND) as ConnectivityBandName;
  if (!(CONNECTIVITY_BAND_NAMES as readonly string[]).includes(band)) {
    throw new McpUserError(`Unknown band "${f.band}". Valid bands: ${CONNECTIVITY_BAND_NAMES.join(', ')}.`);
  }
  return band;
}

/** wPLI between channel pairs, strongest first. */
function connectivity(results: AnalysisResults, f: DetailFilter) {
  const condition = pickCondition((c) => !!results.connectivity?.[c], f.condition, 'connectivity');
  const band = connectivityBand(f);
  const all = (results.connectivity[condition]?.pair_data ?? [])
    .filter((p) => isNum(p[band]) && CHANNEL_LABEL_RE.test(String(p.ch1)) && CHANNEL_LABEL_RE.test(String(p.ch2)))
    .map((p) => ({ ch1: p.ch1, ch2: p.ch2, value: p[band] as number }))
    .sort((a, b) => b.value - a.value);
  const known = [...new Set(all.flatMap((p) => [p.ch1, p.ch2]))];
  return { condition, band, measure: 'wPLI', ...pagePairs(all, f, known) };
}

const COHERENCE_REFERENCES = ['average', 'linked_ears', 'laplacian'] as const;
type CoherenceReference = (typeof COHERENCE_REFERENCES)[number];

function coherenceOn(results: AnalysisResults, condition: Condition, reference: CoherenceReference): Coherence | undefined {
  const conn = results.connectivity?.[condition];
  return reference === 'average' ? conn?.coherence : conn?.coherence_refs?.[reference];
}

/**
 * Magnitude-squared coherence between channel pairs, strongest first, on the average reference or,
 * where the analysis computed them, linked ears or the surface Laplacian.
 */
function coherence(results: AnalysisResults, f: DetailFilter) {
  const reference = (f.reference ?? 'average') as CoherenceReference;
  if (!(COHERENCE_REFERENCES as readonly string[]).includes(reference)) {
    throw new McpUserError(`Unknown reference "${f.reference}". Valid references: ${COHERENCE_REFERENCES.join(', ')}.`);
  }
  const has = (c: Condition) => !!coherenceOn(results, c, 'average')?.matrices || COHERENCE_REFERENCES.some((r) => !!coherenceOn(results, c, r)?.matrices);
  const condition = pickCondition(has, f.condition, 'coherence');
  const available = COHERENCE_REFERENCES.filter((r) => !!coherenceOn(results, condition, r)?.matrices);
  const coh = coherenceOn(results, condition, reference);
  if (!coh?.matrices) {
    throw new McpUserError(`This analysis has no ${reference} coherence for ${condition}. Available references: ${available.join(', ') || 'none'}.`);
  }
  const band = connectivityBand(f);
  const m = coh.matrices[band];
  const channels = (Array.isArray(m?.channels) ? m.channels : []).map(String);
  const all: { ch1: string; ch2: string; value: number }[] = [];
  channels.forEach((ch1, a) => {
    if (!CHANNEL_LABEL_RE.test(ch1)) return;
    for (let b = a + 1; b < channels.length; b++) {
      const value = m.matrix?.[a]?.[b];
      if (CHANNEL_LABEL_RE.test(channels[b]) && isNum(value)) all.push({ ch1, ch2: channels[b], value });
    }
  });
  all.sort((x, y) => y.value - x.value);
  const epochs = isNum(coh.n_epochs) ? coh.n_epochs : null;
  return {
    condition,
    band,
    measure: 'magnitude-squared coherence (0-1)',
    reference,
    available_references: available,
    n_epochs: epochs,
    // what unrelated channels read by chance
    chance_level: epochs ? sig3(1 / epochs) : null,
    ...pagePairs(all, f, channels.filter((c) => CHANNEL_LABEL_RE.test(c))),
  };
}

const KEY_RE = /^[A-Za-z][A-Za-z0-9_-]{0,40}$/;

/** Numbers keyed by channel label, or by a plain key (region names), rounded. */
function numberMap(source: unknown, key: RegExp): Record<string, number> {
  const out: Record<string, number> = {};
  if (!source || typeof source !== 'object') return out;
  for (const [k, v] of Object.entries(source as Record<string, unknown>)) if (key.test(k) && isNum(v)) out[k] = sig3(v);
  return out;
}

/** Graph metrics of the wPLI network per band, including the per-channel and per-region values. */
function network(results: AnalysisResults, f: DetailFilter) {
  const condition = pickCondition((c) => !!results.connectivity?.[c]?.network_metrics, f.condition, 'network metrics');
  const metrics = results.connectivity[condition]!.network_metrics;
  const bands = f.band ? [connectivityBand(f)] : CONNECTIVITY_BAND_NAMES;
  const out: Partial<Record<ConnectivityBandName, object>> = {};
  for (const band of bands) {
    const m = metrics?.[band];
    if (!m) continue;
    out[band] = {
      global_efficiency: sig3(m.global_efficiency),
      mean_clustering_coefficient: sig3(m.mean_clustering_coefficient),
      small_worldness: sig3(m.small_worldness),
      interhemispheric_connectivity: sig3(m.interhemispheric_connectivity),
      clustering_by_channel: numberMap(m.clustering_by_channel, CHANNEL_LABEL_RE),
      node_strength: numberMap(m.node_strength, CHANNEL_LABEL_RE),
      regional_connectivity: numberMap(m.regional_connectivity, KEY_RE),
    };
  }
  return { condition, measure: 'wPLI network', bands: out };
}

/** Individual alpha peak of every channel: frequency and the power at it. */
function alphaPeak(results: AnalysisResults, f: DetailFilter) {
  const condition = pickCondition((c) => !!results.alpha_peak?.[c], f.condition, 'alpha peak');
  const peaks = results.alpha_peak[condition]!;
  const channels: Record<string, { peak_hz: number; peak_power: number | null }> = {};
  for (const [ch, p] of Object.entries(peaks)) {
    if (!CHANNEL_LABEL_RE.test(ch) || !isNum(p?.peak_frequency)) continue;
    channels[ch] = { peak_hz: sig3(p.peak_frequency), peak_power: isNum(p.peak_power) ? sig3(p.peak_power) : null };
  }
  const hz = Object.values(channels).map((c) => c.peak_hz);
  const posterior = [...REGIONAL_CHANNELS.parietal, ...REGIONAL_CHANNELS.occipital].filter((ch) => channels[ch]).map((ch) => channels[ch].peak_hz);
  const avg = (v: number[]) => (v.length ? sig3(mean(v)!) : null);
  return { condition, units: { peak_hz: 'Hz', peak_power: 'µV²/Hz' }, mean_hz: avg(hz), posterior_mean_hz: avg(posterior), channels };
}

/** Lempel-Ziv complexity of every channel, raw and normalized. */
function complexity(results: AnalysisResults, f: DetailFilter) {
  const condition = pickCondition((c) => !!results.lzc?.[c], f.condition, 'complexity');
  const lzc = results.lzc[condition]!;
  const channels: Record<string, { lzc: number | null; normalized: number }> = {};
  for (const [ch, v] of Object.entries(lzc)) {
    if (!CHANNEL_LABEL_RE.test(ch) || !isNum(v?.normalized_lzc)) continue;
    channels[ch] = { lzc: isNum(v.lzc) ? sig3(v.lzc) : null, normalized: sig3(v.normalized_lzc) };
  }
  const values = Object.values(channels).map((c) => c.normalized);
  return { condition, measure: 'Lempel-Ziv complexity', mean_normalized: values.length ? sig3(mean(values)!) : null, channels };
}

/**
 * Microstates: per class, how long it holds, how often it appears and its share of the time.
 * Both conditions unless one is asked for.
 */
function microstates(results: AnalysisResults, f: DetailFilter) {
  const ms = results.microstates;
  const has = (c: Condition) => !!ms?.[c];
  if (f.condition) pickCondition(has, f.condition, 'microstates');
  const wanted = (f.condition ? [f.condition] : (['eo', 'ec'] as const)).filter(has);
  if (wanted.length === 0) {
    throw new McpUserError('This analysis has no microstates: it was run before they were added. Re-analyzing the recording computes them.');
  }
  const conditions: Record<string, unknown> = {};
  for (const c of wanted) {
    const m = ms![c]!;
    if (!('classes' in m)) {
      conditions[c] = { unavailable: m.unavailable };
      continue;
    }
    conditions[c] = {
      seconds_analysed: Math.round(m.seconds),
      variance_explained: sig3(m.gev_total),
      classes: Object.fromEntries(
        Object.entries(m.classes).map(([name, v]) => [
          name,
          { duration_ms: sig3(v.duration_ms), occurrence_per_s: sig3(v.occurrence_hz), coverage: sig3(v.coverage), variance_explained: sig3(v.gev) },
        ])
      ),
    };
  }
  return {
    measure: 'EEG microstates',
    method:
      'Fixed template maps A-D (derived from the healthy reference cohort, 19 channels) fitted to field-strength peaks of the 2-20 Hz, average-referenced, cleaned signal; polarity ignored.',
    units: { duration_ms: 'ms', occurrence_per_s: 'per second', coverage: 'share of analysed time, 0-1', variance_explained: '0-1' },
    zscores: "For these numbers against healthy adults of the same age, call section 'zscores' with measure 'microstates'.",
    conditions,
  };
}

/**
 * One channel (or the mean over a region's channels) averaged into 1 Hz bins. Bin k covers
 * [k, k+1) Hz for k = 1..45, so the first bin is 1-2 Hz and the last holds 45 Hz itself (the
 * analysis ceiling; nothing above it is used). Power is µV²/Hz.
 */
function psd(results: AnalysisResults, f: DetailFilter) {
  const condition = pickCondition((c) => !!results.psd?.[c], f.condition, 'PSD');
  const data = results.psd![condition]!;
  const known = Object.keys(data.channels);

  let target: { channel: string } | { region: string };
  let rows: number[][];
  if (f.region) {
    const chs = regionChannels(f.region);
    rows = chs.filter((c) => data.channels[c]).map((c) => data.channels[c]);
    if (!rows.length) throw new McpUserError(`No ${f.region} channels in this PSD. Valid channels: ${known.join(', ')}.`);
    target = { region: f.region };
  } else if (f.channel) {
    if (!data.channels[f.channel]) throw new McpUserError(`Unknown channel "${f.channel}". Valid channels: ${known.join(', ')}.`);
    rows = [data.channels[f.channel]];
    target = { channel: f.channel };
  } else {
    throw new McpUserError(`Give a channel or a region. Valid channels: ${known.join(', ')}. Valid regions: ${REGION_NAMES.join(', ')}.`);
  }

  const bins = binSpectra(data.freqs, rows).map((m, i) => ({ hz_lo: HZ_BINS[i], hz_hi: HZ_BINS[i] + 1, power: m === null ? null : sig3(m) }));
  return { condition, ...target, units: 'µV²/Hz', bins };
}

const MAX_MAP_CHANNELS = 64;

/**
 * Every channel's spectrum in the same 1 Hz bins as `psd`: the numbers behind the 1 Hz brain maps.
 * `power[i]` belongs to the bin starting at `hz_lo[i]`.
 */
function psdMap(results: AnalysisResults, f: DetailFilter) {
  const condition = pickCondition((c) => !!results.psd?.[c], f.condition, 'PSD');
  const binned = binChannels(results.psd![condition]!);
  const names = Object.keys(binned).filter((ch) => CHANNEL_LABEL_RE.test(ch));
  let selected = names;
  if (f.region) {
    const inRegion = regionChannels(f.region);
    selected = names.filter((ch) => inRegion.includes(ch));
    if (!selected.length) throw new McpUserError(`No ${f.region} channels in this PSD. Valid channels: ${names.join(', ')}.`);
  }
  const channels: Record<string, (number | null)[]> = {};
  for (const ch of selected.slice(0, MAX_MAP_CHANNELS)) channels[ch] = binned[ch].map((v) => (v === null ? null : sig3(v)));
  return { condition, ...(f.region ? { region: f.region } : {}), units: 'µV²/Hz', bin_width_hz: 1, hz_lo: HZ_BINS, channels };
}

const MAX_SPECTROGRAM_TIMES = 40;

/**
 * One channel's time-frequency power, in 1 Hz bins and at most MAX_SPECTROGRAM_TIMES time steps
 * (each the mean of the frames it covers). `power_db[t][i]` is time step t, bin `hz_lo[i]`.
 */
function spectrogramSection(results: AnalysisResults, f: DetailFilter, loaded: SpectrogramLoader) {
  const listed = (Array.isArray(results.spectrogram_channels) ? results.spectrogram_channels : []).filter((c) => CHANNEL_LABEL_RE.test(String(c)));
  const inline = (c: Condition) => results.spectrograms?.[c] ?? null;
  const known = [...new Set([...listed, ...(['eo', 'ec'] as const).flatMap((c) => Object.keys(inline(c) ?? {}))])].filter((c) => CHANNEL_LABEL_RE.test(c));
  if (!known.length) throw new McpUserError('This analysis has no spectrograms.');
  if (!f.channel) throw new McpUserError(`Give a channel. Channels with a spectrogram: ${known.join(', ')}.`);
  if (!known.includes(f.channel)) throw new McpUserError(`No spectrogram for "${f.channel}". Channels with a spectrogram: ${known.join(', ')}.`);
  const channel = f.channel;
  const wanted = f.condition;
  if (wanted && wanted !== 'eo' && wanted !== 'ec') throw new McpUserError(`Unknown condition "${String(wanted)}". Valid conditions: eo, ec.`);

  // Loaded data is the requested channel from the spectrograms file; otherwise use what the results hold
  const condition = loaded?.condition ?? wanted ?? (['ec', 'eo'] as const).find((c) => inline(c)?.[channel]) ?? 'ec';
  const data = loaded?.data ?? inline(condition)?.[channel];
  if (!data || !Array.isArray(data.times) || !Array.isArray(data.freqs) || !Array.isArray(data.power_db)) {
    throw new McpUserError(`The spectrogram for ${channel} (${condition}) is not available right now.`);
  }

  // power_db is [time][frequency]
  const nTimes = Math.min(data.times.length, data.power_db.length);
  const steps = Math.min(nTimes, MAX_SPECTROGRAM_TIMES);
  const times: number[] = [];
  const power: (number | null)[][] = [];
  for (let step = 0; step < steps; step++) {
    const from = Math.floor((step * nTimes) / steps);
    const to = Math.max(from + 1, Math.floor(((step + 1) * nTimes) / steps));
    times.push(Math.round((mean(data.times.slice(from, to).filter(isNum)) ?? NaN) * 10) / 10);
    // each frame is one spectrum; frames of a step pool into its bins
    const frames = data.power_db.slice(from, to).filter(Array.isArray);
    power.push(binSpectra(data.freqs, frames).map((v) => (v === null ? null : sig3(v))));
  }
  return { channel, condition, units: 'dB', bin_width_hz: 1, hz_lo: HZ_BINS, times_s: times, power_db: power, available_channels: known };
}

function events(input: AnalysisInput, f: DetailFilter) {
  const source = conditionOf(input.recording).toLowerCase() as EventSource;
  const all = analysisEvents(input, source).sort(eventOrder);
  // 1-based: page 1 is the first EVENTS_PER_PAGE events
  const page = Number.isInteger(f.page) && (f.page as number) >= 1 ? (f.page as number) : 1;
  const start = (page - 1) * EVENTS_PER_PAGE;
  return {
    total: all.length,
    page,
    items: all.slice(start, start + EVENTS_PER_PAGE),
    next_page: start + EVENTS_PER_PAGE < all.length ? page + 1 : null,
  };
}

const numOrNull = (v: unknown): number | null => (isNum(v) ? sig3(v) : null);

/**
 * The detector summaries behind the event list, plus what the run was computed on: mu rhythm
 * trains, normal-variant screens, paroxysmal slowing, periodic (device) artifacts, the EO/EC
 * segments, the reference, and how detection changed the kept epochs.
 */
function screens(results: AnalysisResults) {
  const out: Record<string, unknown> = {};

  const segments: Partial<Record<Condition, { start_s: number; end_s: number }>> = {};
  for (const c of ['eo', 'ec'] as const) {
    const seg = results.segments?.[c];
    if (seg && isNum(seg.start) && isNum(seg.end)) segments[c] = { start_s: Math.round(seg.start * 10) / 10, end_s: Math.round(seg.end * 10) / 10 };
  }
  if (Object.keys(segments).length) out.segments = segments;

  const ref = results.reference;
  if (ref && typeof ref === 'object') {
    out.reference = {
      recorded: engineText(ref.recorded),
      recorded_source: ref.recorded_source === 'declared' ? 'declared' : 'detected',
      // what the channel labels showed
      basis: ref.evidence ? engineText(ref.evidence) : null,
      applied: ref.applied === 'linked_ears' || ref.applied === 'as_recorded' ? ref.applied : 'average',
    };
  }

  const mu: Record<string, unknown> = {};
  for (const c of ['eo', 'ec'] as const) {
    const m = results.mu_morphology?.[c];
    if (!m) continue;
    const sites: Record<string, unknown> = {};
    for (const site of ['C3', 'C4'] as const) {
      const v = m.sites?.[site];
      if (!v) continue;
      sites[site] = {
        bursts: numOrNull(v.bursts),
        bursts_per_min: numOrNull(v.bursts_per_min),
        burst_time_pct: numOrNull(v.burst_time_pct),
        median_burst_s: numOrNull(v.median_burst_s),
        sharpness_ratio: numOrNull(v.sharpness_ratio),
        rhythmic_trains: numOrNull(v.rhythmic_trains),
      };
    }
    mu[c] = { analyzed_s: numOrNull(m.analyzed_sec), sites };
  }
  if (Object.keys(mu).length) out.mu_rhythm = mu;

  const variants: Record<string, unknown> = {};
  for (const c of ['eo', 'ec'] as const) {
    const v = results.variant_screens?.[c];
    if (!v) continue;
    const entry: Record<string, unknown> = { analyzed_s: numOrNull(v.analyzed_sec) };
    if (v.beta_spindles) {
      entry.beta_spindles = {
        beta_peak_hz: numOrNull(v.beta_spindles.beta_peak_hz),
        beta_peak_db: numOrNull(v.beta_spindles.beta_peak_db),
        spindles: numOrNull(v.beta_spindles.spindles),
        per_min: numOrNull(v.beta_spindles.per_min),
      };
    }
    if (v.fast_alpha) {
      entry.fast_alpha_variant = {
        alpha_hz: numOrNull(v.fast_alpha.alpha_hz),
        fast_peak_hz: numOrNull(v.fast_alpha.fast_peak_hz),
        fast_peak_db: numOrNull(v.fast_alpha.fast_peak_db),
        dominance: numOrNull(v.fast_alpha.dominance),
        posterior_ratio: numOrNull(v.fast_alpha.posterior_ratio),
        reactivity: numOrNull(v.fast_alpha.reactivity),
        bursts: numOrNull(v.fast_alpha.bursts),
      };
    }
    if (v.low_voltage) {
      entry.low_voltage_fast = {
        amplitude_uv: numOrNull(v.low_voltage.amplitude_uv),
        alpha_share: numOrNull(v.low_voltage.alpha_share),
        beta_share: numOrNull(v.low_voltage.beta_share),
        alpha_peak_db: numOrNull(v.low_voltage.alpha_peak_db),
        flagged: v.low_voltage.flagged === true,
      };
    }
    variants[c] = entry;
  }
  if (Object.keys(variants).length) out.normal_variants = variants;

  const slowing: Record<string, unknown> = {};
  for (const c of ['eo', 'ec'] as const) {
    const sl = results.paroxysmal_slowing?.[c];
    if (!sl) continue;
    slowing[c] = {
      analyzed_s: numOrNull(sl.analyzed_sec),
      bursts: numOrNull(sl.bursts),
      bursts_per_min: numOrNull(sl.bursts_per_min),
      burst_time_pct: numOrNull(sl.burst_time_pct),
      patterns: numberMap(sl.patterns, KEY_RE),
    };
  }
  if (Object.keys(slowing).length) out.paroxysmal_slowing = slowing;

  const periodic = results.periodic_artifacts;
  if (periodic && Array.isArray(periodic.artifacts)) {
    const nums = (list: unknown) => (Array.isArray(list) ? list.filter(isNum).slice(0, 40).map((v) => sig3(v)) : []);
    out.periodic_artifacts = {
      removed_before_cleaning: periodic.removed === true,
      artifacts: periodic.artifacts.slice(0, 20).map((a) => ({
        fundamental_hz: numOrNull(a.fundamental),
        harmonics: nums(a.harmonics),
        frequencies_hz: nums(a.frequencies),
        channels: (Array.isArray(a.channels) ? a.channels : [])
          .filter((ch) => ch && CHANNEL_LABEL_RE.test(String(ch.label)))
          .slice(0, MAX_MAP_CHANNELS)
          .map((ch) => ({ label: ch.label, harmonics: nums(ch.harmonics), prominence_db: nums(ch.prominence_db), coverage: numOrNull(ch.coverage) })),
      })),
    };
  }

  const det = results.event_detection;
  if (det && typeof det === 'object') {
    out.event_detection = {
      coverage_tier: ['none', 'A', 'B', 'C'].includes(det.coverage?.tier) ? det.coverage.tier : null,
      detectors: (Array.isArray(det.coverage?.detectors) ? det.coverage.detectors : []).slice(0, 40).map((d) => ({
        detector: engineText(d?.name),
        ran: d?.ran !== false,
        ...(d?.ran === false ? { skipped_reason: engineText(d.skippedReason ?? 'not run') } : {}),
      })),
      counts: numberMap(det.counts, KEY_RE),
      epochs_rejected_by_detection: numOrNull(det.nRejectedEpochsAdded),
      epochs_rejected_after_dismissals: numOrNull(det.nRejectedEpochsNet),
      kept_epoch_fraction_removed: numOrNull(det.retainedEpochFractionRemoved),
      dismissals: {
        applied: numOrNull(det.dismissed?.applied),
        unknown_ids: numOrNull(det.dismissed?.unknownIds),
        not_dismissible: numOrNull(det.dismissed?.notDismissible),
        epochs_restored: numOrNull(det.dismissed?.epochsRestored),
      },
    };
  }

  if (!Object.keys(out).length) throw new McpUserError('This analysis has no detector screens. Re-Analyze in Squiggly to add them.');
  return out;
}

function sloreta(results: AnalysisResults) {
  const stats = results.sloreta?.stats;
  if (!stats) throw new McpUserError('This analysis has no sLORETA results.');
  const conditions: Partial<Record<Condition, Partial<Record<BandName, unknown>>>> = {};
  for (const cond of ['eo', 'ec'] as const) {
    const byBand = stats[cond];
    if (!byBand) continue;
    const bands: Partial<Record<BandName, unknown>> = {};
    for (const band of BAND_NAMES) {
      const s = byBand[band];
      if (!s || !isNum(s.max) || !isNum(s.mean)) continue;
      const p = s.peak;
      bands[band] = {
        max: sig3(s.max),
        mean: sig3(s.mean),
        peak:
          p && Array.isArray(p.mni) && isNum(p.value)
            ? { mni: p.mni.slice(0, 3).map((v) => Math.round(Number(v) * 10) / 10), region: engineText(p.region), value: sig3(p.value) }
            : null,
      };
    }
    if (Object.keys(bands).length) conditions[cond] = bands;
  }
  const sl = results.sloreta!;
  const epochs = sl.epochs_used ?? {};
  const tl = sl.timeline;
  return {
    epochs_used: Object.fromEntries(Object.entries(epochs).filter(([, n]) => isNum(n))),
    voxel_count: numOrNull(sl.voxel_count),
    epoch_s: numOrNull(sl.epoch_sec),
    effective_rank: numOrNull(sl.effective_rank),
    resampled_from_hz: numOrNull(sl.resampled_from_hz),
    channels_interpolated: (Array.isArray(sl.channels_interpolated) ? sl.channels_interpolated : []).filter((c) => CHANNEL_LABEL_RE.test(String(c))),
    bands: (Array.isArray(sl.bands) ? sl.bands : [])
      .filter((b) => (BAND_NAMES as readonly string[]).includes(b?.name) && isNum(b.f_lo) && isNum(b.f_hi))
      .map((b) => ({ band: b.name, hz_lo: b.f_lo, hz_hi: b.f_hi })),
    ...(tl && typeof tl === 'object'
      ? {
          time_lapse: {
            window_s: numOrNull(tl.window_sec),
            hop_s: numOrNull(tl.hop_sec),
            windows: numOrNull(tl.n_windows),
            rejected_windows: Array.isArray(tl.rejected) ? tl.rejected.length : 0,
          },
        }
      : {}),
    conditions,
  };
}

const HRV_KEYS = ['mean_hr_bpm', 'sdnn_ms', 'rmssd_ms', 'pnn50_pct', 'vlf_ms2', 'lf_ms2', 'hf_ms2', 'lf_nu', 'hf_nu', 'lf_hf'] as const;
const HRV_SERIES = ['nn_ms', 'heart_rate_bpm', 'rmssd_ms', 'sdnn_ms', 'pnn50_pct', 'lf_ms2', 'hf_ms2', 'lf_nu', 'hf_nu', 'lf_hf'] as const;

function hrv(results: AnalysisResults) {
  const h = results.hrv;
  if (!h || typeof h !== 'object') throw new McpUserError('This analysis has no HRV results.');
  const summary: Record<string, number | null> = {};
  for (const k of HRV_KEYS) summary[k] = isNum(h.summary?.[k]) ? sig3(h.summary[k] as number) : null;
  const series: Record<string, TimeSeries> = {};
  for (const k of HRV_SERIES) {
    const s = h.series?.[k];
    if (s && Array.isArray(s.t) && Array.isArray(s.v)) series[k] = downsample(s);
  }
  return {
    reliable: h.reliable === true,
    coverage_pct: isNum(h.coverage_pct) ? sig3(h.coverage_pct) : 0,
    beats: isNum(h.beats) ? h.beats : 0,
    duration_s: isNum(h.duration_sec) ? Math.round(h.duration_sec) : null,
    channel: typeof h.channel === 'string' && CHANNEL_LABEL_RE.test(h.channel) ? h.channel : null,
    sample_rate_hz: numOrNull(h.sample_rate),
    notes: (Array.isArray(h.notes) ? h.notes : []).map(engineText).filter((n) => n.length > 0).slice(0, 10),
    summary,
    series,
  };
}

/** At most MAX_SERIES_POINTS points: near-equal buckets, each averaged (t and v), not strided. */
function downsample(s: TimeSeries): TimeSeries {
  const n = Math.min(s.t.length, s.v.length);
  const pairs = Array.from({ length: n }, (_, i) => [s.t[i], s.v[i]]).filter(([t, v]) => isNum(t) && isNum(v));
  const buckets = Math.min(pairs.length, MAX_SERIES_POINTS);
  const t: number[] = [];
  const v: number[] = [];
  for (let i = 0; i < buckets; i++) {
    const bucket = pairs.slice(Math.floor((i * pairs.length) / buckets), Math.floor(((i + 1) * pairs.length) / buckets));
    t.push(Math.round(mean(bucket.map((p) => p[0]))! * 10) / 10); // seconds: keep 0.1 s, sig3 would blur late times
    v.push(sig3(mean(bucket.map((p) => p[1]))!));
  }
  return { t, v };
}

const MAX_BAD_CHANNELS = 64;
const MAX_REASONS = 10;

/** Engine-supplied text: labels must look like electrode names, reasons are sanitized and capped. */
function badChannels(list: NonNullable<AnalysisResults['qc_report']['timeline']>['bad_channels'] | undefined) {
  return (Array.isArray(list) ? list : [])
    .filter((b) => b && typeof b.label === 'string' && CHANNEL_LABEL_RE.test(b.label))
    .slice(0, MAX_BAD_CHANNELS)
    .map((b) => ({
      label: b.label,
      reasons: (Array.isArray(b.reasons) ? b.reasons : [])
        .map(engineText)
        .filter((r) => r.length > 0)
        .slice(0, MAX_REASONS),
      interpolated: b.interpolated === true,
    }));
}

function qc(results: AnalysisResults, f: DetailFilter) {
  const condition = f.condition === 'eo' || f.condition === 'ec' ? f.condition : undefined;
  const tl = results.qc_report.timeline;
  const spans = Array.isArray(tl?.spans) ? tl.spans.filter((s) => Array.isArray(s) && isNum(s[0]) && isNum(s[1])) : [];
  const q = results.qc_report;
  const rejected = (Array.isArray(results.rejected_epochs) ? results.rejected_epochs : []).filter(
    (e) => e && isNum(e.start) && isNum(e.end) && (!condition || String(e.condition).toLowerCase() === condition),
  );
  const perChannel: Record<string, number> = {};
  for (const [ch, list] of Object.entries(tl?.channel_spans ?? {})) {
    if (!CHANNEL_LABEL_RE.test(ch) || !Array.isArray(list)) continue;
    const seconds = list.reduce((t, s) => (Array.isArray(s) && isNum(s[0]) && isNum(s[1]) ? t + (s[1] - s[0]) : t), 0);
    if (seconds > 0) perChannel[ch] = Math.round(seconds * 10) / 10;
  }
  return {
    quality: qualityBlock(results.qc_report, condition),
    cleaning: {
      artifact_mode: engineText(q.artifact_mode),
      profile: q.profile ? engineText(q.profile) : null,
      eye_and_muscle_correction: q.physiological_path ? engineText(q.physiological_path) : null,
      ica_method: q.ica_method ? engineText(q.ica_method) : null,
      asr: q.asr
        ? { ran: q.asr.ran === true, k: numOrNull(q.asr.k), fraction_windows_modified: numOrNull(q.asr.fraction_windows_modified), skipped_reason: q.asr.skipped_reason ? engineText(q.asr.skipped_reason) : null }
        : null,
      manual_artifact_epochs: numOrNull(q.manual_artifact_epochs_count),
      original_sample_rate_hz: numOrNull(q.original_sfreq),
      analysis_sample_rate_hz: numOrNull(q.final_sfreq),
      n_channels: numOrNull(q.n_channels),
      recording_duration_s: numOrNull(tl?.duration_sec),
    },
    rejected_epochs_total: rejected.length,
    rejected_epochs: rejected.slice(0, MAX_SPANS).map((e) => ({
      start_s: Math.round(e.start * 100) / 100,
      end_s: Math.round(e.end * 100) / 100,
      reason: engineText(e.reason),
      condition: String(e.condition).toLowerCase() === 'ec' ? 'ec' : 'eo',
    })),
    rejected_seconds_by_channel: perChannel,
    rejected_spans_total: spans.length,
    rejected_spans: spans.slice(0, MAX_SPANS).map(([a, b]) => [Math.round(a * 100) / 100, Math.round(b * 100) / 100]),
    bad_channels: badChannels(tl?.bad_channels),
  };
}
