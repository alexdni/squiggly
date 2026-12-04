import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import AuthCard from '@/components/auth/AuthCard';
import { SignUpForm } from '@/components/auth/EmailPasswordForms';
import GoogleButton from '@/components/auth/GoogleButton';
import { Divider } from '@/components/auth/fields';

// Accounts with a password exist only with Supabase auth; the Docker local mode has its own users.
export const dynamic = 'force-dynamic';

export default function Page() {
  if (process.env.AUTH_MODE === 'local') redirect('/login');

  return (
    <AuthCard subtitle="Create your Squiggly account">
      <Suspense fallback={null}>
        <GoogleButton label="Sign up with Google" />
        <Divider />
        <SignUpForm />
      </Suspense>
    </AuthCard>
  );
}
