'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import SquigglyLogo from '@/components/SquigglyLogo';

interface DashboardClientProps {
  user: { id: string; email: string };
  isAdmin?: boolean;
}

interface SharedSession {
  share_id: string;
  recording_id: string;
  filename: string;
  duration_seconds: number | null;
  recorded_at: string | null;
  shared_by: string;
  shared_at: string;
  analysis: { id: string; status: string } | null;
}

interface SharedProject {
  share_id: string;
  project_id: string;
  name: string;
  description: string | null;
  shared_by: string;
  shared_at: string;
  session_count: number;
}

interface Project {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  owner_id: string;
}

export default function DashboardClient({ user, isAdmin }: DashboardClientProps) {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [shared, setShared] = useState<SharedSession[]>([]);
  const [sharedProjects, setSharedProjects] = useState<SharedProject[]>([]);
  const [shareUnavailable, setShareUnavailable] = useState(false);

  useEffect(() => {
    fetchProjects();
    if (process.env.NEXT_PUBLIC_AUTH_MODE !== 'local') fetchShared();
    // Set by a share link that is gone or was sent to another address
    setShareUnavailable(new URLSearchParams(window.location.search).get('shared') === 'unavailable');
  }, []);

  const fetchShared = async () => {
    try {
      const response = await fetch('/api/shared-with-me');
      if (!response.ok) throw new Error('Failed to fetch shared sessions');
      const data = await response.json();
      setShared(data.sessions || []);
      setSharedProjects(data.projects || []);
      // The emailed link can land here before the list has rendered
      if (window.location.hash === '#shared-with-me') {
        requestAnimationFrame(() => document.getElementById('shared-with-me')?.scrollIntoView());
      }
    } catch (error) {
      console.error('Error fetching shared sessions:', error);
    }
  };

  const fetchProjects = async () => {
    try {
      const response = await fetch('/api/projects');
      if (!response.ok) throw new Error('Failed to fetch projects');
      const data = await response.json();
      setProjects(data.projects || []);
    } catch (error) {
      console.error('Error fetching projects:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/');
    router.refresh();
  };

  return (
    <main className="min-h-screen bg-neuro-light">
      <nav className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center">
              <h1>
                <SquigglyLogo />
              </h1>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-sm text-gray-800">
                {user.email}
              </div>
              {isAdmin && (
                <Link href="/admin" className="text-sm text-neuro-primary hover:underline">
                  Usage
                </Link>
              )}
              {process.env.NEXT_PUBLIC_AUTH_MODE !== 'local' && (
                <Link
                  href="/settings/connected-apps"
                  className="text-sm text-neuro-primary hover:underline"
                >
                  Connected apps
                </Link>
              )}
              <button
                onClick={handleSignOut}
                className="bg-neuro-primary text-white px-4 py-2 rounded-lg hover:bg-neuro-accent transition-colors"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Hero Section */}
        <div className="mb-8 bg-white rounded-lg shadow-md p-8">
          <h2 className="text-3xl font-bold text-neuro-dark mb-4">
            Welcome to Squiggly
          </h2>
          <p className="text-gray-800 text-lg mb-6">
            An open-source EEG assessment platform for analyzing 19-channel EEG recordings
          </p>

          {/* How it works */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <div className="text-center p-4 bg-neuro-light rounded-lg">
              <div className="text-3xl mb-2">📁</div>
              <h3 className="font-semibold text-neuro-dark mb-1">1. Create Project</h3>
              <p className="text-sm text-gray-700">Organize your EEG recordings</p>
            </div>
            <div className="text-center p-4 bg-neuro-light rounded-lg">
              <div className="text-3xl mb-2">⬆️</div>
              <h3 className="font-semibold text-neuro-dark mb-1">2. Upload EDF</h3>
              <p className="text-sm text-gray-700">19-channel EEG files</p>
            </div>
            <div className="text-center p-4 bg-neuro-light rounded-lg">
              <div className="text-3xl mb-2">🧠</div>
              <h3 className="font-semibold text-neuro-dark mb-1">3. Analyze</h3>
              <p className="text-sm text-gray-700">Automated signal processing</p>
            </div>
            <div className="text-center p-4 bg-neuro-light rounded-lg">
              <div className="text-3xl mb-2">📊</div>
              <h3 className="font-semibold text-neuro-dark mb-1">4. Review</h3>
              <p className="text-sm text-gray-700">Interactive visualizations</p>
            </div>
          </div>

          {/* Features */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-3 border border-gray-200 rounded-lg">
              <h4 className="font-semibold text-neuro-dark mb-1">Band Power Analysis</h4>
              <p className="text-sm text-gray-700">Delta, theta, alpha, beta, gamma bands</p>
            </div>
            <div className="p-3 border border-gray-200 rounded-lg">
              <h4 className="font-semibold text-neuro-dark mb-1">Coherence & Connectivity</h4>
              <p className="text-sm text-gray-700">Inter-hemispheric coherence analysis</p>
            </div>
            <div className="p-3 border border-gray-200 rounded-lg">
              <h4 className="font-semibold text-neuro-dark mb-1">Asymmetry & Ratios</h4>
              <p className="text-sm text-gray-700">Hemispheric asymmetry indices</p>
            </div>
          </div>
        </div>

        {/* Projects Section */}
        <div className="mb-8">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 className="text-2xl font-bold text-neuro-dark">Your Projects</h3>
              <p className="text-gray-800 mt-1">
                {projects.length === 0
                  ? 'Create your first project to get started'
                  : `${projects.length} project${projects.length === 1 ? '' : 's'}`}
              </p>
            </div>
            <button
              onClick={() => router.push('/projects')}
              className="bg-neuro-primary text-white px-6 py-3 rounded-lg hover:bg-neuro-accent transition-colors font-medium"
            >
              + New Project
            </button>
          </div>

          {isLoading ? (
            <div className="text-center py-12">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-neuro-primary"></div>
              <p className="mt-4 text-gray-800">Loading projects...</p>
            </div>
          ) : projects.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-lg shadow-md">
              <svg
                className="mx-auto h-12 w-12 text-gray-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                />
              </svg>
              <h3 className="mt-4 text-lg font-medium text-gray-900">
                No projects yet
              </h3>
              <p className="mt-2 text-gray-800">
                Create your first project to start analyzing EEG recordings
              </p>
              <button
                onClick={() => router.push('/projects')}
                className="mt-6 bg-neuro-primary text-white px-6 py-3 rounded-lg hover:bg-neuro-accent transition-colors font-medium"
              >
                Create Your First Project
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {projects.map((project) => (
                <div
                  key={project.id}
                  className="bg-white rounded-lg shadow-md p-6 hover:shadow-lg transition-shadow cursor-pointer border-l-4 border-neuro-primary"
                  onClick={() => router.push(`/projects/${project.id}`)}
                >
                  <h3 className="text-xl font-semibold text-neuro-dark mb-2">
                    {project.name}
                  </h3>
                  {project.description && (
                    <p className="text-gray-800 text-sm mb-4">
                      {project.description}
                    </p>
                  )}
                  <div className="flex justify-between items-center">
                    <div className="text-xs text-gray-700">
                      Created {new Date(project.created_at).toLocaleDateString()}
                    </div>
                    <button className="text-neuro-primary hover:text-neuro-accent text-sm font-medium">
                      Open →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Shared with me */}
        {(shared.length > 0 || sharedProjects.length > 0 || shareUnavailable) && (
          <section id="shared-with-me" className="mb-8 scroll-mt-6" aria-labelledby="shared-with-me-heading">
            <div className="mb-6">
              <h3 id="shared-with-me-heading" className="text-2xl font-bold text-neuro-dark">
                Shared with me
              </h3>
              <p className="text-gray-800 mt-1">
                {shared.length + sharedProjects.length === 0
                  ? 'Nothing is shared with this account'
                  : 'Projects and sessions other people have shared with you. View only.'}
              </p>
            </div>
            {shareUnavailable && (
              <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" role="alert">
                That shared session is not available to this account ({user.email}). It may have been shared with a
                different email address, or the person who shared it has removed it.
              </div>
            )}
            {shared.length + sharedProjects.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {sharedProjects.map((p) => (
                  <Link
                    key={p.share_id}
                    href={`/shared/projects/${p.project_id}`}
                    className="block bg-white rounded-lg shadow-md p-6 border-l-4 border-neuro-primary hover:shadow-lg transition-shadow"
                  >
                    <div className="text-xs font-semibold uppercase tracking-wide text-neuro-primary mb-1">Project</div>
                    <h4 className="text-lg font-semibold text-neuro-dark mb-2 break-words">{p.name}</h4>
                    <p className="text-sm text-gray-800 mb-4 break-all">
                      {p.session_count} session{p.session_count === 1 ? '' : 's'} · Shared by {p.shared_by}
                    </p>
                    <div className="flex justify-between items-center">
                      <div className="text-xs text-gray-700">Shared {new Date(p.shared_at).toLocaleDateString()}</div>
                      <span className="text-sm font-medium text-neuro-primary">Open →</span>
                    </div>
                  </Link>
                ))}
                {shared.map((s) => {
                  const ready = s.analysis?.status === 'completed';
                  const card = (
                    <>
                      <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">Session</div>
                      <h4 className="text-lg font-semibold text-neuro-dark mb-2 break-all">{s.filename}</h4>
                      <p className="text-sm text-gray-800 mb-4 break-all">Shared by {s.shared_by}</p>
                      <div className="flex justify-between items-center">
                        <div className="text-xs text-gray-700">
                          Shared {new Date(s.shared_at).toLocaleDateString()}
                        </div>
                        <span className={`text-sm font-medium ${s.analysis ? 'text-neuro-primary' : 'text-gray-500'}`}>
                          {!s.analysis ? 'Not analysed yet' : ready ? 'Open →' : 'Analysis in progress →'}
                        </span>
                      </div>
                    </>
                  );
                  const cardClass = 'block bg-white rounded-lg shadow-md p-6 border-l-4 border-neuro-secondary';
                  return s.analysis ? (
                    <Link key={s.share_id} href={`/analyses/${s.analysis.id}`} className={`${cardClass} hover:shadow-lg transition-shadow`}>
                      {card}
                    </Link>
                  ) : (
                    <div key={s.share_id} className={cardClass}>
                      {card}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Disclaimer */}
        <div className="mt-8 bg-yellow-50 border-l-4 border-yellow-400 p-4 rounded-sm">
          <div className="flex">
            <div className="shrink-0">
              <svg
                className="h-5 w-5 text-yellow-400"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
            <div className="ml-3">
              <p className="text-sm text-yellow-700">
                <strong className="font-medium">Important Disclaimer:</strong>{' '}
                This EEG assessment platform is for educational and research use only. It is NOT for medical use
                and should NOT be used for clinical decision-making. All heuristic flags are
                based on within-subject analysis without normative comparison.
              </p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
