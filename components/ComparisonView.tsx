'use client';

import { useState, useEffect, useMemo, useRef, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { ANALYSIS_REFERENCE_LABELS } from '@/lib/constants';
import { formatRecordedAt } from '@/lib/recording-time';
import { hasLegacyVisual, type AnalysisResults } from '@/lib/analysis-results';
import { engineFamily, engineLabel } from './analysis-settings';
import LegacyOrLive from './visuals/LegacyOrLive';
import TopomapGrid, { PowerModeToggle } from './visuals/TopomapGrid';
import LzcTopomaps from './visuals/LzcTopomaps';
import AlphaPeakTopomaps from './visuals/AlphaPeakTopomaps';
import PsdSection from './visuals/PsdSection';
import { CoherenceReference } from './visuals/CoherenceSection';
import ConnectivityHead, { DEFAULT_COHERENCE_THRESHOLDS, DEFAULT_WPLI_THRESHOLD, ThresholdSlider } from './visuals/ConnectivityHead';
import { CONDITIONS, computeBandScales, computeLzcScale, connectivityScale, type CoherenceMeasure, type PowerMode } from './visuals/data';
import { baseName, exportPdfReport, type ReportMeta } from './export/analysisExport';

// chart.js renders client-side only
const NetworkMetricsBars = dynamic(() => import('./visuals/NetworkMetricsBars'), { ssr: false });

interface Recording {
  id: string;
  filename: string;
  created_at: string;
  recorded_at?: string | null;
  eo_start: number | null;
  eo_end: number | null;
  ec_start: number | null;
  ec_end: number | null;
}

interface Analysis {
  id: string;
  recording_id: string;
  status: string;
}

interface ComparisonResult {
  recording_a_id: string;
  recording_b_id: string;
  /** the condition each side's deltas use; they differ only when the two share none */
  conditions?: { a: 'eo' | 'ec' | null; b: 'eo' | 'ec' | null };
  power_deltas: {
    absolute: Record<string, Record<string, number>>;
    percent: Record<string, Record<string, number>>;
  };
  coherence_deltas: Record<string, Record<string, number>>;
  asymmetry_deltas: {
    pai: Record<string, number>;
    faa: number;
    alpha_gradient: number;
  };
  summary_metrics: {
    mean_alpha_change_percent: number;
    alpha_blocking_a: number;
    alpha_blocking_b: number;
    faa_shift: number;
    theta_beta_change: number;
  };
}

type SideResults = Partial<AnalysisResults> | null;

interface ComparisonSides {
  a: SideResults;
  b: SideResults;
  /** False when the API returned only legacy visual URLs (no results), so engines are unknown. */
  hasResults: boolean;
}

type LiveSection = 'band_power' | 'psd' | 'lzc' | 'connectivity' | 'alpha_peak';

function hasLiveSection(r: SideResults, section: LiveSection): boolean {
  const byCondition = r?.[section] as Record<string, unknown> | null | undefined;
  return CONDITIONS.some((c) => Boolean(byCondition?.[c]));
}

/** Recording A / Recording B cards side by side (stacked on narrow screens). */
function ComparisonColumns({
  sides,
  render,
}: {
  sides: ComparisonSides;
  render: (side: 'A' | 'B', results: SideResults) => ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="border border-blue-200 rounded-lg p-4 bg-blue-50 min-w-0">
        <h4 className="text-lg font-semibold text-blue-900 mb-3 text-center">Recording A</h4>
        <div className="bg-white rounded-sm border border-gray-200 p-2 sm:p-3">{render('A', sides.a)}</div>
      </div>
      <div className="border border-green-200 rounded-lg p-4 bg-green-50 min-w-0">
        <h4 className="text-lg font-semibold text-green-900 mb-3 text-center">Recording B</h4>
        <div className="bg-white rounded-sm border border-gray-200 p-2 sm:p-3">{render('B', sides.b)}</div>
      </div>
    </div>
  );
}

interface ComparisonViewProps {
  projectId: string;
}

export default function ComparisonView({ projectId }: ComparisonViewProps) {
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [analyzedRecordings, setAnalyzedRecordings] = useState<Recording[]>([]);
  const [selectedAId, setSelectedAId] = useState<string>('');
  const [selectedBId, setSelectedBId] = useState<string>('');
  const [comparisonResult, setComparisonResult] = useState<ComparisonResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isComparing, setIsComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Visual comparisons state
  const [comparisonSides, setComparisonSides] = useState<ComparisonSides | null>(null);
  const [powerMode, setPowerMode] = useState<PowerMode>('absolute');
  const [wpliThreshold, setWpliThreshold] = useState(DEFAULT_WPLI_THRESHOLD);
  const [coherenceMeasure, setCoherenceMeasure] = useState<CoherenceMeasure>('coherence');
  const [coherenceThreshold, setCoherenceThreshold] = useState(DEFAULT_COHERENCE_THRESHOLDS.coherence);

  // PDF export of the comparison results as shown
  const resultsRef = useRef<HTMLDivElement>(null);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // Shared colour scales so A and B maps of the same band are directly comparable
  const sharedBandScales = useMemo(
    () =>
      computeBandScales(
        [comparisonSides?.a, comparisonSides?.b].flatMap((r) => CONDITIONS.map((c) => r?.band_power?.[c])),
        powerMode
      ),
    [comparisonSides, powerMode]
  );
  const sharedLzcScale = useMemo(
    () => computeLzcScale([comparisonSides?.a, comparisonSides?.b].flatMap((r) => CONDITIONS.map((c) => r?.lzc?.[c]))),
    [comparisonSides]
  );
  const sharedConnectivityScale = useMemo(
    () =>
      connectivityScale(
        [comparisonSides?.a, comparisonSides?.b].flatMap((r) => CONDITIONS.map((c) => r?.connectivity?.[c])),
        wpliThreshold
      ),
    [comparisonSides, wpliThreshold]
  );
  const sharedCoherenceScale = useMemo(
    () =>
      connectivityScale(
        [comparisonSides?.a, comparisonSides?.b].flatMap((r) => CONDITIONS.map((c) => r?.connectivity?.[c])),
        coherenceThreshold,
        coherenceMeasure
      ),
    [comparisonSides, coherenceThreshold, coherenceMeasure]
  );

  const sectionVisible = (section: LiveSection, legacyKeys: string[]) =>
    Boolean(comparisonSides) &&
    [comparisonSides!.a, comparisonSides!.b].some(
      (r) => hasLiveSection(r, section) || legacyKeys.some((k) => hasLegacyVisual(r, k))
    );
  const hasAnyVisual =
    sectionVisible('band_power', ['topomap_grid']) ||
    sectionVisible('psd', []) ||
    sectionVisible('lzc', ['lzc_topomap_EO', 'lzc_topomap_EC']) ||
    sectionVisible('connectivity', ['connectivity_grid', 'network_metrics']) ||
    sectionVisible('alpha_peak', ['alpha_peak_topomap_EO', 'alpha_peak_topomap_EC']);

  // Engine is absent on Python-era analyses
  const engineA = comparisonSides?.a?.processing_metadata?.engine ?? null;
  const engineB = comparisonSides?.b?.processing_metadata?.engine ?? null;
  const engineMismatch =
    Boolean(comparisonSides?.hasResults) && engineFamily(engineA) !== engineFamily(engineB);

  // Analyses from before the reference was recorded are average-referenced
  const referenceA = comparisonSides?.a?.reference?.applied ?? 'average';
  const referenceB = comparisonSides?.b?.reference?.applied ?? 'average';
  const referenceMismatch = Boolean(comparisonSides?.hasResults) && referenceA !== referenceB;

  const conditionMismatch =
    Boolean(comparisonResult?.conditions?.a && comparisonResult?.conditions?.b) &&
    comparisonResult!.conditions!.a !== comparisonResult!.conditions!.b;
  const conditionName = (c: 'eo' | 'ec' | null | undefined) =>
    c === 'eo' ? 'eyes open' : c === 'ec' ? 'eyes closed' : 'unlabelled';

  // Get recording label with condition type
  const getRecordingLabel = (rec: Recording): string => {
    const hasEO = rec.eo_start !== null && rec.eo_end !== null;
    const hasEC = rec.ec_start !== null && rec.ec_end !== null;
    let label = rec.filename;
    const recorded = formatRecordedAt(rec.recorded_at, { dateOnly: true });
    if (hasEO && hasEC) {
      label += ' (EO+EC)';
    } else if (hasEO) {
      label += ' (EO)';
    } else if (hasEC) {
      label += ' (EC)';
    }
    return recorded ? `${label} · ${recorded}` : label;
  };

  useEffect(() => {
    fetchRecordingsAndAnalyses();
  }, []);

  const fetchRecordingsAndAnalyses = async () => {
    try {
      setIsLoading(true);
      setError(null);

      // Fetch all recordings for this project via API
      const recordingsResponse = await fetch(`/api/recordings?project_id=${projectId}`);
      if (!recordingsResponse.ok) throw new Error('Failed to fetch recordings');
      const recordingsJson = await recordingsResponse.json();
      const allRecordings = recordingsJson.recordings || [];
      setRecordings(allRecordings);

      if (allRecordings.length === 0) {
        setAnalyzedRecordings([]);
        return;
      }

      // For now, filter based on whether recordings have analyses attached
      // The API should ideally return this info, but we'll work with what we have
      // Check each recording for completed analyses by looking at the recordings data
      // If the API doesn't include analyses, we'll need to fetch separately
      const recordingsWithAnalyses: Recording[] = allRecordings.filter((r: Recording & { analyses?: Analysis[] }) => {
        // If the API includes analyses, check for completed ones
        if (r.analyses && r.analyses.length > 0) {
          return r.analyses.some((a: Analysis) => a.status === 'completed');
        }
        // Otherwise include all recordings and let the comparison handle it
        return true;
      });

      setAnalyzedRecordings(recordingsWithAnalyses);
    } catch (err: any) {
      console.error('Error fetching recordings:', err);
      setError(err.message || 'Failed to load recordings');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchComparison = async (aId?: string, bId?: string) => {
    const recAId = aId || selectedAId;
    const recBId = bId || selectedBId;

    if (!recAId || !recBId) {
      setError('Please select two recordings to compare');
      return;
    }

    if (recAId === recBId) {
      setError('Please select two different recordings');
      return;
    }

    try {
      setIsComparing(true);
      setError(null);
      setExportError(null);

      const response = await fetch(
        `/api/projects/${projectId}/compare?a_id=${recAId}&b_id=${recBId}`
      );

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to fetch comparison');
      }

      const data = await response.json();
      setComparisonResult(data.comparison);

      // Full results drive the live visuals; older API responses carry only legacy PNG URLs
      if (data.results) {
        setComparisonSides({ a: data.results.a ?? null, b: data.results.b ?? null, hasResults: true });
      } else if (data.visuals) {
        setComparisonSides({ a: { visuals: data.visuals.a }, b: { visuals: data.visuals.b }, hasResults: false });
      } else {
        setComparisonSides(null);
      }
    } catch (err: any) {
      console.error('Error fetching comparison:', err);
      setError(err.message || 'Failed to load comparison');
    } finally {
      setIsComparing(false);
    }
  };

  const handleCompare = () => {
    fetchComparison();
  };

  const handleExportPdf = async () => {
    const root = resultsRef.current;
    const recA = analyzedRecordings.find((r) => r.id === comparisonResult?.recording_a_id);
    const recB = analyzedRecordings.find((r) => r.id === comparisonResult?.recording_b_id);
    if (!root || !recA || !recB) return;
    const meta: ReportMeta = {
      title: 'EEG Comparison Report',
      filename: `A: ${getRecordingLabel(recA)}   vs   B: ${getRecordingLabel(recB)}`,
      completedAt: null,
      downloadName: `${baseName(recA.filename)}-vs-${baseName(recB.filename)}-comparison`,
      details: [
        ...(['A', 'B'] as const).map((side): [string, string] => {
          const rec = side === 'A' ? recA : recB;
          const recorded = formatRecordedAt(rec.recorded_at);
          return recorded
            ? [`Recording ${side} recorded`, recorded]
            : [`Recording ${side} uploaded`, new Date(rec.created_at).toLocaleDateString()];
        }),
        ['Changes', 'B - A'],
        ['Reference', referenceMismatch ? `${ANALYSIS_REFERENCE_LABELS[referenceA]} / ${ANALYSIS_REFERENCE_LABELS[referenceB]}` : ANALYSIS_REFERENCE_LABELS[referenceA]],
        ['Engines', engineMismatch ? `${engineLabel(engineA)} / ${engineLabel(engineB)}` : engineLabel(engineA)],
      ],
    };
    setExportError(null);
    setExportProgress({ done: 0, total: 0 });
    try {
      await exportPdfReport(root, meta, (done, total) => setExportProgress({ done, total }));
    } catch (err: any) {
      console.error('Error exporting comparison PDF:', err);
      setExportError(err?.message || 'Export failed. Please try again.');
    } finally {
      setExportProgress(null);
    }
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-lg shadow-md p-6">
        <div className="text-center py-12">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-neuro-primary"></div>
          <p className="mt-4 text-gray-800">Loading recordings...</p>
        </div>
      </div>
    );
  }

  if (analyzedRecordings.length < 2) {
    return (
      <div className="bg-white rounded-lg shadow-md p-6">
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
              d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
            />
          </svg>
          <h3 className="mt-4 text-lg font-medium text-gray-900">
            Not enough recordings for comparison
          </h3>
          <p className="mt-2 text-gray-800">
            You need at least two recordings with completed analyses to compare.
            {analyzedRecordings.length === 1 && ' Currently only 1 recording has been analyzed.'}
            {analyzedRecordings.length === 0 && ' No recordings have been analyzed yet.'}
          </p>
        </div>
      </div>
    );
  }

  // Get selected recording names for display
  const selectedAName = analyzedRecordings.find(r => r.id === selectedAId)?.filename || 'Recording A';
  const selectedBName = analyzedRecordings.find(r => r.id === selectedBId)?.filename || 'Recording B';

  return (
    <div className="space-y-6">
      {/* Recording Selectors */}
      <div className="bg-white rounded-lg shadow-md p-6">
        <h2 className="text-2xl font-bold text-neuro-dark mb-4">
          Select Recordings to Compare
        </h2>
        <p className="text-sm text-gray-600 mb-4">
          Compare any two recordings with completed analyses. Changes are calculated as (Recording B - Recording A).
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Recording A Selector */}
          <div>
            <label className="block text-sm font-medium text-gray-900 mb-2">
              Recording A (Baseline)
            </label>
            <select
              value={selectedAId}
              onChange={(e) => setSelectedAId(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-neuro-primary focus:border-transparent text-gray-900"
            >
              <option value="">-- Select Recording --</option>
              {analyzedRecordings.map((rec) => (
                <option key={rec.id} value={rec.id} disabled={rec.id === selectedBId}>
                  {getRecordingLabel(rec)}
                </option>
              ))}
            </select>
          </div>

          {/* Recording B Selector */}
          <div>
            <label className="block text-sm font-medium text-gray-900 mb-2">
              Recording B (Compare To)
            </label>
            <select
              value={selectedBId}
              onChange={(e) => setSelectedBId(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-neuro-primary focus:border-transparent text-gray-900"
            >
              <option value="">-- Select Recording --</option>
              {analyzedRecordings.map((rec) => (
                <option key={rec.id} value={rec.id} disabled={rec.id === selectedAId}>
                  {getRecordingLabel(rec)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-6">
          <button
            onClick={handleCompare}
            disabled={!selectedAId || !selectedBId || selectedAId === selectedBId || isComparing}
            className="bg-neuro-primary text-white px-6 py-3 rounded-lg hover:bg-neuro-accent transition-colors font-medium disabled:bg-gray-300 disabled:cursor-not-allowed"
          >
            {isComparing ? 'Comparing...' : 'Compare Recordings'}
          </button>
        </div>

        {error && (
          <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-red-800">{error}</p>
          </div>
        )}
      </div>

      {/* Comparison Results */}
      {comparisonResult && (
        <div className="space-y-6" ref={resultsRef}>
          {/* Export */}
          <div className="bg-white rounded-lg shadow-md p-6" data-export-ignore>
            <div className="flex flex-wrap items-center gap-4">
              <button
                onClick={handleExportPdf}
                disabled={exportProgress !== null}
                className="bg-neuro-primary text-white px-6 py-3 rounded-lg hover:bg-neuro-accent transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {exportProgress ? `Building PDF… ${exportProgress.done}/${exportProgress.total}` : 'Export PDF Report'}
              </button>
              <p className="text-xs text-gray-500">
                Captures the comparison as currently shown, including the selected scales and threshold.
              </p>
            </div>
            {exportError && (
              <p className="text-sm text-red-700 mt-2" role="alert">
                {exportError}
              </p>
            )}
          </div>

          {/* Summary Metrics */}
          <div className="bg-white rounded-lg shadow-md p-6" data-report-section="Summary Metrics">
            <h2 className="text-2xl font-bold text-neuro-dark mb-4">
              Summary Metrics
            </h2>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Metric
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Value
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Description
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  <tr>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                      Mean Alpha Change
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-800">
                      <span
                        className={
                          comparisonResult.summary_metrics.mean_alpha_change_percent > 0
                            ? 'text-green-600'
                            : 'text-red-600'
                        }
                      >
                        {comparisonResult.summary_metrics.mean_alpha_change_percent.toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-800">
                      Average alpha power change (B - A)
                    </td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                      FAA Shift
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-800">
                      <span
                        className={
                          comparisonResult.summary_metrics.faa_shift > 0
                            ? 'text-green-600'
                            : 'text-red-600'
                        }
                      >
                        {comparisonResult.summary_metrics.faa_shift.toFixed(3)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-800">
                      Frontal alpha asymmetry change
                    </td>
                  </tr>
                  <tr>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                      Theta/Beta Change
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-800">
                      <span
                        className={
                          comparisonResult.summary_metrics.theta_beta_change > 0
                            ? 'text-red-600'
                            : 'text-green-600'
                        }
                      >
                        {comparisonResult.summary_metrics.theta_beta_change.toFixed(3)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-800">
                      Theta/Beta ratio change (B - A)
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Power Deltas by Channel */}
          <div className="bg-white rounded-lg shadow-md p-6" data-report-section="Power Changes by Channel">
            <h2 className="text-2xl font-bold text-neuro-dark mb-4">
              Power Changes by Channel (B - A)
            </h2>
            <p className="text-sm text-gray-800 mb-4">
              Percent change in band power from {selectedAName} to {selectedBName}
            </p>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Channel
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Delta
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Theta
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Alpha1
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Alpha2
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      SMR
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Beta2
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      HiBeta
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      LowGamma
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {Object.keys(comparisonResult.power_deltas.percent).map((channel) => (
                    <tr key={channel}>
                      <td className="px-4 py-3 whitespace-nowrap text-sm font-medium text-gray-900">
                        {channel}
                      </td>
                      {['delta', 'theta', 'alpha1', 'alpha2', 'smr', 'beta2', 'hibeta', 'lowgamma'].map(
                        (band) => {
                          const value = comparisonResult.power_deltas.percent[channel]?.[band] || 0;
                          return (
                            <td key={band} className="px-4 py-3 whitespace-nowrap text-sm">
                              <span
                                className={
                                  value > 0
                                    ? 'text-green-600'
                                    : value < 0
                                    ? 'text-red-600'
                                    : 'text-gray-800'
                                }
                              >
                                {value > 0 ? '+' : ''}
                                {value.toFixed(1)}%
                              </span>
                            </td>
                          );
                        }
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Visual Comparisons Section */}
          {comparisonSides && hasAnyVisual && (
            <div className="bg-white rounded-lg shadow-md p-6">
              <div data-report-section="Visual Comparisons">
                <h2 className="text-2xl font-bold text-neuro-dark mb-4">
                  Visual Comparisons
                </h2>
                <p className="text-sm text-gray-800 mb-4">
                  Side-by-side visualizations comparing the selected recordings. Live maps of the same band share one colour scale across both recordings.
                </p>

                {conditionMismatch && (
                  <div className="mb-6 bg-amber-50 border border-amber-300 rounded-lg p-4" role="alert">
                    <p className="text-sm text-amber-900">
                      <strong>Different conditions:</strong> Recording A is{' '}
                      {conditionName(comparisonResult?.conditions?.a)} and Recording B is{' '}
                      {conditionName(comparisonResult?.conditions?.b)}, so the change values compare eyes open with
                      eyes closed. Check the EO/EC labels on the Recordings tab, or pick two recordings of the same
                      condition.
                    </p>
                  </div>
                )}

                {referenceMismatch && (
                  <div className="mb-6 bg-amber-50 border border-amber-300 rounded-lg p-4" role="alert">
                    <p className="text-sm text-amber-900">
                      <strong>Different references:</strong> Recording A was analysed on the{' '}
                      {ANALYSIS_REFERENCE_LABELS[referenceA].toLowerCase()} reference and Recording B on{' '}
                      {ANALYSIS_REFERENCE_LABELS[referenceB].toLowerCase()}. Power, ratios, asymmetry and connectivity
                      are not directly comparable; re-analyze one of them on the other&rsquo;s reference.
                    </p>
                  </div>
                )}

                {engineMismatch && (
                  <div className="mb-6 bg-amber-50 border border-amber-300 rounded-lg p-4" role="alert">
                    <p className="text-sm text-amber-900">
                      <strong>Different processing engines:</strong> Recording A was processed by{' '}
                      {engineLabel(engineA)} and Recording B by {engineLabel(engineB)}. Numerical results are not
                      directly comparable; re-analyze the older recording for a like-for-like comparison.
                    </p>
                  </div>
                )}
              </div>

              {/* Topographic Maps Comparison */}
              {sectionVisible('band_power', ['topomap_grid']) && (
                <div className="mb-8" data-report-section="Band Power Topographic Maps" data-visual>
                  <h3 className="text-xl font-semibold text-gray-900 mb-4 border-b pb-2">
                    Band Power Topographic Maps
                  </h3>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <p className="text-sm text-gray-600">
                      Spatial distribution of power across frequency bands for each recording.
                    </p>
                    <PowerModeToggle mode={powerMode} onChange={setPowerMode} />
                  </div>
                  <ComparisonColumns
                    render={(side, r) => (
                      <LegacyOrLive results={r} visual={{ key: 'topomap_grid', alt: `Recording ${side} band power topographic maps` }}>
                        <TopomapGrid bandPower={r?.band_power} mode={powerMode} scales={sharedBandScales} hideToggle compact />
                      </LegacyOrLive>
                    )}
                    sides={comparisonSides}
                  />
                </div>
              )}

              {/* Power Spectral Density Comparison */}
              {sectionVisible('psd', []) && (
                <div className="mb-8" data-report-section="Power Spectral Density" data-visual>
                  <h3 className="text-xl font-semibold text-gray-900 mb-4 border-b pb-2">
                    Power Spectral Density
                  </h3>
                  <p className="text-sm text-gray-600 mb-4">
                    Power spectrum (1–45 Hz) of each channel, averaged over the kept epochs. Each recording has its
                    own axes and channel selection.
                  </p>
                  <ComparisonColumns
                    sides={comparisonSides}
                    render={(side, r) => {
                      const recordingId = side === 'A' ? comparisonResult.recording_a_id : comparisonResult.recording_b_id;
                      const filename = analyzedRecordings.find((rec) => rec.id === recordingId)?.filename;
                      return (
                        <PsdSection
                          // Its condition and channel selection belong to one recording
                          key={recordingId}
                          psd={r?.psd}
                          alphaPeak={r?.alpha_peak}
                          periodic={r?.periodic_artifacts}
                          fileStem={filename ? baseName(filename) : `recording-${side.toLowerCase()}`}
                          compact
                        />
                      );
                    }}
                  />
                </div>
              )}

              {/* LZC Complexity Comparison */}
              {sectionVisible('lzc', ['lzc_topomap_EO', 'lzc_topomap_EC']) && (
                <div className="mb-8" data-report-section="Signal Complexity (Lempel-Ziv)" data-visual>
                  <h3 className="text-xl font-semibold text-gray-900 mb-4 border-b pb-2">
                    Signal Complexity (Lempel-Ziv)
                  </h3>
                  <p className="text-sm text-gray-600 mb-4">
                    Higher LZC (red) indicates more complex signals. Lower LZC (blue) indicates more regular patterns.
                  </p>
                  <ComparisonColumns
                    sides={comparisonSides}
                    render={(side, r) => (
                      <LegacyOrLive
                        results={r}
                        visual={[
                          { key: 'lzc_topomap_EO', title: 'Eyes Open', alt: `Recording ${side} - LZC Eyes Open` },
                          { key: 'lzc_topomap_EC', title: 'Eyes Closed', alt: `Recording ${side} - LZC Eyes Closed` },
                        ]}
                      >
                        <LzcTopomaps lzc={r?.lzc} scale={sharedLzcScale} />
                      </LegacyOrLive>
                    )}
                  />
                </div>
              )}

              {/* Brain Connectivity Comparison */}
              {sectionVisible('connectivity', ['connectivity_grid']) && (
                <div className="mb-8" data-report-section="Brain Connectivity (wPLI)" data-visual>
                  <h3 className="text-xl font-semibold text-gray-900 mb-4 border-b pb-2">
                    Brain Connectivity (wPLI)
                  </h3>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <p className="text-sm text-gray-600">
                      Weighted Phase Lag Index connectivity between electrode sites. Line color and thickness indicate connection strength.
                    </p>
                    <ThresholdSlider value={wpliThreshold} onChange={setWpliThreshold} />
                  </div>
                  <ComparisonColumns
                    sides={comparisonSides}
                    render={(side, r) => (
                      <LegacyOrLive results={r} visual={{ key: 'connectivity_grid', alt: `Recording ${side} brain connectivity` }}>
                        <ConnectivityHead
                          connectivity={r?.connectivity}
                          threshold={wpliThreshold}
                          scale={sharedConnectivityScale}
                          hideSlider
                          compact
                        />
                      </LegacyOrLive>
                    )}
                  />
                </div>
              )}

              {/* Magnitude-Squared Coherence Comparison */}
              {sectionVisible('connectivity', []) && (
                <div className="mb-8" data-report-section="Coherence (Magnitude-Squared)" data-visual>
                  <h3 className="text-xl font-semibold text-gray-900 mb-4 border-b pb-2">
                    Coherence (Magnitude-Squared)
                  </h3>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <p className="text-sm text-gray-600">
                      Magnitude-squared coherence, the classical clinical measure: |Σ X·Y*|² / (Σ|X|²·Σ|Y|²) per frequency over the kept epochs, averaged across each band. Unlike wPLI it includes zero-lag coupling, so it also reflects volume conduction and depends on the reference. Nearby electrodes tend to read higher, and interpolated channels read artificially high.
                    </p>
                    <ThresholdSlider value={coherenceThreshold} onChange={setCoherenceThreshold} measure={coherenceMeasure} />
                  </div>
                  <CoherenceReference
                    value={coherenceMeasure}
                    onChange={(measure) => {
                      setCoherenceMeasure(measure);
                      setCoherenceThreshold(DEFAULT_COHERENCE_THRESHOLDS[measure]);
                    }}
                  />
                  <ComparisonColumns
                    sides={comparisonSides}
                    render={(_, r) => (
                      <ConnectivityHead
                        connectivity={r?.connectivity}
                        threshold={coherenceThreshold}
                        scale={sharedCoherenceScale}
                        measure={coherenceMeasure}
                        hideSlider
                        compact
                      />
                    )}
                  />
                </div>
              )}

              {/* Network Metrics Comparison */}
              {sectionVisible('connectivity', ['network_metrics']) && (
                <div className="mb-8" data-report-section="Network Metrics" data-visual>
                  <h3 className="text-xl font-semibold text-gray-900 mb-4 border-b pb-2">
                    Network Metrics
                  </h3>
                  <p className="text-sm text-gray-600 mb-4">
                    Graph-theoretic metrics comparing EO vs EC. Global efficiency measures integration,
                    clustering coefficient measures local processing, small-worldness indicates optimal network organization.
                  </p>
                  <ComparisonColumns
                    sides={comparisonSides}
                    render={(side, r) => (
                      <LegacyOrLive results={r} visual={{ key: 'network_metrics', alt: `Recording ${side} network metrics` }}>
                        <NetworkMetricsBars connectivity={r?.connectivity} />
                      </LegacyOrLive>
                    )}
                  />
                </div>
              )}

              {/* Individual Alpha Frequency Comparison */}
              {sectionVisible('alpha_peak', ['alpha_peak_topomap_EO', 'alpha_peak_topomap_EC']) && (
                <div className="mb-8" data-report-section="Individual Alpha Frequency (IAF)" data-visual>
                  <h3 className="text-xl font-semibold text-gray-900 mb-4 border-b pb-2">
                    Individual Alpha Frequency (IAF)
                  </h3>
                  <p className="text-sm text-gray-600 mb-4">
                    Peak alpha frequency (8-12 Hz) at each electrode site. Higher IAF is associated with
                    better cognitive performance and neural efficiency.
                  </p>
                  <ComparisonColumns
                    sides={comparisonSides}
                    render={(side, r) => (
                      <LegacyOrLive
                        results={r}
                        visual={[
                          { key: 'alpha_peak_topomap_EO', title: 'Eyes Open', alt: `Recording ${side} - IAF Eyes Open` },
                          { key: 'alpha_peak_topomap_EC', title: 'Eyes Closed', alt: `Recording ${side} - IAF Eyes Closed` },
                        ]}
                      >
                        <AlphaPeakTopomaps alphaPeak={r?.alpha_peak} />
                      </LegacyOrLive>
                    )}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
