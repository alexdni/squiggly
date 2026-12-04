import { describe, it, expect } from 'vitest';
import { channelLabel, formatBytes, formatHours, summarize } from '../dashboard-summary';

const rec = (id: string, project_id: string, n_channels: number | null = 19) => ({
  id, project_id, n_channels, duration_seconds: '120.00', file_size: 1024 * 1024,
});

describe('summarize', () => {
  it('counts each recording once under its latest analysis', () => {
    const { projects, totals } = summarize(
      ['p1', 'p2', 'empty'],
      [rec('a', 'p1'), rec('b', 'p1', 32), rec('c', 'p1'), rec('d', 'p2', null), rec('e', 'p2')],
      [
        { recording_id: 'a', status: 'failed', created_at: '2026-01-01' },
        { recording_id: 'a', status: 'completed', created_at: '2026-01-02' },
        { recording_id: 'b', status: 'failed', created_at: '2026-01-02' },
        { recording_id: 'c', status: 'processing', created_at: '2026-01-02' },
        { recording_id: 'd', status: 'pending', created_at: '2026-01-02' },
      ]
    );
    expect(projects.p1).toMatchObject({ sessions: 3, analyzed: 1, failed: 1, inProgress: 1, notAnalyzed: 0, channels: { 19: 2, 32: 1 }, durationSeconds: 360 });
    expect(projects.p2).toMatchObject({ sessions: 2, analyzed: 0, notAnalyzed: 2, channels: { 19: 1 } });
    expect(projects.empty).toMatchObject({ sessions: 0, channels: {} });
    expect(totals).toMatchObject({ projects: 3, sessions: 5, analyzed: 1, failed: 1, inProgress: 1, notAnalyzed: 2, bytes: 5 * 1024 * 1024 });
  });

  it('ignores recordings of other projects and duplicate rows', () => {
    const { totals } = summarize(['p1'], [rec('a', 'p1'), rec('a', 'p1'), rec('x', 'someone-elses')], []);
    expect(totals.sessions).toBe(1);
  });
});

describe('uploadsByMonth', () => {
  it('covers the last 12 months in order and counts uploads in each', () => {
    const now = new Date('2026-03-15T12:00:00Z');
    const at = (id: string, created_at: string) => ({ ...rec(id, 'p1'), created_at });
    const { totals } = summarize(
      ['p1'],
      [at('a', '2026-03-01T00:00:00Z'), at('b', '2026-03-31T23:59:59Z'), at('c', '2025-04-10T00:00:00Z'), at('old', '2025-03-31T23:00:00Z'), rec('undated', 'p1')],
      [],
      now
    );
    expect(totals.uploadsByMonth).toHaveLength(12);
    expect(totals.uploadsByMonth[0]).toEqual({ month: '2025-04', files: 1 });
    expect(totals.uploadsByMonth[11]).toEqual({ month: '2026-03', files: 2 });
    expect(totals.uploadsByMonth.reduce((n, m) => n + m.files, 0)).toBe(3);
    expect(totals.sessions).toBe(5);
  });
});

describe('labels', () => {
  it('channelLabel', () => {
    expect(channelLabel({})).toBeNull();
    expect(channelLabel({ 19: 4 })).toBe('19 ch');
    expect(channelLabel({ 32: 1, 19: 4, 21: 2 })).toBe('19–32 ch');
  });
  it('formatHours and formatBytes', () => {
    expect(formatHours(0)).toBe('0 min');
    expect(formatHours(42 * 60)).toBe('42 min');
    expect(formatHours(3 * 3600 + 5 * 60)).toBe('3 h 05 min');
    expect(formatBytes(850 * 1024)).toBe('850 KB');
    expect(formatBytes(12.4 * 1024 ** 2)).toBe('12.4 MB');
    expect(formatBytes(1.3 * 1024 ** 3)).toBe('1.3 GB');
  });
});
