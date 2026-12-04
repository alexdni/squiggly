import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getDatabaseClient } from '@/lib/db';
import { getDatabaseMode, type DatabaseClient } from '@/lib/db/types';
import { summarize, type SummaryAnalysis, type SummaryRecording } from '@/lib/dashboard-summary';

// GET /api/dashboard/summary - session and analysis counts for the signed-in user's own projects
// (the ones GET /api/projects lists), per project and in total. Reads a few small columns and one
// number from each analysis's results, never the results themselves.

const PAGE = 1000;

// One number out of the (large) results JSON: the share of epochs rejected. PostgREST and plain
// SQL spell a JSON path with an alias differently.
const REJECTION_COLUMN =
  getDatabaseMode() === 'postgres'
    ? "results->'qc_report'->'artifact_rejection_rate' AS rejection"
    : 'rejection:results->qc_report->artifact_rejection_rate';

/** All rows of `table` whose `column` is one of `values`, fetched in id chunks and pages. */
async function fetchAll<T extends { id?: string }>(
  db: DatabaseClient,
  table: string,
  columns: string,
  column: string,
  values: string[],
  chunk: number
): Promise<T[]> {
  const rows: T[] = [];
  for (let i = 0; i < values.length; i += chunk) {
    const ids = values.slice(i, i + chunk);
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await db.from<T>(table).select(columns).in(column, ids).order('id').limit(PAGE).offset(offset).execute();
      if (error) throw error;
      const page = (data as T[] | null) ?? [];
      rows.push(...page);
      if (page.length < PAGE) break;
    }
  }
  // Pages can overlap by a row at their edges
  const seen = new Set<string>();
  return rows.filter((r) => (r.id ? !seen.has(r.id) && seen.add(r.id) : true));
}

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const db = getDatabaseClient();
    const { data: owned, error } = await db.from<{ id: string }>('projects').select('id').eq('owner_id', user.id).execute();
    if (error) throw error;
    const projectIds = ((owned as { id: string }[] | null) ?? []).map((p) => p.id);

    const recordings = await fetchAll<SummaryRecording>(
      db, 'recordings', 'id, project_id, n_channels, duration_seconds, file_size, created_at', 'project_id', projectIds, 50
    );
    const analyses = await fetchAll<SummaryAnalysis & { id: string }>(
      db, 'analyses', `id, recording_id, status, created_at, ${REJECTION_COLUMN}`, 'recording_id', recordings.map((r) => r.id), 100
    );

    return NextResponse.json(summarize(projectIds, recordings, analyses));
  } catch (error) {
    console.error('Error building dashboard summary:', error);
    return NextResponse.json({ error: 'Could not load the summary' }, { status: 500 });
  }
}
