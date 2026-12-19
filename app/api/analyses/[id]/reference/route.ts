import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { analysisReadAccess } from '@/lib/server/shares';
import type { AnalysisResults } from '@/lib/analysis-results';
import { buildReferenceComparison } from '@/lib/server/norms/comparison';
import { getActiveNormModel } from '@/lib/server/norms/store';
import { parseEventReviews } from '@/lib/server/eventReviews';

/**
 * GET /api/analyses/[id]/reference?age=34 - where this recording sits among the reference cohort
 * (healthy adults from public datasets, analysed with this pipeline) at the subject's age. The age
 * comes from the query, else from the recording.
 */
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const access = await analysisReadAccess(user, params.id);
    if (!access) return NextResponse.json({ error: 'Analysis not found' }, { status: 404 });

    const { data: analysis } = await access.db.from('analyses').select('recording_id, results, config').eq('id', params.id).single();
    const row = analysis as { recording_id: string; results: AnalysisResults | null; config?: { event_reviews?: unknown } | null } | null;
    if (!row) return NextResponse.json({ error: 'Analysis not found' }, { status: 404 });
    const { data: recording } = await access.db.from('recordings').select('subject_age').eq('id', row.recording_id).single();
    const stored = (recording as { subject_age?: number | string | null } | null)?.subject_age;
    const recordingAge = stored === null || stored === undefined ? null : Number(stored);

    const asked = new URL(request.url).searchParams.get('age');
    const body = buildReferenceComparison(await getActiveNormModel(), row.results, asked !== null && asked !== '' ? Number(asked) : null, recordingAge, parseEventReviews(row.config?.event_reviews));
    return NextResponse.json(body);
  } catch (error) {
    console.error('Error building reference comparison:', error);
    return NextResponse.json({ error: 'Failed to build the reference comparison' }, { status: 500 });
  }
}
