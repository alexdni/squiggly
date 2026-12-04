// Counts shown on the dashboard: per project and for the whole account. Pure functions, so the
// same numbers can be computed from rows fetched by any database client.

export interface SummaryRecording {
  id: string;
  project_id: string;
  n_channels: number | null;
  duration_seconds: number | string | null;
  file_size: number | string | null;
  /** upload time, ISO */
  created_at?: string | null;
}

export interface SummaryAnalysis {
  recording_id: string;
  status: string;
  created_at: string;
  /** results.qc_report.artifact_rejection_rate: percent of the recording's epochs rejected */
  rejection?: number | string | null;
}

export interface UsageStats {
  /** recordings */
  sessions: number;
  /** latest analysis completed */
  analyzed: number;
  /** latest analysis failed */
  failed: number;
  /** latest analysis running */
  inProgress: number;
  /** no analysis yet, or one that has not been started */
  notAnalyzed: number;
  /** sessions per channel count, e.g. { 19: 12, 32: 1 } */
  channels: Record<number, number>;
  durationSeconds: number;
  bytes: number;
}

/** Files uploaded in one calendar month (UTC). */
export interface MonthCount {
  /** 'YYYY-MM' */
  month: string;
  files: number;
}

/**
 * Upper edges (percent, exclusive) of the rejection bands; the last band is everything from 30 up.
 * Over 30% rejected is where Squiggly treats an analysis as low confidence.
 */
export const REJECTION_EDGES = [5, 10, 20, 30] as const;
export const REJECTION_LABELS = ['Under 5%', '5–10%', '10–20%', '20–30%', '30% or more'] as const;

/** How noisy the source files were: analyzed files by share of epochs rejected as artifact. */
export interface QualityStats {
  /** files per band, in REJECTION_LABELS order */
  bands: number[];
  /** analyzed files that report a rejection rate */
  assessed: number;
  /** median rejection rate of those files, percent; null when none */
  median: number | null;
  /** files per step of REJECTION_STEP percent, from 0 to 100, for the distribution curve */
  histogram: number[];
}

/** Width, in percent of the recording rejected, of one step of the distribution curve. */
export const REJECTION_STEP = 5;

/** Months the uploads chart covers, ending with the current one. */
export const UPLOAD_MONTHS = 12;

export interface DashboardSummary {
  totals: UsageStats & { projects: number; uploadsByMonth: MonthCount[]; quality: QualityStats };
  projects: Record<string, UsageStats>;
}

const empty = (): UsageStats => ({
  sessions: 0,
  analyzed: 0,
  failed: 0,
  inProgress: 0,
  notAnalyzed: 0,
  channels: {},
  durationSeconds: 0,
  bytes: 0,
});

const num = (value: number | string | null): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Each recording counts once, under the status of its most recent analysis. */
export function summarize(
  projectIds: string[],
  recordings: SummaryRecording[],
  analyses: SummaryAnalysis[],
  now: Date = new Date()
): DashboardSummary {
  const latest = new Map<string, SummaryAnalysis>();
  for (const a of analyses) {
    const seen = latest.get(a.recording_id);
    if (!seen || a.created_at > seen.created_at) latest.set(a.recording_id, a);
  }

  const projects: Record<string, UsageStats> = Object.fromEntries(projectIds.map((id) => [id, empty()]));
  const months: MonthCount[] = Array.from({ length: UPLOAD_MONTHS }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (UPLOAD_MONTHS - 1 - i), 1));
    return { month: d.toISOString().slice(0, 7), files: 0 };
  });
  const monthIndex = new Map(months.map((m, i) => [m.month, i]));
  const bands = REJECTION_LABELS.map(() => 0);
  const rates: number[] = [];
  const totals = {
    ...empty(),
    projects: projectIds.length,
    uploadsByMonth: months,
    quality: { bands, assessed: 0, median: null, histogram: Array.from({ length: 100 / REJECTION_STEP }, () => 0) } as QualityStats,
  };
  const counted = new Set<string>();

  for (const r of recordings) {
    const project = projects[r.project_id];
    if (!project || counted.has(r.id)) continue;
    counted.add(r.id);
    const analysis = latest.get(r.id);
    const status = analysis?.status;
    // Text or a missing value is not a rate; Number(null) would read as a clean 0
    const raw = analysis?.rejection;
    const rate = raw === null || raw === undefined || raw === '' ? NaN : Number(raw);
    if (status === 'completed' && Number.isFinite(rate) && rate >= 0) {
      const band = REJECTION_EDGES.findIndex((edge) => rate < edge);
      bands[band === -1 ? bands.length - 1 : band] += 1;
      rates.push(rate);
      const step = Math.min(totals.quality.histogram.length - 1, Math.floor(rate / REJECTION_STEP));
      totals.quality.histogram[step] += 1;
    }
    const bucket: keyof Pick<UsageStats, 'analyzed' | 'failed' | 'inProgress' | 'notAnalyzed'> =
      status === 'completed' ? 'analyzed' : status === 'failed' ? 'failed' : status === 'processing' ? 'inProgress' : 'notAnalyzed';
    const channels = num(r.n_channels);
    const month = monthIndex.get((r.created_at ?? '').slice(0, 7));
    if (month !== undefined) months[month].files += 1;
    for (const stats of [project, totals]) {
      stats.sessions += 1;
      stats[bucket] += 1;
      if (channels) stats.channels[channels] = (stats.channels[channels] ?? 0) + 1;
      stats.durationSeconds += num(r.duration_seconds);
      stats.bytes += num(r.file_size);
    }
  }
  rates.sort((a, b) => a - b);
  totals.quality.assessed = rates.length;
  if (rates.length > 0) {
    const mid = rates.length >> 1;
    totals.quality.median = rates.length % 2 ? rates[mid] : (rates[mid - 1] + rates[mid]) / 2;
  }
  return { totals, projects };
}

/** "19 ch", "19–32 ch", or null when no session states its channel count. */
export function channelLabel(channels: Record<number, number>): string | null {
  const counts = Object.keys(channels).map(Number).sort((a, b) => a - b);
  if (counts.length === 0) return null;
  return counts.length === 1 ? `${counts[0]} ch` : `${counts[0]}–${counts[counts.length - 1]} ch`;
}

/** "42 min", "3 h 05 min", "0 min". */
export function formatHours(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}

/** "850 KB", "12.4 MB", "1.3 GB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

/**
 * An SVG path through the points that never rises above or dips below the values it joins
 * (monotone cubic interpolation), so a smoothed distribution cannot show a share under zero.
 */
export function smoothPath(points: Array<[number, number]>): string {
  const n = points.length;
  if (n === 0) return '';
  if (n === 1) return `M${points[0][0]},${points[0][1]}`;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1][0] - points[i][0]);
    slope.push((points[i + 1][1] - points[i][1]) / dx[i]);
  }
  const tangent: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    tangent.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2);
  }
  tangent.push(slope[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i] / slope[i];
    const b = tangent[i + 1] / slope[i];
    const size = a * a + b * b;
    if (size > 9) {
      const scale = 3 / Math.sqrt(size);
      tangent[i] = scale * a * slope[i];
      tangent[i + 1] = scale * b * slope[i];
    }
  }
  const r = (v: number) => Math.round(v * 100) / 100;
  let d = `M${r(points[0][0])},${r(points[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    d += ` C${r(x0 + dx[i] / 3)},${r(y0 + (tangent[i] * dx[i]) / 3)} ${r(x1 - dx[i] / 3)},${r(y1 - (tangent[i + 1] * dx[i]) / 3)} ${r(x1)},${r(y1)}`;
  }
  return d;
}
