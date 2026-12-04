'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import SquigglyLogo from '@/components/SquigglyLogo';
import ThemeToggle from '@/components/ThemeToggle';
import { channelLabel, formatBytes, formatHours, type DashboardSummary, type UsageStats } from '@/lib/dashboard-summary';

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

const CARD = 'bg-white dark:bg-night-900 rounded-lg shadow-md dark:shadow-none dark:ring-1 dark:ring-night-700';
const HEADING = 'text-neuro-dark dark:text-white';
const BODY = 'text-gray-800 dark:text-gray-300';
const MUTED = 'text-gray-700 dark:text-gray-400';
const LINK = 'text-neuro-primary dark:text-neuro-glow';

/** One figure of the account summary. */
function StatTile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg border border-gray-200 dark:border-night-700 bg-white dark:bg-night-900 p-4">
      <dt className={`text-xs font-medium uppercase tracking-wide ${MUTED}`}>{label}</dt>
      <dd className={`mt-1 text-2xl font-bold tabular-nums ${HEADING}`}>{value}</dd>
      {note && <dd className={`mt-0.5 text-xs ${MUTED}`}>{note}</dd>}
    </div>
  );
}

const STATUS_STYLE = {
  analyzed: 'bg-green-50 text-green-800 dark:bg-green-400/10 dark:text-green-300',
  failed: 'bg-red-50 text-red-800 dark:bg-red-400/10 dark:text-red-300',
  inProgress: 'bg-blue-50 text-blue-800 dark:bg-blue-400/10 dark:text-blue-300',
  notAnalyzed: 'bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-300',
} as const;
const STATUS_LABEL = { analyzed: 'analyzed', failed: 'failed', inProgress: 'in progress', notAnalyzed: 'not analyzed' } as const;
const STATUS_MARK = { analyzed: '✓', failed: '✕', inProgress: '…', notAnalyzed: '○' } as const;

/** Session count, channel count and analysis outcomes of one project, for its card. */
function ProjectStats({ stats }: { stats: UsageStats | undefined }) {
  if (!stats) return <div className="mb-4 h-12" aria-hidden="true" />;
  if (stats.sessions === 0) return <p className={`mb-4 text-sm ${MUTED}`}>No files yet</p>;
  const channels = channelLabel(stats.channels);
  return (
    <div className="mb-4">
      <p className={`text-sm ${BODY}`}>
        <span className="font-semibold tabular-nums">{stats.sessions}</span> file{stats.sessions === 1 ? '' : 's'}
        {channels && <> · {channels}</>}
        {stats.durationSeconds > 0 && <> · {formatHours(stats.durationSeconds)}</>}
      </p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {(['analyzed', 'failed', 'inProgress', 'notAnalyzed'] as const)
          .filter((key) => stats[key] > 0)
          .map((key) => (
            <li key={key} className={`rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${STATUS_STYLE[key]}`}>
              <span aria-hidden="true">{STATUS_MARK[key]} </span>
              {stats[key]} {STATUS_LABEL[key]}
            </li>
          ))}
      </ul>
    </div>
  );
}

export default function DashboardClient({ user, isAdmin }: DashboardClientProps) {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [shared, setShared] = useState<SharedSession[]>([]);
  const [sharedProjects, setSharedProjects] = useState<SharedProject[]>([]);
  const [shareUnavailable, setShareUnavailable] = useState(false);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [summaryFailed, setSummaryFailed] = useState(false);

  useEffect(() => {
    fetchProjects();
    fetchSummary();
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

  const fetchSummary = async () => {
    try {
      const response = await fetch('/api/dashboard/summary');
      if (!response.ok) throw new Error('Failed to fetch summary');
      setSummary(await response.json());
    } catch (error) {
      console.error('Error fetching summary:', error);
      setSummaryFailed(true);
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

  const totals = summary?.totals;
  const channelMix = totals
    ? Object.entries(totals.channels)
        .sort((a, b) => b[1] - a[1])
        .map(([count, files]) => `${count} ch (${files})`)
        .join(', ')
    : '';

  return (
    <main className="min-h-screen bg-neuro-light dark:bg-night-950">
      <nav className="bg-white dark:bg-night-900 border-b border-gray-200 dark:border-night-700">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center">
              <h1>
                <SquigglyLogo className="dark:hidden" />
                {/* The wordmark is dark ink, so on dark surfaces the symbol is paired with light text */}
                <span className="hidden dark:flex items-center gap-2">
                  <Image src="/squiggly-symbol.png" alt="" width={72} height={20} priority />
                  <span className="text-2xl font-bold tracking-tight text-white">Squiggly</span>
                </span>
              </h1>
            </div>
            <div className="flex items-center gap-4">
              <div className={`hidden md:block text-sm ${BODY}`}>
                {user.email}
              </div>
              {isAdmin && (
                <Link href="/admin" className={`text-sm hover:underline ${LINK}`}>
                  Usage
                </Link>
              )}
              {process.env.NEXT_PUBLIC_AUTH_MODE !== 'local' && (
                <Link
                  href="/settings/connected-apps"
                  className={`text-sm hover:underline ${LINK}`}
                >
                  Connected apps
                </Link>
              )}
              <ThemeToggle />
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
        <div className={`mb-8 p-8 ${CARD}`}>
          <h2 className={`text-3xl font-bold mb-4 ${HEADING}`}>
            Welcome to Squiggly
          </h2>
          <p className={`text-lg mb-6 ${BODY}`}>
            An open-source EEG assessment platform for analyzing 19-channel EEG recordings
          </p>

          {/* How it works */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            {[
              ['📁', '1. Create Project', 'Organize your EEG recordings'],
              ['⬆️', '2. Upload EDF', '19-channel EEG files'],
              ['🧠', '3. Analyze', 'Automated signal processing'],
              ['📊', '4. Review', 'Interactive visualizations'],
            ].map(([icon, title, text]) => (
              <div key={title} className="text-center p-4 bg-neuro-light dark:bg-night-800 rounded-lg">
                <div className="text-3xl mb-2" aria-hidden="true">{icon}</div>
                <h3 className={`font-semibold mb-1 ${HEADING}`}>{title}</h3>
                <p className={`text-sm ${MUTED}`}>{text}</p>
              </div>
            ))}
          </div>

          {/* Features */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              ['Band Power Analysis', 'Delta, theta, alpha, beta, gamma bands'],
              ['Coherence & Connectivity', 'Inter-hemispheric coherence analysis'],
              ['Asymmetry & Ratios', 'Hemispheric asymmetry indices'],
            ].map(([title, text]) => (
              <div key={title} className="p-3 border border-gray-200 dark:border-night-700 rounded-lg">
                <h4 className={`font-semibold mb-1 ${HEADING}`}>{title}</h4>
                <p className={`text-sm ${MUTED}`}>{text}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Account usage */}
        <section className="mb-8" aria-labelledby="usage-heading">
          <div className="mb-4">
            <h3 id="usage-heading" className={`text-2xl font-bold ${HEADING}`}>
              Your usage
            </h3>
            <p className={`mt-1 ${BODY}`}>Across all the projects you own</p>
          </div>
          {summaryFailed ? (
            <p className={`text-sm ${MUTED}`} role="alert">The usage summary could not be loaded. Reload the page to try again.</p>
          ) : !totals ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4" aria-busy="true" aria-label="Loading usage summary">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="h-[92px] rounded-lg border border-gray-200 dark:border-night-700 bg-white dark:bg-night-900 animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              <dl className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                <StatTile label="Projects" value={totals.projects.toLocaleString()} />
                <StatTile label="Files" value={totals.sessions.toLocaleString()} />
                <StatTile
                  label="Analyzed"
                  value={totals.analyzed.toLocaleString()}
                  note={totals.sessions > 0 ? `${Math.round((totals.analyzed / totals.sessions) * 100)}% of files` : undefined}
                />
                <StatTile
                  label="Failed"
                  value={totals.failed.toLocaleString()}
                  note={totals.failed > 0 ? 'Open the project to retry' : undefined}
                />
                <StatTile label="Recording time" value={formatHours(totals.durationSeconds)} />
                <StatTile label="Storage" value={formatBytes(totals.bytes)} note="Uploaded files" />
              </dl>
              {totals.sessions > 0 && (
                <p className={`mt-3 text-sm ${MUTED}`}>
                  {totals.inProgress.toLocaleString()} in progress · {totals.notAnalyzed.toLocaleString()} not analyzed
                  {channelMix && <> · Channel counts: {channelMix}</>}
                </p>
              )}
            </>
          )}
        </section>

        {/* Projects Section */}
        <div className="mb-8">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h3 className={`text-2xl font-bold ${HEADING}`}>Your Projects</h3>
              <p className={`mt-1 ${BODY}`}>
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
              <p className={`mt-4 ${BODY}`}>Loading projects...</p>
            </div>
          ) : projects.length === 0 ? (
            <div className={`text-center py-12 ${CARD}`}>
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
              <h3 className={`mt-4 text-lg font-medium ${HEADING}`}>
                No projects yet
              </h3>
              <p className={`mt-2 ${BODY}`}>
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
                <Link
                  key={project.id}
                  href={`/projects/${project.id}`}
                  className={`flex flex-col p-6 hover:shadow-lg dark:hover:ring-neuro-glow/60 transition-shadow border-l-4 border-neuro-primary ${CARD}`}
                >
                  <h3 className={`text-xl font-semibold mb-2 break-words ${HEADING}`}>
                    {project.name}
                  </h3>
                  {project.description && (
                    <p className={`text-sm mb-3 ${BODY}`}>
                      {project.description}
                    </p>
                  )}
                  <div className="mt-auto">
                    {!summaryFailed && <ProjectStats stats={summary?.projects[project.id]} />}
                    <div className="flex justify-between items-center">
                      <div className={`text-xs ${MUTED}`}>
                        Created {new Date(project.created_at).toLocaleDateString()}
                      </div>
                      <span className={`text-sm font-medium ${LINK}`}>Open →</span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Shared with me */}
        {(shared.length > 0 || sharedProjects.length > 0 || shareUnavailable) && (
          <section id="shared-with-me" className="mb-8 scroll-mt-6" aria-labelledby="shared-with-me-heading">
            <div className="mb-6">
              <h3 id="shared-with-me-heading" className={`text-2xl font-bold ${HEADING}`}>
                Shared with me
              </h3>
              <p className={`mt-1 ${BODY}`}>
                {shared.length + sharedProjects.length === 0
                  ? 'Nothing is shared with this account'
                  : 'Projects and sessions other people have shared with you. View only.'}
              </p>
            </div>
            {shareUnavailable && (
              <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-200" role="alert">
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
                    className={`block p-6 border-l-4 border-neuro-primary hover:shadow-lg transition-shadow ${CARD}`}
                  >
                    <div className={`text-xs font-semibold uppercase tracking-wide mb-1 ${LINK}`}>Project</div>
                    <h4 className={`text-lg font-semibold mb-2 break-words ${HEADING}`}>{p.name}</h4>
                    <p className={`text-sm mb-4 break-all ${BODY}`}>
                      {p.session_count} session{p.session_count === 1 ? '' : 's'} · Shared by {p.shared_by}
                    </p>
                    <div className="flex justify-between items-center">
                      <div className={`text-xs ${MUTED}`}>Shared {new Date(p.shared_at).toLocaleDateString()}</div>
                      <span className={`text-sm font-medium ${LINK}`}>Open →</span>
                    </div>
                  </Link>
                ))}
                {shared.map((s) => {
                  const ready = s.analysis?.status === 'completed';
                  const card = (
                    <>
                      <div className={`text-xs font-semibold uppercase tracking-wide mb-1 ${MUTED}`}>Session</div>
                      <h4 className={`text-lg font-semibold mb-2 break-all ${HEADING}`}>{s.filename}</h4>
                      <p className={`text-sm mb-4 break-all ${BODY}`}>Shared by {s.shared_by}</p>
                      <div className="flex justify-between items-center">
                        <div className={`text-xs ${MUTED}`}>
                          Shared {new Date(s.shared_at).toLocaleDateString()}
                        </div>
                        <span className={`text-sm font-medium ${s.analysis ? LINK : MUTED}`}>
                          {!s.analysis ? 'Not analysed yet' : ready ? 'Open →' : 'Analysis in progress →'}
                        </span>
                      </div>
                    </>
                  );
                  const cardClass = `block p-6 border-l-4 border-neuro-secondary ${CARD}`;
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
        <div className="mt-8 bg-yellow-50 dark:bg-yellow-400/10 border-l-4 border-yellow-400 p-4 rounded-sm">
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
              <p className="text-sm text-yellow-700 dark:text-yellow-200">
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
