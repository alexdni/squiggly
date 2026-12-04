import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import AuthCard from '@/components/auth/AuthCard';
import { ForgotPasswordForm } from '@/components/auth/EmailPasswordForms';

// Accounts with a password exist only with Supabase auth; the Docker local mode has its own users.
export const dynamic = 'force-dynamic';

export default function Page() {
  if (process.env.AUTH_MODE === 'local') redirect('/login');

  return (
    <AuthCard subtitle="Reset your password">
      <Suspense fallback={null}>
        <ForgotPasswordForm />
      </Suspense>
    </AuthCard>
  );
}
