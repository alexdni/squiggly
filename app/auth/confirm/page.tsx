import { redirect } from 'next/navigation';
import AuthCard from '@/components/auth/AuthCard';
import { ConfirmEmailLink } from '@/components/auth/EmailPasswordForms';
import { emailLinkType, isTokenHash } from '@/lib/auth/email-links';

export const dynamic = 'force-dynamic';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string | string[]; type?: string | string[] }>;
}) {
  if (process.env.AUTH_MODE === 'local') redirect('/login');

  const params = await searchParams;
  const tokenHash = typeof params.token_hash === 'string' && isTokenHash(params.token_hash) ? params.token_hash : null;
  const type = emailLinkType(typeof params.type === 'string' ? params.type : null);

  return (
    <AuthCard subtitle={type === 'recovery' ? 'Choose a new password' : 'Confirm your email address'}>
      <ConfirmEmailLink tokenHash={tokenHash} type={type} />
    </AuthCard>
  );
}
