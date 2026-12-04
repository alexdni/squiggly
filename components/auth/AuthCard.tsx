import type { ReactNode } from 'react';
import SquigglyLogo from '@/components/SquigglyLogo';

/** The centred logo-and-card frame shared by the sign-in, sign-up and password pages. */
export default function AuthCard({
  subtitle,
  note,
  children,
}: {
  subtitle: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-6 sm:p-24 bg-linear-to-b from-neuro-light to-white">
      <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <h1 className="flex justify-center mb-4">
            <SquigglyLogo height={52} />
          </h1>
          <p className="text-xl text-neuro-dark">EEG Assessment Platform</p>
          <p className="mt-4 text-gray-800">{subtitle}</p>
          {note && <p className="mt-2 text-sm text-gray-500">{note}</p>}
        </div>

        <div className="bg-white shadow-lg rounded-lg p-8 space-y-6">
          {children}

          <div className="text-center text-sm text-gray-700 mt-6">
            <p className="font-semibold text-neuro-danger mb-2">Educational & Research Use Only</p>
            <p className="text-xs">
              This platform is not a diagnostic tool and should not be used for clinical
              decision-making. By signing in, you acknowledge this is for educational and research
              purposes only.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
