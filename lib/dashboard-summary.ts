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

/** Months the uploads chart covers, ending with the current one. */
export const UPLOAD_MONTHS = 12;

export interface DashboardSummary {
  totals: UsageStats & { projects: number; uploadsByMonth: MonthCount[] };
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
  const totals = { ...empty(), projects: projectIds.length, uploadsByMonth: months };
  const counted = new Set<string>();

  for (const r of recordings) {
    const project = projects[r.project_id];
    if (!project || counted.has(r.id)) continue;
    counted.add(r.id);
    const status = latest.get(r.id)?.status;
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
