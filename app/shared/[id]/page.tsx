import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { emailHasAccount, getShare, isUuid, shareDestination, sharingEnabled } from '@/lib/server/shares';

// Where the link in a share invitation lands. It shows nothing itself: a signed-in recipient goes
// to the shared session, anyone else to sign-in or, when the invited address has no account yet,
// to sign-up, and back here afterwards. Holding the link grants no access: the session opens only
// for an account whose confirmed address is the one it was shared with.
export const dynamic = 'force-dynamic';

export default async function SharedLinkPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  if (!sharingEnabled() || !isUuid(id)) redirect('/dashboard');

  const user = await getCurrentUser();
  if (user) redirect(await shareDestination(user, id));

  const share = await getShare(id);
  const hasAccount = share ? await emailHasAccount(share.recipient_email) : true;
  redirect(`/${hasAccount ? 'login' : 'signup'}?notice=shared&redirect=${encodeURIComponent(`/shared/${id}`)}`);
}
