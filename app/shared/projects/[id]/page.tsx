import Link from 'next/link';
import { redirect } from 'next/navigation';
import SquigglyLogo from '@/components/SquigglyLogo';
import ThemeToggle from '@/components/ThemeToggle';
import { getCurrentUser } from '@/lib/auth';
import { formatRecordedAt } from '@/lib/recording-time';
import { sharedProjectView } from '@/lib/server/shares';

// A project as someone it was shared with sees it: its sessions, view only. Each opens the
// session's analysis page, which is view only for them too.
export const dynamic = 'force-dynamic';

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '—';
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

const STATUS_TEXT: Record<string, string> = {
  completed: 'Analysed',
  processing: 'Analysis in progress',
  pending: 'Not analysed yet',
  failed: 'Analysis failed',
};

export default async function SharedProjectPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?redirect=${encodeURIComponent(`/shared/projects/${id}`)}`);

  const view = await sharedProjectView(user, id);
  if (!view) redirect('/dashboard?shared=unavailable');
  const { project, sessions, sharedBy } = view;

  return (
    <main className="min-h-screen bg-neuro-light">
      <nav className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center gap-4">
              <Link href="/dashboard" aria-label="Squiggly dashboard" className="flex items-center hover:opacity-80 transition-opacity">
                <SquigglyLogo />
              </Link>
              <span className="text-gray-400">/</span>
              <Link href="/dashboard#shared-with-me" className="text-gray-800 hover:text-neuro-primary transition-colors">
                Shared with me
              </Link>
              <span className="text-gray-400">/</span>
              <span className="text-gray-900">Project</span>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-sm text-gray-800">{user.email}</div>
              <ThemeToggle />
            </div>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-6 rounded-lg border border-neuro-primary/30 bg-white px-4 py-3 text-sm text-neuro-dark" role="status">
          <strong>{sharedBy}</strong> shared this project with you. You can view its sessions, but not change them.
        </div>

        <div className="bg-white rounded-lg shadow-md p-6 mb-6">
          <h1 className="text-3xl font-bold text-neuro-dark mb-2 break-words">{project.name}</h1>
          {project.description && <p className="text-gray-800">{project.description}</p>}
          <p className="text-sm text-gray-700 mt-2">
            {sessions.length} session{sessions.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white rounded-lg shadow-md overflow-hidden">
          {sessions.length === 0 ? (
            <p className="p-6 text-gray-800">This project has no sessions yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    {['Filename', 'Duration', 'Analysis', 'Uploaded', ''].map((h) => (
                      <th key={h} className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                        {h || <span className="sr-only">Open</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {sessions.map((s) => (
                    <tr key={s.recording_id} className="hover:bg-gray-50">
                      <td className="px-6 py-4 text-sm font-medium text-gray-900 break-all">
                        {s.analysis ? (
                          <Link href={`/analyses/${s.analysis.id}`} className="text-neuro-primary hover:text-neuro-accent hover:underline" title="View analysis">
                            {s.filename}
                          </Link>
                        ) : (
                          s.filename
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-800">{formatDuration(s.duration_seconds)}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-800">
                        {s.analysis ? (STATUS_TEXT[s.analysis.status] ?? s.analysis.status) : 'Not analysed yet'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-800">
                        {new Date(s.uploaded_at).toLocaleDateString()}
                        {formatRecordedAt(s.recorded_at) && (
                          <div className="text-xs text-gray-500">Recorded {formatRecordedAt(s.recorded_at)}</div>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm">
                        {s.analysis && (
                          <Link href={`/analyses/${s.analysis.id}`} className="text-neuro-primary hover:text-neuro-accent font-medium">
                            View Analysis
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
