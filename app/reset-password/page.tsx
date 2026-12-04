import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import AuthCard from '@/components/auth/AuthCard';
import { ResetPasswordForm } from '@/components/auth/EmailPasswordForms';

// Accounts with a password exist only with Supabase auth; the Docker local mode has its own users.
export const dynamic = 'force-dynamic';

export default function Page() {
  if (process.env.AUTH_MODE === 'local') redirect('/login');

  return (
    <AuthCard subtitle="Choose a new password">
      <Suspense fallback={null}>
        <ResetPasswordForm />
      </Suspense>
    </AuthCard>
  );
}
