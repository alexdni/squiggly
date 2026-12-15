'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import ComparisonView from './ComparisonView';
import TheraQReportClient from './TheraQReportClient';
import type { TheraqPhase } from '@/lib/theraq';
import ThemeToggle from '@/components/ThemeToggle';
import SquigglyLogo from '@/components/SquigglyLogo';
import ConditionLabelEditor, { reanalyzeAfterRelabel } from '@/components/ConditionLabelEditor';
import { labelSummary, labelsOf } from '@/lib/eeg-condition';
import SubjectInfoEditor, { parseAge, saveSubject, SEX_OPTIONS } from './SubjectInfoEditor';
import { SUBJECT_AGE_MAX, SUBJECT_AGE_MIN, type SubjectSex } from '@/lib/subject-info';
import { formatRecordedAt } from '@/lib/recording-time';
import ShareSessionModal from '@/components/ShareSessionModal';

interface Project {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  owner_id: string;
}

interface Recording {
  id: string;
  filename: string;
  file_size: number;
  duration_seconds: number | null;
  created_at: string;
  eo_start: number | null;
  eo_end: number | null;
  ec_start: number | null;
  ec_end: number | null;
  phase?: TheraqPhase | null;
  latest_analysis?: { id: string; status: string; started_at: string | null; completed_at: string | null } | null;
  /** when the recording was made, as the file states it */
  recorded_at?: string | null;
  /** the person recorded: years, 'F' | 'M', and where the age came from */
  subject_age?: number | string | null;
  subject_sex?: string | null;
  subject_age_source?: string | null;
}

interface ProjectDetailsClientProps {
  project: Project;
  user: { id: string; email: string };
}

type TabType = 'recordings' | 'overview' | 'comparison' | 'theraq';

export default function ProjectDetailsClient({
  project,
  user,
}: ProjectDetailsClientProps) {
  const router = useRouter();
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabType>('recordings');
  const [editingLabels, setEditingLabels] = useState<Recording | null>(null);
  const [labelNotice, setLabelNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkRunning, setBulkRunning] = useState(false);
  const [sharing, setSharing] = useState<Recording | null>(null);
  const [sharingProject, setSharingProject] = useState(false);

  useEffect(() => {
    fetchRecordings();
  }, []);

  const fetchRecordings = async () => {
    try {
      const response = await fetch(`/api/recordings?project_id=${project.id}&include_analysis_status=true`);
      if (!response.ok) throw new Error('Failed to fetch recordings');
      const data = await response.json();
      setRecordings(data.recordings || []);
    } catch (error) {
      console.error('Error fetching recordings:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // While any analysis runs, refresh the statuses every few seconds (at most ~10 minutes).
  const anyProcessing = recordings.some((r) => r.latest_analysis?.status === 'processing');
  useEffect(() => {
    if (!anyProcessing) return;
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      if (ticks > 120) clearInterval(timer);
      else fetchRecordings();
    }, 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anyProcessing]);

  const toggleSelected = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allSelected = recordings.length > 0 && recordings.every((r) => selectedIds.has(r.id));

  // Age and sex for several recordings at once (the sessions of one person)
  const [bulkAge, setBulkAge] = useState('');
  const [bulkSex, setBulkSex] = useState<SubjectSex | ''>('');
  const [bulkSubjectBusy, setBulkSubjectBusy] = useState(false);
  const [bulkSubjectError, setBulkSubjectError] = useState<string | null>(null);
  const handleBulkSubject = async () => {
    const age = parseAge(bulkAge);
    if (age === undefined) {
      setBulkSubjectError(`Age in years, up to ${SUBJECT_AGE_MAX}`);
      return;
    }
    const update = { ...(age !== null ? { subject_age: age } : {}), ...(bulkSex ? { subject_sex: bulkSex } : {}) };
    setBulkSubjectBusy(true);
    setBulkSubjectError(null);
    const failed: string[] = [];
    for (const id of selectedIds) {
      try {
        const updated = await saveSubject(id, update);
        setRecordings((prev) => prev.map((r) => (r.id === id ? { ...r, ...updated } : r)));
      } catch {
        failed.push(recordings.find((r) => r.id === id)?.filename ?? id);
      }
    }
    setBulkSubjectBusy(false);
    if (failed.length) setBulkSubjectError(`Not saved for: ${failed.join(', ')}`);
    else {
      setBulkAge('');
      setBulkSex('');
    }
  };

  // Re-runs each selected recording's latest analysis with its saved settings (creating one when
  // the recording has none). Running analyses are left alone.
  const handleBulkReanalyze = async () => {
    const chosen = recordings.filter((r) => selectedIds.has(r.id));
    if (!chosen.length) return;
    setBulkRunning(true);
    setLabelNotice(null);
    let started = 0;
    let running = 0;
    const failed: string[] = [];
    for (const rec of chosen) {
      try {
        let analysisId = rec.latest_analysis?.id;
        if (!analysisId) {
          const created = await fetch('/api/recordings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ recordingId: rec.id, createAnalysis: true }),
          });
          analysisId = (await created.json().catch(() => null))?.analysis?.id;
          if (!created.ok || !analysisId) throw new Error('could not create an analysis');
        }
        const res = await fetch(`/api/analyses/${analysisId}/process`, { method: 'POST' });
        if (res.status === 409) running += 1;
        else if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
        else started += 1;
      } catch (e: any) {
        failed.push(`${rec.filename} (${e.message})`);
      }
    }
    setBulkRunning(false);
    setSelectedIds(new Set());
    const parts = [`Re-analysis started for ${started} file${started === 1 ? '' : 's'}`];
    if (running) parts.push(`${running} already running`);
    if (failed.length) parts.push(`failed: ${failed.join('; ')}`);
    setLabelNotice({ kind: failed.length ? 'error' : 'ok', text: `${parts.join(', ')}.` });
    fetchRecordings();
  };

  const handleLabelsSaved = async (updated: Recording) => {
    setRecordings((prev) => prev.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)));
    setEditingLabels(null);
    try {
      const started = await reanalyzeAfterRelabel(updated.id);
      fetchRecordings();
      setLabelNotice({
        kind: 'ok',
        text: started
          ? `Labels saved for ${updated.filename}; re-analyzing so every graph uses them.`
          : `Labels saved for ${updated.filename}. They apply when its analysis runs.`,
      });
    } catch (e: any) {
      setLabelNotice({ kind: 'error', text: e.message });
    }
  };

  const handleSignOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/');
    router.refresh();
  };

  const formatFileSize = (bytes: number) => {
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(2)} MB`;
  };

  const formatDuration = (seconds: number | null) => {
    if (!seconds) return 'N/A';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleViewAnalysis = async (recordingId: string) => {
    try {
      // Fetch analyses for this recording to check if one exists
      const checkResponse = await fetch(`/api/recordings?recording_id=${recordingId}&include_analyses=true`);
      if (checkResponse.ok) {
        const data = await checkResponse.json();
        const recording = data.recordings?.[0];
        if (recording?.analyses?.length > 0) {
          // Navigate to most recent analysis
          router.push(`/analyses/${recording.analyses[0].id}`);
          return;
        }
      }

      // If no analysis exists, create one via the recordings API
      // This will be handled by the analysis page which creates analyses on-demand
      // For now, we'll call a hypothetical create endpoint or navigate to trigger creation
      const createResponse = await fetch('/api/recordings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recordingId,
          createAnalysis: true,
        }),
      });

      if (!createResponse.ok) {
        // If the special create doesn't work, just navigate to the recording
        // and let the user trigger analysis from there
        router.push(`/analyses/new?recording=${recordingId}`);
        return;
      }

      const result = await createResponse.json();
      if (result.analysis?.id) {
        router.push(`/analyses/${result.analysis.id}`);
      }
    } catch (error) {
      console.error('Error handling analysis:', error);
      alert('Failed to load or create analysis. Please try again.');
    }
  };

  const handleDeleteRecording = async (recordingId: string, filename: string) => {
    if (!confirm(`Are you sure you want to delete "${filename}"? This will also delete all associated analyses and cannot be undone.`)) {
      return;
    }

    try {
      const response = await fetch(`/api/recordings/${recordingId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to delete recording');
      }

      // Refresh recordings list
      await fetchRecordings();
      alert('Recording deleted successfully');
    } catch (error) {
      console.error('Error deleting recording:', error);
      alert('Failed to delete recording. Please try again.');
    }
  };

  return (
    <main className="min-h-screen bg-neuro-light">
      {/* Navigation */}
      <nav className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center gap-4">
              <button
                onClick={() => router.push('/dashboard')}
                className="flex items-center hover:opacity-80 transition-opacity"
                aria-label="Squiggly dashboard"
              >
                <SquigglyLogo />
              </button>
              <span className="text-gray-400">/</span>
              <button
                onClick={() => router.push('/projects')}
                className="text-gray-800 hover:text-neuro-primary transition-colors"
              >
                Projects
              </button>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-sm text-gray-800">{user.email}</div>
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

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Project Header */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-6">
          <div className="flex justify-between items-start mb-4">
            <div>
              <h1 className="text-3xl font-bold text-neuro-dark mb-2">
                {project.name}
              </h1>
              {project.description && (
                <p className="text-gray-800">{project.description}</p>
              )}
              <p className="text-sm text-gray-700 mt-2">
                Created {new Date(project.created_at).toLocaleDateString()}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {process.env.NEXT_PUBLIC_AUTH_MODE !== 'local' && (
                <button
                  onClick={() => setSharingProject(true)}
                  className="border-2 border-neuro-primary text-neuro-primary px-6 py-3 rounded-lg hover:bg-neuro-light transition-colors font-medium"
                  title="Share every session in this project with someone by email"
                >
                  Share project
                </button>
              )}
              <button
                onClick={() => router.push(`/projects/${project.id}/upload`)}
                className="bg-neuro-primary text-white px-6 py-3 rounded-lg hover:bg-neuro-accent transition-colors font-medium"
              >
                + Upload Recording
              </button>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-lg shadow-md overflow-hidden">
          <div className="border-b border-gray-200">
            <nav className="flex -mb-px">
              <button
                onClick={() => setActiveTab('recordings')}
                className={`px-6 py-4 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === 'recordings'
                    ? 'border-neuro-primary text-neuro-primary'
                    : 'border-transparent text-gray-700 hover:text-gray-900 hover:border-gray-300'
                }`}
              >
                Recordings ({recordings.length})
              </button>
              <button
                onClick={() => setActiveTab('overview')}
                className={`px-6 py-4 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === 'overview'
                    ? 'border-neuro-primary text-neuro-primary'
                    : 'border-transparent text-gray-700 hover:text-gray-900 hover:border-gray-300'
                }`}
              >
                Overview
              </button>
              <button
                onClick={() => setActiveTab('comparison')}
                className={`px-6 py-4 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === 'comparison'
                    ? 'border-neuro-primary text-neuro-primary'
                    : 'border-transparent text-gray-700 hover:text-gray-900 hover:border-gray-300'
                }`}
              >
                Comparison
              </button>
              <button
                onClick={() => setActiveTab('theraq')}
                className={`px-6 py-4 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === 'theraq'
                    ? 'border-neuro-primary text-neuro-primary'
                    : 'border-transparent text-gray-700 hover:text-gray-900 hover:border-gray-300'
                }`}
              >
                TheraQ
              </button>
            </nav>
          </div>

          <div className="p-6">
            {/* Recordings Tab */}
            {activeTab === 'recordings' && (
              <div>

          {isLoading ? (
            <div className="text-center py-12">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-neuro-primary"></div>
              <p className="mt-4 text-gray-800">Loading recordings...</p>
            </div>
          ) : recordings.length === 0 ? (
            <div className="text-center py-12">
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
                  d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01"
                />
              </svg>
              <h3 className="mt-4 text-lg font-medium text-gray-900">
                No recordings yet
              </h3>
              <p className="mt-2 text-gray-800">
                Upload your first EEG recording to get started
              </p>
              <button
                onClick={() => router.push(`/projects/${project.id}/upload`)}
                className="mt-6 bg-neuro-primary text-white px-6 py-3 rounded-lg hover:bg-neuro-accent transition-colors font-medium"
              >
                Upload Recording
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              {labelNotice && (
                <div
                  role="status"
                  className={`mb-3 rounded-md border px-4 py-2 text-sm ${
                    labelNotice.kind === 'ok' ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'
                  }`}
                >
                  {labelNotice.text}
                </div>
              )}
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <button
                  onClick={handleBulkReanalyze}
                  disabled={selectedIds.size === 0 || bulkRunning}
                  className="rounded-md bg-neuro-primary px-4 py-2 text-sm font-medium text-white hover:bg-neuro-accent disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {bulkRunning ? 'Starting…' : `Re-analyze selected${selectedIds.size ? ` (${selectedIds.size})` : ''}`}
                </button>
                <span className="text-xs text-gray-600">Each file re-runs with its own saved settings.</span>
              </div>
              {selectedIds.size > 0 && (
                <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800">
                  <span>Set for the {selectedIds.size} selected:</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={SUBJECT_AGE_MIN}
                    max={SUBJECT_AGE_MAX}
                    step="0.1"
                    placeholder="Age"
                    aria-label="Age for the selected recordings"
                    value={bulkAge}
                    onChange={(e) => setBulkAge(e.target.value)}
                    className="w-20 rounded-md border border-gray-300 bg-white px-2 py-1 text-sm text-gray-900"
                  />
                  <select
                    aria-label="Sex for the selected recordings"
                    value={bulkSex}
                    onChange={(e) => setBulkSex(e.target.value as SubjectSex | '')}
                    className="rounded-md border border-gray-300 bg-white px-1.5 py-1 text-sm text-gray-900"
                  >
                    {SEX_OPTIONS.map(([v, text]) => (
                      <option key={v} value={v}>{text}</option>
                    ))}
                  </select>
                  <button
                    onClick={handleBulkSubject}
                    disabled={bulkSubjectBusy || (bulkAge.trim() === '' && bulkSex === '')}
                    className="rounded-md bg-neuro-primary px-3 py-1 text-sm font-medium text-white hover:bg-neuro-accent disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {bulkSubjectBusy ? 'Saving…' : 'Apply'}
                  </button>
                  <span className="text-xs text-gray-600">Only the fields you fill in are changed.</span>
                  {bulkSubjectError && <span role="alert" className="text-xs text-red-700">{bulkSubjectError}</span>}
                </div>
              )}
              {editingLabels && (
                <ConditionLabelEditor
                  recording={editingLabels}
                  onSaved={(updated) => handleLabelsSaved(updated as unknown as Recording)}
                  onCancel={() => setEditingLabels(null)}
                />
              )}
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="pl-6 py-3 text-left">
                      <input
                        type="checkbox"
                        aria-label="Select all recordings"
                        checked={allSelected}
                        onChange={() => setSelectedIds(allSelected ? new Set() : new Set(recordings.map((r) => r.id)))}
                      />
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Filename
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Size
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Duration
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Age / Sex
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      EO/EC Labels
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Analysis
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Uploaded
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {recordings.map((recording) => (
                    <tr key={recording.id} className="hover:bg-gray-50">
                      <td className="pl-6 py-4">
                        <input
                          type="checkbox"
                          aria-label={`Select ${recording.filename}`}
                          checked={selectedIds.has(recording.id)}
                          onChange={() => toggleSelected(recording.id)}
                        />
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <button
                          type="button"
                          className="text-sm font-medium text-left text-neuro-primary hover:text-neuro-accent hover:underline"
                          title="View analysis"
                          onClick={() => handleViewAnalysis(recording.id)}
                        >
                          {recording.filename}
                        </button>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-800">
                          {formatFileSize(recording.file_size)}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-800">
                          {formatDuration(recording.duration_seconds)}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <SubjectInfoEditor
                          recordingId={recording.id}
                          label={recording.filename}
                          value={recording}
                          onSaved={(updated) => setRecordings((prev) => prev.map((r) => (r.id === recording.id ? { ...r, ...updated } : r)))}
                        />
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-2 text-sm">
                          <ConditionBadge summary={labelSummary(labelsOf(recording))} />
                          <button
                            className="text-xs text-neuro-primary hover:text-neuro-accent font-medium"
                            onClick={() => {
                              setLabelNotice(null);
                              setEditingLabels(recording);
                            }}
                          >
                            Edit
                          </button>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm">
                        <AnalysisStatus status={recording.latest_analysis?.status} />
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-800">
                          {new Date(recording.created_at).toLocaleDateString()}
                        </div>
                        {formatRecordedAt(recording.recorded_at) && (
                          <div className="text-xs text-gray-500">Recorded {formatRecordedAt(recording.recorded_at)}</div>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm">
                        <div className="flex items-center gap-3">
                          <button
                            className="text-neuro-primary hover:text-neuro-accent font-medium"
                            onClick={() => handleViewAnalysis(recording.id)}
                          >
                            View Analysis
                          </button>
                          {process.env.NEXT_PUBLIC_AUTH_MODE !== 'local' && (
                            <button
                              className="text-neuro-primary hover:text-neuro-accent font-medium"
                              onClick={() => setSharing(recording)}
                            >
                              Share
                            </button>
                          )}
                          <button
                            className="text-red-600 hover:text-red-800 font-medium"
                            onClick={() => handleDeleteRecording(recording.id, recording.filename)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
              </div>
            )}

            {/* Overview Tab */}
            {activeTab === 'overview' && (
              <div>
                <h2 className="text-2xl font-bold text-neuro-dark mb-4">
                  Project Overview
                </h2>
                <div className="space-y-4">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">
                      Project Details
                    </h3>
                    <dl className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <dt className="text-sm font-medium text-gray-700">Name</dt>
                        <dd className="text-sm text-gray-900">{project.name}</dd>
                      </div>
                      <div>
                        <dt className="text-sm font-medium text-gray-700">Created</dt>
                        <dd className="text-sm text-gray-900">
                          {new Date(project.created_at).toLocaleDateString()}
                        </dd>
                      </div>
                      {project.description && (
                        <div className="md:col-span-2">
                          <dt className="text-sm font-medium text-gray-700">Description</dt>
                          <dd className="text-sm text-gray-900">{project.description}</dd>
                        </div>
                      )}
                    </dl>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">
                      Statistics
                    </h3>
                    <dl className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <dt className="text-sm font-medium text-gray-700">Total Recordings</dt>
                        <dd className="text-2xl font-bold text-neuro-primary">{recordings.length}</dd>
                      </div>
                      <div>
                        <dt className="text-sm font-medium text-gray-700">Total Duration</dt>
                        <dd className="text-2xl font-bold text-neuro-primary">
                          {formatDuration(
                            recordings.reduce((sum, r) => sum + (r.duration_seconds || 0), 0)
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-sm font-medium text-gray-700">Total Size</dt>
                        <dd className="text-2xl font-bold text-neuro-primary">
                          {formatFileSize(
                            recordings.reduce((sum, r) => sum + r.file_size, 0)
                          )}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </div>
            )}

            {/* Comparison Tab */}
            {/* theme-light: charts keep their light colours in dark mode */}
            {activeTab === 'comparison' && (
              <div className="theme-light theme-island">
                <ComparisonView projectId={project.id} />
              </div>
            )}

            {/* TheraQ four-phase comparison */}
            {activeTab === 'theraq' && (
              <div className="theme-light theme-island">
              <TheraQReportClient
                projectId={project.id}
                recordings={recordings.map((r) => ({
                  id: r.id,
                  filename: r.filename,
                  phase: r.phase ?? null,
                }))}
                onRecordingsChanged={fetchRecordings}
              />
              </div>
            )}
          </div>
        </div>
      </div>
      {sharingProject && (
        <ShareSessionModal projectId={project.id} filename={project.name} onClose={() => setSharingProject(false)} />
      )}
      {sharing && (
        <ShareSessionModal recordingId={sharing.id} filename={sharing.filename} onClose={() => setSharing(null)} />
      )}
    </main>
  );
}

function ConditionBadge({ summary }: { summary: 'EO' | 'EC' | 'EO+EC' | null }) {
  if (!summary) return <span className="text-yellow-600">⚠ Not labeled</span>;
  const title = summary === 'EO' ? 'Eyes open' : summary === 'EC' ? 'Eyes closed' : 'Eyes open and eyes closed segments';
  const tone = summary === 'EC' ? 'bg-indigo-50 text-indigo-800 border-indigo-200' : summary === 'EO' ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-green-50 text-green-800 border-green-200';
  return (
    <span className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-xs font-semibold ${tone}`} title={title}>
      {summary}
    </span>
  );
}

function AnalysisStatus({ status }: { status: string | undefined }) {
  if (!status) return <span className="text-gray-500">Not started</span>;
  const look: Record<string, [string, string]> = {
    completed: ['Completed', 'text-green-700'],
    processing: ['Processing…', 'text-blue-700'],
    pending: ['Not started', 'text-gray-600'],
    failed: ['Failed', 'text-red-700'],
  };
  const [text, tone] = look[status] ?? [status, 'text-gray-700'];
  return <span className={tone}>{text}</span>;
}
