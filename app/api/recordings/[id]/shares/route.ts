import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getDatabaseClient } from '@/lib/db';
import { checkProjectPermission } from '@/lib/rbac';
import { sendShareEmail } from '@/lib/server/shareEmail';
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
} from '@/lib/server/shares';

// Sharing one recording with people by email. Only owners and collaborators of the recording's
// project may list, add or remove shares; everyone else gets the same 404 as a missing recording.

type Props = { params: Promise<{ id: string }> };

const publicShare = (s: ShareRow) => ({ id: s.id, email: s.recipient_email, shared_by: s.shared_by_email, created_at: s.created_at });

async function authorize(recordingId: string): Promise<{ user: SessionUser } | NextResponse> {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const notFound = NextResponse.json({ error: 'Recording not found' }, { status: 404 });
  if (!sharingEnabled() || !isUuid(recordingId)) return notFound;
  const db = getDatabaseClient();
  const { data } = await db.from('recordings').select('project_id').eq('id', recordingId).single();
  const projectId = (data as { project_id?: string } | null)?.project_id;
  if (!projectId || !(await checkProjectPermission(projectId, user.id, 'recording:share', db))) return notFound;
  return { user };
}

export async function GET(_request: Request, props: Props) {
  const { id } = await props.params;
  try {
    const auth = await authorize(id);
    if (auth instanceof NextResponse) return auth;
    return NextResponse.json({ shares: (await listShares(id)).map(publicShare) });
  } catch (error) {
    console.error('Error listing shares:', error);
    return NextResponse.json({ error: 'Could not load sharing' }, { status: 500 });
  }
}

export async function POST(request: Request, props: Props) {
  const { id } = await props.params;
  try {
    const auth = await authorize(id);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json().catch(() => null);
    const email = normalizeEmail((body as { email?: unknown } | null)?.email);
    if (!email) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });

    const result = await createShare(auth.user, id, email);
    if (!result.ok) {
      const message = {
        self: 'That is your own address. You already have this session.',
        'too-many-recipients': `A session can be shared with up to ${MAX_SHARES_PER_RECORDING} people. Remove someone first.`,
        'daily-limit': `You can share with up to ${MAX_SHARES_PER_DAY} new people a day. Try again tomorrow.`,
        failed: 'Could not share the session. Try again.',
      }[result.reason];
      const status = result.reason === 'failed' ? 500 : result.reason === 'daily-limit' ? 429 : 400;
      return NextResponse.json({ error: message }, { status });
    }

    // One invitation per share: sharing again with the same person sends nothing more
    // The site the sharer is on, so a link made on a preview deployment opens that deployment
    const origin = new URL(request.url).origin;
    const emailSent = result.created
      ? await sendShareEmail(email, auth.user.email, `${origin}/shared/${result.share.id}`)
      : false;

    return NextResponse.json(
      { share: publicShare(result.share), created: result.created, emailSent },
      { status: result.created ? 201 : 200 }
    );
  } catch (error) {
    console.error('Error sharing recording:', error);
    return NextResponse.json({ error: 'Could not share the session. Try again.' }, { status: 500 });
  }
}

export async function DELETE(request: Request, props: Props) {
  const { id } = await props.params;
  try {
    const auth = await authorize(id);
    if (auth instanceof NextResponse) return auth;
    const shareId = new URL(request.url).searchParams.get('shareId');
    if (!isUuid(shareId)) return NextResponse.json({ error: 'shareId is required' }, { status: 400 });
    if (!(await removeShare(id, shareId))) {
      return NextResponse.json({ error: 'Could not stop sharing. Try again.' }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error removing share:', error);
    return NextResponse.json({ error: 'Could not stop sharing. Try again.' }, { status: 500 });
  }
}
