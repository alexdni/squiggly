import { describe, it, expect } from 'vitest';
import { channelLabel, formatBytes, formatHours, smoothPath, summarize } from '../dashboard-summary';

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

describe('quality', () => {
  it('bands analyzed files by rejection rate and reports the median', () => {
    const rates = [0, 4.99, 5, 9.9, 10, 19.99, 20, 29.9, 30, 87.5];
    const recs = rates.map((_, i) => rec(`r${i}`, 'p1'));
    const analyses = rates.map((rejection, i) => ({ recording_id: `r${i}`, status: 'completed', created_at: '2026-01-02', rejection }));
    const { totals } = summarize(['p1'], recs, analyses);
    expect(totals.quality.bands).toEqual([2, 2, 2, 2, 2]);
    expect(totals.quality.assessed).toBe(10);
    expect(totals.quality.median).toBe((10 + 19.99) / 2);
    // 5-point steps: 0-5, 5-10, 10-15, 15-20, 20-25, 25-30, 30-35 ... 85-90
    expect(totals.quality.histogram).toHaveLength(20);
    expect(totals.quality.histogram.slice(0, 7)).toEqual([2, 2, 1, 1, 1, 1, 1]);
    expect(totals.quality.histogram[17]).toBe(1);
    expect(totals.quality.histogram.reduce((a, b) => a + b, 0)).toBe(10);
  });

  it('uses only the latest completed analysis that states a rate', () => {
    const { totals } = summarize(
      ['p1'],
      [rec('a', 'p1'), rec('b', 'p1'), rec('c', 'p1'), rec('d', 'p1'), rec('e', 'p1')],
      [
        { recording_id: 'a', status: 'completed', created_at: '2026-01-01', rejection: 50 },
        { recording_id: 'a', status: 'completed', created_at: '2026-01-02', rejection: '3.2' },
        { recording_id: 'b', status: 'failed', created_at: '2026-01-02', rejection: 40 },
        { recording_id: 'c', status: 'completed', created_at: '2026-01-02', rejection: null },
        { recording_id: 'd', status: 'completed', created_at: '2026-01-02' },
        { recording_id: 'e', status: 'completed', created_at: '2026-01-02', rejection: 'n/a' },
      ]
    );
    expect(totals.quality).toMatchObject({ bands: [1, 0, 0, 0, 0], assessed: 1, median: 3.2 });
    expect(totals.quality.histogram[0]).toBe(1);
  });

  it('is empty when nothing is analyzed', () => {
    expect(summarize(['p1'], [rec('a', 'p1')], []).totals.quality).toMatchObject({ bands: [0, 0, 0, 0, 0], assessed: 0, median: null });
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

describe('smoothPath', () => {
  it('passes through every point and stays within the values it joins', () => {
    const points: Array<[number, number]> = [[0, 100], [10, 100], [20, 0], [30, 80], [40, 100]];
    const d = smoothPath(points);
    expect(d.startsWith('M0,100')).toBe(true);
    for (const [x, y] of points.slice(1)) expect(d).toContain(` ${x},${y}`);
    // every control and end point's y stays inside the data's range: no overshoot past the baseline
    const ys = [...d.matchAll(/[\d.-]+,([\d.-]+)/g)].map((m) => Number(m[1]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(100);
  });
  it('handles zero and one point', () => {
    expect(smoothPath([])).toBe('');
    expect(smoothPath([[3, 4]])).toBe('M3,4');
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
