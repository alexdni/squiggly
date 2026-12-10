import 'server-only';
// Data-quality block and confidence grading from the analysis QC report.

import type { QcReportSummary } from '@/lib/analysis-results';

export type Confidence = 'high' | 'moderate' | 'low';

export interface QualityBlock {
  rejection_pct: number;
  epochs_kept: { eo?: number; ec?: number };
  bad_channels: string[];
  interpolated_channels: string[];
  ica_components_removed: number;
  ica_removed_labels: string[];
  asr_applied: boolean;
  /** present when GEDAI denoising ran: how hard it was set and the share of signal variance it removed */
  gedai?: { strength: 'mild' | 'balanced' | 'strong'; fraction_removed: number; channels: number };
  warnings: string[];
  confidence: Confidence;
  reasons: string[];
}

const ORDER: Confidence[] = ['low', 'moderate', 'high'];

/** Engine-supplied channel labels must look like electrode names to be shown. */
export const CHANNEL_LABEL_RE = /^[A-Za-z0-9-]{1,8}$/;

export function channelLabels(list: unknown): string[] {
  return Array.isArray(list) ? list.filter((c): c is string => typeof c === 'string' && CHANNEL_LABEL_RE.test(c)) : [];
}

const MAX_TEXT_CHARS = 80;

/** Engine free text (reasons, labels, region names): sanitized like a warning and capped. */
export function engineText(v: unknown): string {
  return sanitizeWarning(String(v ?? '')).slice(0, MAX_TEXT_CHARS);
}

const MAX_REJECTION_PCT = 30;
const MAX_BAD_CHANNEL_FRACTION = 0.15;
const MIN_CLEAN_EPOCHS = 20;
const MAX_ICA_COMPONENTS = 5;
/** GEDAI removing more than this share of the variance marks a very noisy recording. */
const HIGH_GEDAI_REMOVAL = 0.4;
const GEDAI_STRENGTH_NAMES = { 'auto-': 'mild', auto: 'balanced', 'auto+': 'strong' } as const;

/** Stored results are untrusted JSON: only numbers and a known strength are passed on. */
function gedaiBlock(qc: QcReportSummary): QualityBlock['gedai'] | null {
  const g = qc.gedai as Record<string, unknown> | undefined;
  if (!g || g.ran !== true) return null;
  const strength = GEDAI_STRENGTH_NAMES[g.strength as keyof typeof GEDAI_STRENGTH_NAMES];
  const removed = g.mean_enova;
  const channels = g.n_channels;
  if (!strength || typeof removed !== 'number' || !Number.isFinite(removed)) return null;
  return {
    strength,
    fraction_removed: Math.round(Math.max(0, removed) * 1000) / 1000,
    channels: typeof channels === 'number' && Number.isFinite(channels) ? Math.round(channels) : 0,
  };
}

export function worse(a: Confidence, b: Confidence): Confidence {
  return ORDER[Math.min(ORDER.indexOf(a), ORDER.indexOf(b))];
}

export function stepDown(c: Confidence): Confidence {
  return ORDER[Math.max(ORDER.indexOf(c) - 1, 0)];
}

/** Python-era analyses have no engine stamp and an older result shape. */
export function isLegacyResults(r: unknown): boolean {
  if (!r || typeof r !== 'object') return false;
  const res = r as Record<string, unknown>;
  const meta = res.processing_metadata as { engine?: unknown } | undefined;
  if (meta?.engine) return false;
  const visuals = res.visuals;
  if (visuals && typeof visuals === 'object' && Object.keys(visuals).length > 0) return true;
  if (res.coherence && !res.connectivity) return true;
  const qc = res.qc_report as { final_epochs_eo?: unknown } | undefined;
  return typeof qc?.final_epochs_eo !== 'number';
}

export function qualityBlock(qc: QcReportSummary, condition?: 'eo' | 'ec'): QualityBlock {
  const reasons: string[] = [];
  let confidence: Confidence = 'high';

  const condRate = condition === 'eo' ? qc.eo_rejection_rate : condition === 'ec' ? qc.ec_rejection_rate : undefined;
  const rejection = typeof condRate === 'number' ? condRate : qc.artifact_rejection_rate;

  const epochs_kept: { eo?: number; ec?: number } = condition
    ? { [condition]: condition === 'eo' ? qc.final_epochs_eo : qc.final_epochs_ec }
    : { eo: qc.final_epochs_eo, ec: qc.final_epochs_ec };

  // The grade uses the engine's count; only electrode-like labels are shown
  const badCount = Array.isArray(qc.bad_channels) ? qc.bad_channels.length : 0;

  if (rejection > MAX_REJECTION_PCT) {
    confidence = 'low';
    reasons.push(`${round(rejection)}% of epochs rejected (over ${MAX_REJECTION_PCT}%)`);
  }
  if (qc.n_channels > 0 && badCount / qc.n_channels > MAX_BAD_CHANNEL_FRACTION) {
    confidence = 'low';
    reasons.push(
      `${badCount} of ${qc.n_channels} channels marked bad (over ${MAX_BAD_CHANNEL_FRACTION * 100}%)`,
    );
  }

  // Without a condition, an empty side (e.g. EO-only file) is not "few epochs"
  const considered = (['eo', 'ec'] as const).filter((c) => (condition ? c === condition : (epochs_kept[c] ?? 0) > 0));
  for (const c of considered) {
    const n = epochs_kept[c] ?? 0;
    if (n < MIN_CLEAN_EPOCHS) {
      if (confidence === 'high') confidence = 'moderate';
      reasons.push(`Only ${n} clean ${c.toUpperCase()} epochs (fewer than ${MIN_CLEAN_EPOCHS})`);
    }
  }

  const gedai = gedaiBlock(qc);
  if (gedai && gedai.fraction_removed > HIGH_GEDAI_REMOVAL) {
    reasons.push(
      `GEDAI removed ${Math.round(gedai.fraction_removed * 100)}% of the signal variance (more than ${Math.round(HIGH_GEDAI_REMOVAL * 100)}%); a recording this noisy leaves less to trust`
    );
  }

  if (qc.ica_components_removed > MAX_ICA_COMPONENTS) {
    reasons.push(`${qc.ica_components_removed} ICA components removed (more than ${MAX_ICA_COMPONENTS}); ICA can distort signal`);
  }

  return {
    rejection_pct: rejection,
    epochs_kept,
    bad_channels: channelLabels(qc.bad_channels),
    interpolated_channels: channelLabels(qc.interpolated_channels),
    ica_components_removed: qc.ica_components_removed,
    ica_removed_labels: (Array.isArray(qc.ica_removed_labels) ? qc.ica_removed_labels : []).map(engineText).filter((l) => l.length > 0),
    asr_applied: qc.asr?.ran === true,
    ...(gedai ? { gedai } : {}),
    warnings: (qc.warnings ?? []).map(sanitizeWarning).filter((w) => w.length > 0),
    confidence,
    reasons,
  };
}

const URL_RE = /\b[a-z][a-z0-9+.-]*:\/\/\S*/gi;
// absolute or relative path with two or more segments, a file-like relative path, or a Windows path
const PATH_RE = /(?:[a-z]:)?[\w.~@%+-]*(?:[\\/][\w.@%+-]+){2,}[\\/]?|\b[\w.-]+(?:[\\/][\w.@%+-]+)+\.\w{1,5}\b|(?:^|\s)\/[\w.@%+-]+\.\w{1,5}\b/gi;
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const LONG_HEX_RE = /\b[0-9a-f]{16,}\b/gi;
const KERNEL_ID_RE = /\bkernel\s+[^\s:,;.]+/gi;
// "<what> failed: <exception message>" and the like: keep the human-readable prefix only
const DETAIL_AFTER_RE = /^(.*?\b(?:failed|unavailable|could not be computed from [^:]*)):\s.*$/is;

/**
 * QC warnings are partly built from exception messages, which can carry server paths, storage
 * URLs and kernel ids. Keep the readable statement, drop the detail.
 */
export function sanitizeWarning(w: string): string {
  let s = typeof w === 'string' ? w : '';
  let prev: string;
  do {
    prev = s;
    s = s.replace(/\s*\([^()]*\)/g, '');
  } while (s !== prev);
  const cut = DETAIL_AFTER_RE.exec(s);
  if (cut) s = `${cut[1]}.`;
  s = s
    .replace(URL_RE, '')
    .replace(PATH_RE, ' ')
    .replace(UUID_RE, '')
    .replace(LONG_HEX_RE, '')
    .replace(KERNEL_ID_RE, 'kernel')
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return /^[\s.,;:()-]*$/.test(s) ? '' : s;
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
