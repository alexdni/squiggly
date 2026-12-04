import 'server-only';
// The list / add / remove handlers behind /api/recordings/[id]/shares and
// /api/projects/[id]/shares. Only owners and collaborators of the project may use them; everyone
// else gets the same 404 as a missing recording or project.

import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getDatabaseClient } from '@/lib/db';
import { checkProjectPermission } from '@/lib/rbac';
import { sendShareEmail, shareLinkOrigin } from '@/lib/server/shareEmail';
import {
  createShare,
  isUuid,
  listShares,
  MAX_SHARES_PER_DAY,
  MAX_SHARES_PER_RECORDING,
  normalizeEmail,
  removeShare,
  sharingEnabled,
  type SessionUser,
  type ShareRow,
  type ShareScope,
} from '@/lib/server/shares';

const NOUN: Record<ShareScope, 'session' | 'project'> = { recording: 'session', project: 'project' };

const publicShare = (s: ShareRow) => ({ id: s.id, email: s.recipient_email, shared_by: s.shared_by_email, created_at: s.created_at });

async function authorize(scope: ShareScope, targetId: string): Promise<{ user: SessionUser } | NextResponse> {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const notFound = NextResponse.json({ error: scope === 'project' ? 'Project not found' : 'Recording not found' }, { status: 404 });
  if (!sharingEnabled() || !isUuid(targetId)) return notFound;
  const db = getDatabaseClient();
  let projectId: string | undefined = targetId;
  if (scope === 'recording') {
    const { data } = await db.from('recordings').select('project_id').eq('id', targetId).single();
    projectId = (data as { project_id?: string } | null)?.project_id;
  }
  if (!projectId || !(await checkProjectPermission(projectId, user.id, 'recording:share', db))) return notFound;
  return { user };
}

export async function listSharesResponse(scope: ShareScope, targetId: string) {
  try {
    const auth = await authorize(scope, targetId);
    if (auth instanceof NextResponse) return auth;
    return NextResponse.json({ shares: (await listShares(scope, targetId)).map(publicShare) });
  } catch (error) {
    console.error('Error listing shares:', error);
    return NextResponse.json({ error: 'Could not load sharing' }, { status: 500 });
  }
}

export async function createShareResponse(scope: ShareScope, targetId: string, request: Request) {
  const noun = NOUN[scope];
  try {
    const auth = await authorize(scope, targetId);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json().catch(() => null);
    const email = normalizeEmail((body as { email?: unknown } | null)?.email);
    if (!email) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });

    const result = await createShare(auth.user, scope, targetId, email);
    if (!result.ok) {
      const message = {
        self: `That is your own address. You already have this ${noun}.`,
        'too-many-recipients': `A ${noun} can be shared with up to ${MAX_SHARES_PER_RECORDING} people. Remove someone first.`,
        'daily-limit': `You can share with up to ${MAX_SHARES_PER_DAY} new people a day. Try again tomorrow.`,
        failed: `Could not share the ${noun}. Try again.`,
      }[result.reason];
      const status = result.reason === 'failed' ? 500 : result.reason === 'daily-limit' ? 429 : 400;
      return NextResponse.json({ error: message }, { status });
    }

    // One invitation per share: sharing again with the same person sends nothing more
    const emailSent = result.created
      ? await sendShareEmail(email, auth.user.email, `${shareLinkOrigin(request.url)}/shared/${result.share.id}`, noun)
      : false;

    return NextResponse.json(
      { share: publicShare(result.share), created: result.created, emailSent },
      { status: result.created ? 201 : 200 }
    );
  } catch (error) {
    console.error(`Error sharing ${noun}:`, error);
    return NextResponse.json({ error: `Could not share the ${noun}. Try again.` }, { status: 500 });
  }
}

export async function removeShareResponse(scope: ShareScope, targetId: string, request: Request) {
  try {
    const auth = await authorize(scope, targetId);
    if (auth instanceof NextResponse) return auth;
    const shareId = new URL(request.url).searchParams.get('shareId');
    if (!isUuid(shareId)) return NextResponse.json({ error: 'shareId is required' }, { status: 400 });
    if (!(await removeShare(scope, targetId, shareId))) {
      return NextResponse.json({ error: 'Could not stop sharing. Try again.' }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error removing share:', error);
    return NextResponse.json({ error: 'Could not stop sharing. Try again.' }, { status: 500 });
  }
}
