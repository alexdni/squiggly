import { redirect } from 'next/navigation';
import AnalysisDetailsClient from '@/components/AnalysisDetailsClient';
import { getCurrentUser } from '@/lib/auth';
import { analysisReadAccess } from '@/lib/server/shares';
import { checkProjectPermission } from '@/lib/rbac';
import { withRecordingCondition } from '@/lib/server/relabel';

interface AnalysisPageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function AnalysisPage(props: AnalysisPageProps) {
  const params = await props.params;
  const user = await getCurrentUser();

  if (!user) {
    redirect('/login?expired=1');
  }

  // Project members read with their own access; someone the recording was shared with reads
  // through the server and gets a view-only page
  const access = await analysisReadAccess(user, params.id);
  if (!access) {
    redirect('/projects');
  }
  const db = access.db;

  // Fetch analysis
  const { data: analysis, error: analysisError } = await db
    .from('analyses')
    .select('*')
    .eq('id', params.id)
    .single();

  if (analysisError || !analysis) {
    redirect('/projects');
  }

  // Fetch recording data separately
  const analysisRecord = analysis as Record<string, unknown>;
  const { data: recording } = await db
    .from('recordings')
    .select('*')
    .eq('id', analysisRecord.recording_id)
    .single();

  // Same edit permission as PATCH /api/analyses/[id] and the event-reviews route: owners and
  // collaborators may review detected events; viewers only see the decisions.
  const canEdit =
    access.via === 'project' ? await checkProjectPermission(access.projectId, user.id, 'analysis:create') : false;

  // Combine the data in the format expected by the client component
  // Results of an unlabelled run filed under the other condition are shown under the recording's own
  const analysisWithRecording = {
    ...withRecordingCondition(analysis as Record<string, unknown>, recording as never),
    recording: recording || null,
  } as any;

  return (
    <AnalysisDetailsClient
      analysis={analysisWithRecording}
      user={user as any}
      canEdit={canEdit}
      sharedBy={access.via === 'share' ? access.sharedBy : undefined}
      sharedProjectId={access.via === 'share' && access.sharedProject ? access.projectId : undefined}
    />
  );
}
