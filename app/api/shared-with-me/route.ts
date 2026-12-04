import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { listSharedWith } from '@/lib/server/shares';

/** GET /api/shared-with-me - sessions other people have shared with the signed-in user. */
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ sessions: await listSharedWith(user) });
  } catch (error) {
    console.error('Error listing shared sessions:', error);
    return NextResponse.json({ error: 'Could not load shared sessions' }, { status: 500 });
  }
}
