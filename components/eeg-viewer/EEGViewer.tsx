'use client';

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useEEGData } from './useEEGData';
import { computeOriginalOverlay, type PipelineFilterSettings } from './originalOverlay';
import { useEEGFilters } from './useEEGFilters';
import { useEEGAnnotations } from './useEEGAnnotations';
import EEGUnifiedChart from './EEGUnifiedChart';
import EEGToolbar from './EEGToolbar';
import EEGTimeSlider from './EEGTimeSlider';
import EEGAnnotationModal from './EEGAnnotationModal';
import DetectedEventDetails from './DetectedEventDetails';
import { bandsAt, visibleBandAnnotations } from './detectedBands';
import { detectedLaneAt } from './annotationPlugin';
import {
  buildMontage,
  cleanChannelLabel,
  MONTAGE_GROUPS,
  MONTAGE_LABELS,
  montageAvailability,
  montageAvailable,
  referenceElectrodes,
  type Montage,
} from './montage';
import { keyPanSeconds, panStart } from './pan';
import EEGOverviewStrip from './EEGOverviewStrip';
import {
  adjacentMarker,
  isTypingTarget,
  noiseRows,
  stepSensitivity,
  stepWindow,
  viewerKeyAction,
  VIEWER_VIEWS,
  windowStartFor,
  type ViewerView,
} from './viewerMode';
import { DEFAULT_FILTER_SETTINGS, type FilterSettings, type RejectedEpoch, type EEGAnnotation } from './types';
import type { DetectedEventResult } from '@/lib/analysis-results';
import { categoryColor, mergeEventBands, traceHighlights } from '@/components/visuals/detected-events/format';
import type { EventReviewState } from '@/components/visuals/detected-events/useEventReviews';

interface EEGViewerProps {
  recordingId: string;
  filePath: string;
  rejectedEpochs?: RejectedEpoch[];
  /** Cleaned recording written by the analysis (results.cleaned_file_url), if any */
  cleanedFileUrl?: string | null;
  /** results.cleaned_file_format, e.g. '.edf' */
  cleanedFileFormat?: string | null;
  /**
   * Filter band and mains frequency the analysis used, so the original-signal overlay is
   * prepared like the pipeline's input (defaults: 1–45 Hz, 60 Hz).
   */
  pipelineFilters?: Partial<PipelineFilterSettings>;
  /** results.events: drawn as read-only bands, merged per pattern where they overlap */
  detectedEvents?: DetectedEventResult[];
  /** shared review state (same instance as the Detected Events card) */
  eventReview?: EventReviewState;
  /** amplitude ceiling the analysis used, for naming amplitude-ceiling events */
  amplitudeThresholdUv?: number;
  /** move the window to an event and open its band; a new nonce re-applies the same event */
  focusEvent?: { eventId: string; t: number; nonce: number } | null;
  /** the recording's own reference (a ReferenceKind), stated by the analyst or read from the labels */
  recordedReference?: string | null;
  /** reference of the cleaned file (results.reference.applied); average when absent */
  appliedReference?: 'average' | 'linked_ears' | 'as_recorded';
  /** shown in the EEG Viewer mode title bar */
  recordingName?: string;
  /** how the analysis cleaned the recording, e.g. 'GEDAI' or 'ASR/ICA' */
  denoiseMethod?: string;
  /** fraction of the signal denoising removed over time (qc_report.gedai), for the overview strip */
  noiseTimeline?: { epochSec: number; values: number[] } | null;
}

/** `?view=eeg` in the address opens the page straight into EEG Viewer mode. */
const VIEWER_PARAM = 'view';
const VIEWER_PARAM_VALUE = 'eeg';

const READ_ONLY_REVIEW: EventReviewState = {
  reviews: {},
  canEdit: false,
  pending: new Set(),
  error: null,
  setDecision: async () => {},
  clearError: () => {},
};

type SignalSource = 'raw' | 'cleaned';

/** The cleaned file is already filtered by the pipeline; display filters would filter it twice. */
const NO_FILTERS = { highpassHz: 0, lowpassHz: 0, notchHz: 0 };
/** Noise view: the removed signal is drawn in the overlay's red. */
const NOISE_COLOR = 'rgba(185, 28, 28, 0.9)';
/** Annotations listed before "Expand to see all annotations". */
const ANNOTATIONS_SHOWN = 5;

export default function EEGViewer({
  recordingId,
  filePath,
  rejectedEpochs,
  cleanedFileUrl,
  cleanedFileFormat,
  pipelineFilters,
  detectedEvents,
  eventReview,
  amplitudeThresholdUv,
  focusEvent,
  recordedReference,
  appliedReference = 'average',
  recordingName,
  denoiseMethod = 'ASR/ICA',
  noiseTimeline,
}: EEGViewerProps) {
  // EEG Viewer mode: the viewer takes the whole window
  const [viewerMode, setViewerMode] = useState(false);
  const [view, setView] = useState<ViewerView>('original');
  const [channelsOpen, setChannelsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [annotationsOpen, setAnnotationsOpen] = useState(false);
  const [browserFullscreen, setBrowserFullscreen] = useState(false);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [montageChoice, setMontage] = useState<Montage>('recorded');
  const [showOriginal, setShowOriginal] = useState(true);
  const [source, setSource] = useState<SignalSource>('raw');
  const [cleanedRequested, setCleanedRequested] = useState(false);
  const raw = useEEGData(recordingId, filePath);
  // Fetched on first switch to "Cleaned", then kept for toggling back and forth
  const cleaned = useEEGData(recordingId, filePath, {
    url: cleanedFileUrl,
    format: cleanedFileFormat,
    enabled: Boolean(cleanedFileUrl) && cleanedRequested,
  });
  const active = source === 'cleaned' ? cleaned : raw;
  const { signalData, isLoading, error } = active;
  const [filterSettings, setFilterSettings] = useState<FilterSettings>(DEFAULT_FILTER_SETTINGS);
  const [channelSelection, setSelectedChannels] = useState<number[]>([]);
  // Raw and corrected recordings can have different channel lists (the pipeline drops
  // references and extras), so a selection made on one may not fit the other until the
  // auto-select effect runs: only ever use indices valid for the data on screen.
  const selectedChannels = useMemo(() => {
    const n = signalData?.channelNames.length ?? 0;
    return channelSelection.filter((i) => i >= 0 && i < n);
  }, [channelSelection, signalData]);
  const [timeStart, setTimeStart] = useState(0);
  const [showRejectedEpochs, setShowRejectedEpochs] = useState(true);
  const [showDetectedEvents, setShowDetectedEvents] = useState(true);
  const [selectedBandId, setSelectedBandId] = useState<string | null>(null);

  const eventBands = useMemo(() => mergeEventBands(detectedEvents ?? []), [detectedEvents]);
  const eventsById = useMemo(
    () => new Map((detectedEvents ?? []).map((e) => [e.id, e] as const)),
    [detectedEvents]
  );
  const selectedBand = useMemo(
    () => (selectedBandId ? eventBands.find((b) => b.id === selectedBandId) ?? null : null),
    [eventBands, selectedBandId]
  );

  // Linked from the Detected Events card: show the event near the left of the window, open its band.
  const windowSeconds = filterSettings.windowDurationSeconds;
  useEffect(() => {
    if (!focusEvent) return;
    setShowDetectedEvents(true);
    setTimeStart(Math.max(0, focusEvent.t - Math.min(1, windowSeconds * 0.1)));
    const band = eventBands.find((b) => b.eventIds.includes(focusEvent.eventId));
    setSelectedBandId(band?.id ?? null);
    // Re-run only for a new focus request, not when the window length or bands change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusEvent?.nonce]);

  // Auto-select all channels on load
  useEffect(() => {
    if (signalData) {
      setSelectedChannels(
        Array.from({ length: signalData.channelNames.length }, (_, i) => i)
      );
    }
  }, [signalData]);

  // Clamp timeStart when window duration or recording changes
  useEffect(() => {
    if (signalData) {
      const maxStart = Math.max(
        0,
        signalData.duration - filterSettings.windowDurationSeconds
      );
      if (timeStart > maxStart) {
        setTimeStart(maxStart);
      }
    }
  }, [signalData, filterSettings.windowDurationSeconds, timeStart]);

  const effectiveFilters = useMemo(
    () => (source === 'cleaned' ? { ...filterSettings, ...NO_FILTERS } : filterSettings),
    [source, filterSettings]
  );

  // The cleaned file is on the reference the analysis applied, with plain labels
  const sourceReference =
    source !== 'cleaned'
      ? recordedReference
      : appliedReference === 'linked_ears'
        ? 'LE'
        : appliedReference === 'as_recorded'
          ? recordedReference
          : 'AVG';
  const channelNames = signalData?.channelNames;
  const montageBlocked = useMemo(
    () => (channelNames ? montageAvailability(channelNames, sourceReference) : null),
    [channelNames, sourceReference]
  );
  const electrodes = useMemo(() => (channelNames ? referenceElectrodes(channelNames) : []), [channelNames]);
  const montage: Montage =
    channelNames && montageAvailable(montageChoice, channelNames, sourceReference) ? montageChoice : 'recorded';
  const rows = useMemo(
    () => (channelNames ? buildMontage(montage, channelNames, selectedChannels, sourceReference) : []),
    [montage, channelNames, selectedChannels, sourceReference]
  );
  const rowLabels = useMemo(() => rows.map((r) => r.label), [rows]);

  const { filteredSignals, timeLabels } = useEEGFilters(signalData, rows, timeStart, effectiveFilters);

  // Scrolling: wheel and drag arrive many times per frame, so they are summed and applied once per frame
  const duration = signalData?.duration ?? 0;
  const pendingPan = useRef(0);
  const panFrame = useRef<number | null>(null);
  const panWindow = useRef({ windowSeconds: filterSettings.windowDurationSeconds, duration });
  panWindow.current = { windowSeconds: filterSettings.windowDurationSeconds, duration };
  const handlePan = useCallback((deltaSeconds: number) => {
    pendingPan.current += deltaSeconds;
    if (panFrame.current !== null) return;
    panFrame.current = requestAnimationFrame(() => {
      panFrame.current = null;
      const delta = pendingPan.current;
      pendingPan.current = 0;
      const { windowSeconds: w, duration: d } = panWindow.current;
      setTimeStart((t) => panStart(t, delta, w, d));
    });
  }, []);
  useEffect(
    () => () => {
      if (panFrame.current !== null) cancelAnimationFrame(panFrame.current);
    },
    []
  );

  const pipelineBand = useMemo(
    () => ({
      highpassHz: pipelineFilters?.highpassHz ?? 1,
      lowpassHz: pipelineFilters?.lowpassHz ?? 45,
      notchHz: pipelineFilters?.notchHz ?? 60,
    }),
    [pipelineFilters?.highpassHz, pipelineFilters?.lowpassHz, pipelineFilters?.notchHz]
  );

  // Corrected mode: the original recording's matching window, prepared like the pipeline input,
  // drawn behind the corrected traces.
  const overlaySignals = useMemo(() => {
    const wanted = showOriginal || (viewerMode && view === 'noise');
    if (source !== 'cleaned' || !wanted || !raw.signalData || !cleaned.signalData) return undefined;
    return computeOriginalOverlay({
      raw: raw.signalData,
      cleanedNames: cleaned.signalData.channelNames,
      selected: selectedChannels,
      rows: rows.map((r) => r.terms),
      subtractAverage: appliedReference === 'average',
      timeStart,
      windowSeconds: filterSettings.windowDurationSeconds,
      filters: pipelineBand,
      targetTimes: timeLabels,
    });
  }, [
    source,
    showOriginal,
    viewerMode,
    view,
    raw.signalData,
    cleaned.signalData,
    selectedChannels,
    rows,
    appliedReference,
    timeStart,
    filterSettings.windowDurationSeconds,
    pipelineBand,
    timeLabels,
  ]);

  // In Correct noise mode the filter boxes show the band the pipeline applied (read-only), and
  // only non-filter settings (sensitivity, window) pass through to the display settings.
  const toolbarSettings = useMemo(
    () => (source === 'cleaned' ? { ...filterSettings, ...pipelineBand } : filterSettings),
    [source, filterSettings, pipelineBand]
  );
  const handleCleanedSettingsChange = useCallback((next: FilterSettings) => {
    setFilterSettings((prev) => ({
      ...prev,
      sensitivityMicrovolts: next.sensitivityMicrovolts,
      windowDurationSeconds: next.windowDurationSeconds,
    }));
  }, []);

  const handleSourceChange = useCallback((next: SignalSource) => {
    if (next === 'cleaned') setCleanedRequested(true);
    setSource(next);
  }, []);

  const {
    annotations,
    dragState,
    isAnnotateMode,
    setIsAnnotateMode,
    showModal,
    pendingAnnotation,
    startDrag,
    updateDrag,
    endDrag,
    cancelDrag,
    addAnnotation,
    removeAnnotation,
    cancelAnnotation,
  } = useEEGAnnotations(recordingId);

  // Convert rejected epochs to annotation objects
  const rejectedAnnotations = useMemo<EEGAnnotation[]>(() => {
    if (!rejectedEpochs || !showRejectedEpochs) return [];
    return rejectedEpochs.map((ep, i) => ({
      id: `rejected-${i}`,
      startTime: ep.start,
      endTime: ep.end,
      description: `${ep.reason} (${ep.condition})`,
      type: 'rejected' as const,
      readOnly: true,
    }));
  }, [rejectedEpochs, showRejectedEpochs]);

  // Merge manual annotations with rejected epoch annotations
  const [showAllAnnotations, setShowAllAnnotations] = useState(false);
  const allAnnotations = useMemo<EEGAnnotation[]>(
    () => [...annotations, ...rejectedAnnotations],
    [annotations, rejectedAnnotations]
  );

  // Detected-event bands are drawn on the chart but kept out of the annotations list below
  // (there can be hundreds); only the ones in the visible window are handed to the plugin.
  const bandAnnotations = useMemo<EEGAnnotation[]>(
    () =>
      showDetectedEvents && eventBands.length > 0
        ? visibleBandAnnotations(eventBands, timeStart, timeStart + windowSeconds, {
            amplitudeThresholdUv,
            selectedId: selectedBandId,
          })
        : [],
    [showDetectedEvents, eventBands, timeStart, windowSeconds, amplitudeThresholdUv, selectedBandId]
  );
  const chartAnnotations = useMemo<EEGAnnotation[]>(
    () => (bandAnnotations.length > 0 ? [...allAnnotations, ...bandAnnotations] : allAnnotations),
    [allAnnotations, bandAnnotations]
  );

  // Mu (and other waveform) events also colour the stretch of their own channel's trace.
  const chartTraceHighlights = useMemo(() => {
    if (!showDetectedEvents || !detectedEvents?.length || !signalData) return undefined;
    // the first row of an electrode: in a bipolar montage, the pair it leads
    const rowOf = new Map<string, number>();
    rows.forEach((r, row) => {
      if (r.channel && !rowOf.has(r.channel)) rowOf.set(r.channel, row);
    });
    const out = traceHighlights(
      detectedEvents,
      eventReview?.reviews ?? {},
      timeStart,
      timeStart + windowSeconds
    ).flatMap((h) => {
      const row = rowOf.get(h.channel);
      return row === undefined ? [] : [{ row, startSec: h.startSec, endSec: h.endSec, color: categoryColor(h.category, 0.9) }];
    });
    return out.length ? out : undefined;
  }, [showDetectedEvents, detectedEvents, eventReview?.reviews, signalData, rows, timeStart, windowSeconds]);

  // A click on the event track picks the band in that lane; elsewhere, the shortest band there.
  const handleChartClick = useCallback(
    (time: number, pxAboveBottom: number) => {
      if (bandAnnotations.length === 0) return;
      const nLanes = 1 + Math.max(...bandAnnotations.map((a) => a.lane ?? 0));
      const lane = detectedLaneAt(pxAboveBottom, nLanes);
      const inLane =
        lane === null
          ? undefined
          : bandAnnotations.find((a) => a.lane === lane && time >= a.startTime && time <= a.endTime);
      const hit = inLane ? inLane.id : bandsAt(eventBands, time)[0]?.id;
      setSelectedBandId(hit ?? null);
    },
    [bandAnnotations, eventBands]
  );

  const handleFilterChange = useCallback((settings: FilterSettings) => {
    setFilterSettings(settings);
  }, []);

  const handleAnnotateModeToggle = useCallback(() => {
    setIsAnnotateMode((prev) => !prev);
  }, [setIsAnnotateMode]);

  const handleChannelToggle = useCallback((channelIndex: number) => {
    setSelectedChannels((prev) => {
      if (prev.includes(channelIndex)) {
        return prev.filter((i) => i !== channelIndex);
      }
      return [...prev, channelIndex].sort((a, b) => a - b);
    });
  }, []);

  // ── EEG Viewer mode ──
  const showingNoise = viewerMode && view === 'noise' && source === 'cleaned';
  // Noise view: what denoising removed, per row. Rows with no original to compare stay flat.
  const displaySignals = useMemo(() => {
    if (!showingNoise) return filteredSignals;
    return noiseRows(overlaySignals, filteredSignals).map((row, i) => row ?? filteredSignals[i].map(() => 0));
  }, [showingNoise, overlaySignals, filteredSignals]);
  const displayOverlay = showingNoise || (viewerMode && view !== 'overlay') ? undefined : overlaySignals;

  const applyView = useCallback(
    (next: ViewerView) => {
      if (next !== 'original' && !cleanedFileUrl) return;
      setView(next);
      if (next === 'original') {
        setSource('raw');
      } else {
        setCleanedRequested(true);
        setSource('cleaned');
        setShowOriginal(next === 'overlay');
      }
    },
    [cleanedFileUrl]
  );

  const setViewerParam = useCallback((on: boolean) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (on) url.searchParams.set(VIEWER_PARAM, VIEWER_PARAM_VALUE);
    else url.searchParams.delete(VIEWER_PARAM);
    window.history.replaceState(window.history.state, '', url);
  }, []);

  const enterViewerMode = useCallback(() => {
    setViewerMode(true);
    setViewerParam(true);
    // Open on the comparison when there is a denoised recording, as the plain recording otherwise
    applyView(cleanedFileUrl ? (source === 'cleaned' && !showOriginal ? 'denoised' : 'overlay') : 'original');
  }, [applyView, cleanedFileUrl, setViewerParam, showOriginal, source]);

  const exitViewerMode = useCallback(() => {
    if (typeof document !== 'undefined' && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    setViewerMode(false);
    setHelpOpen(false);
    setViewerParam(false);
  }, [setViewerParam]);

  // Opened by link: ?view=eeg
  const enterRef = useRef(enterViewerMode);
  enterRef.current = enterViewerMode;
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get(VIEWER_PARAM) === VIEWER_PARAM_VALUE) enterRef.current();
  }, []);

  // The page behind must not scroll while the viewer covers it
  useEffect(() => {
    if (!viewerMode) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    frameRef.current?.focus();
    return () => {
      document.body.style.overflow = previous;
    };
  }, [viewerMode]);

  useEffect(() => {
    const onChange = () => setBrowserFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleBrowserFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void frameRef.current?.requestFullscreen?.().catch(() => {});
  }, []);

  const markers = useMemo(
    () => (rejectedEpochs && rejectedEpochs.length > 0 ? rejectedEpochs : eventBands.map((b) => ({ start: b.startSec }))),
    [rejectedEpochs, eventBands]
  );
  const markerNoun = rejectedEpochs && rejectedEpochs.length > 0 ? 'rejected epoch' : 'detected event';
  const jumpToMarker = useCallback(
    (direction: 1 | -1) => {
      const at = adjacentMarker(markers, timeStart + Math.min(1, windowSeconds * 0.1), direction);
      if (at !== null) setTimeStart(windowStartFor(at, windowSeconds, duration));
    },
    [markers, timeStart, windowSeconds, duration]
  );

  const stepSens = useCallback(
    (direction: 1 | -1) =>
      setFilterSettings((prev) => ({ ...prev, sensitivityMicrovolts: stepSensitivity(prev.sensitivityMicrovolts, direction) })),
    []
  );
  const stepWin = useCallback(
    (direction: 1 | -1) =>
      setFilterSettings((prev) => ({ ...prev, windowDurationSeconds: stepWindow(prev.windowDurationSeconds, direction) })),
    []
  );
  const handleWheelZoom = useCallback(
    (direction: 1 | -1, ctrl: boolean) => (ctrl ? stepWin(direction) : stepSens(direction)),
    [stepSens, stepWin]
  );

  // Keyboard shortcuts, anywhere in the viewer except while typing in a field or a dialog
  const modalOpen = showModal;
  useEffect(() => {
    if (!viewerMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || modalOpen || isTypingTarget(e.target)) return;
      const action = viewerKeyAction(e.key, { ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey });
      if (action) {
        e.preventDefault();
        if (action.type === 'exit') {
          if (helpOpen) setHelpOpen(false);
          else exitViewerMode();
        } else if (action.type === 'view') applyView(action.view);
        else if (action.type === 'sensitivity') stepSens(action.direction);
        else if (action.type === 'window') stepWin(action.direction);
        else if (action.type === 'marker') jumpToMarker(action.direction);
        else if (action.type === 'channels') setChannelsOpen((v) => !v);
        else if (action.type === 'help') setHelpOpen((v) => !v);
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const delta = keyPanSeconds(e.key, e.shiftKey, windowSeconds);
      if (delta !== null) {
        e.preventDefault();
        handlePan(delta);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewerMode, modalOpen, helpOpen, exitViewerMode, applyView, stepSens, stepWin, jumpToMarker, windowSeconds, handlePan]);

  /** In viewer mode every state of the component (loading, error, traces) fills the window. */
  const frame = (content: React.ReactNode, padded = true) =>
    viewerMode ? (
      <div
        ref={frameRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="EEG Viewer"
        className="theme-light fixed inset-0 z-50 flex flex-col bg-white text-gray-900 focus:outline-hidden"
      >
        {padded ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6">
            {content}
            <button
              onClick={exitViewerMode}
              className="rounded-sm border border-gray-300 px-3 py-1 text-sm text-gray-700 hover:bg-gray-100"
            >
              Exit EEG Viewer
            </button>
          </div>
        ) : (
          content
        )}
      </div>
    ) : (
      <div className="bg-white rounded-lg shadow-md p-6">{content}</div>
    );

  if (isLoading) {
    return frame(
      <div className="flex items-center justify-center py-12">
        <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-neuro-primary"></div>
        <p className="ml-4 text-gray-800">Loading EEG data...</p>
      </div>
    );
  }

  if (error) {
    return frame(
      <div className="bg-red-50 border border-red-200 rounded-lg p-4">
        <h3 className="text-red-900 font-semibold mb-2">Error Loading EEG Data</h3>
        <p className="text-red-700">{error}</p>
        {source === 'cleaned' && (
          <button
            onClick={() => (viewerMode ? applyView('original') : setSource('raw'))}
            className="mt-3 text-sm font-medium text-neuro-primary hover:underline"
          >
            Back to raw signals
          </button>
        )}
      </div>
    );
  }

  if (!signalData) return null;

  const channelButtons = (
        <div className="flex flex-wrap gap-1.5">
          {signalData.channelNames.map((channelName, index) => (
            <button
              key={index}
              onClick={() => handleChannelToggle(index)}
              className={`px-2.5 py-0.5 rounded text-xs font-medium transition-colors ${
                selectedChannels.includes(index)
                  ? 'bg-neuro-primary text-white'
                  : 'bg-gray-200 text-gray-900 hover:bg-gray-300'
              }`}
            >
              {cleanChannelLabel(channelName)}
            </button>
          ))}
        </div>
  );
  const montageSelect = (
        <select
          id="eeg-montage"
          value={montage}
          onChange={(e) => setMontage(e.target.value as Montage)}
          aria-describedby="eeg-montage-help"
          className="border border-gray-300 rounded-sm px-2 py-1 text-sm bg-white text-gray-900"
        >
          {MONTAGE_GROUPS.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.montages.map((m) => (
                <option key={m} value={m} disabled={Boolean(montageBlocked?.[m])} title={montageBlocked?.[m] ?? undefined}>
                  {m === 'recorded' && source === 'cleaned' ? 'As analysed' : MONTAGE_LABELS[m]}
                  {montageBlocked?.[m] ? ' (not available)' : ''}
                </option>
              ))}
            </optgroup>
          ))}
          {electrodes.length >= 2 && (
            <optgroup label="One electrode">
              {electrodes.map((label) => (
                <option key={label} value={`ch:${label}`}>
                  {label}
                </option>
              ))}
            </optgroup>
          )}
        </select>
  );
  const toolbar = (
    <EEGToolbar
      filterSettings={toolbarSettings}
      onFilterChange={source === 'cleaned' ? handleCleanedSettingsChange : handleFilterChange}
      filtersDisabled={source === 'cleaned'}
      isAnnotateMode={isAnnotateMode}
      onAnnotateModeToggle={handleAnnotateModeToggle}
    />
  );
  const markerToggles = (
    <>
      {/* Rejected epochs / detected events toggles */}
      {((rejectedEpochs && rejectedEpochs.length > 0) || eventBands.length > 0) && (
        <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1">
          {rejectedEpochs && rejectedEpochs.length > 0 && (
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={showRejectedEpochs}
                  onChange={(e) => setShowRejectedEpochs(e.target.checked)}
                  className="rounded-sm"
                />
                <span className="text-gray-700">
                  Show rejected epochs
                </span>
              </label>
              <span className="text-xs text-red-500">
                ({rejectedEpochs.length} epoch{rejectedEpochs.length !== 1 ? 's' : ''} rejected)
              </span>
            </div>
          )}
          {eventBands.length > 0 && (
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={showDetectedEvents}
                  onChange={(e) => {
                    setShowDetectedEvents(e.target.checked);
                    if (!e.target.checked) setSelectedBandId(null);
                  }}
                  className="rounded-sm"
                />
                <span className="text-gray-700">Show detected events</span>
              </label>
              <span className="text-xs text-violet-700">
                (labels only; click a band for details)
              </span>
            </div>
          )}
        </div>
      )}
    </>
  );
  const chart = (
    <EEGUnifiedChart
      filteredSignals={displaySignals}
      overlaySignals={displayOverlay}
      timeLabels={timeLabels}
      rowLabels={rowLabels}
      timeRange={[timeStart, timeStart + filterSettings.windowDurationSeconds]}
      sensitivityMicrovolts={filterSettings.sensitivityMicrovolts}
      onPan={handlePan}
      annotations={chartAnnotations}
      dragState={dragState}
      isAnnotateMode={isAnnotateMode}
      onDragStart={startDrag}
      onDragUpdate={updateDrag}
      onDragEnd={endDrag}
      onDragCancel={cancelDrag}
      onChartClick={handleChartClick}
      traceHighlights={showingNoise ? undefined : chartTraceHighlights}
      fill={viewerMode}
      onWheelZoom={viewerMode ? handleWheelZoom : undefined}
      traceColor={showingNoise ? NOISE_COLOR : undefined}
    />
  );
  const noChannels = (
        <div className="bg-gray-100 rounded-lg p-8 text-center">
          <p className="text-gray-800">
            {selectedChannels.length > 0
              ? 'Select neighbouring channels to display this montage'
              : 'Select at least one channel to display'}
          </p>
        </div>
  );
  const eventDetails = (
    <>
      {selectedBand && showDetectedEvents && (
        <DetectedEventDetails
          band={selectedBand}
          events={selectedBand.eventIds
            .map((id) => eventsById.get(id))
            .filter((e): e is DetectedEventResult => Boolean(e))}
          review={eventReview ?? READ_ONLY_REVIEW}
          amplitudeThresholdUv={amplitudeThresholdUv}
          onClose={() => setSelectedBandId(null)}
        />
      )}
    </>
  );
  const annotationModal = (
    <>
      {/* Annotation modal */}
      {showModal && pendingAnnotation && (
        <EEGAnnotationModal
          startTime={pendingAnnotation.startTime}
          endTime={pendingAnnotation.endTime}
          onAdd={addAnnotation}
          onCancel={cancelAnnotation}
        />
      )}
    </>
  );
  const annotationsList = (
    <>
      {/* Annotations list */}
      {allAnnotations.length > 0 && (
        <div className="mt-3 border border-gray-200 rounded-lg p-3">
          <h4 className="text-sm font-semibold text-gray-900 mb-2">
            Annotations ({allAnnotations.length})
          </h4>
          <div className="space-y-1">
            {(showAllAnnotations ? allAnnotations : allAnnotations.slice(0, ANNOTATIONS_SHOWN)).map((a) => (
              <div
                key={a.id}
                className={`flex items-center justify-between text-xs rounded px-2 py-1 ${
                  a.type === 'rejected'
                    ? 'bg-red-50 border border-red-200'
                    : 'bg-yellow-50 border border-yellow-200'
                }`}
              >
                <span className="text-gray-900">
                  <span className="font-medium capitalize">{a.type}</span>
                  {' '}{a.startTime.toFixed(2)}s - {a.endTime.toFixed(2)}s
                  {a.description && `: ${a.description}`}
                </span>
                {!a.readOnly && (
                  <button
                    onClick={() => removeAnnotation(a.id)}
                    className="ml-2 text-red-500 hover:text-red-700 text-xs font-medium"
                    title="Remove annotation"
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
          {allAnnotations.length > ANNOTATIONS_SHOWN && (
            <button
              onClick={() => setShowAllAnnotations((v) => !v)}
              aria-expanded={showAllAnnotations}
              className="mt-2 text-xs font-medium text-neuro-primary hover:text-neuro-accent"
            >
              {showAllAnnotations
                ? 'Show fewer annotations'
                : `Expand to see all annotations (${allAnnotations.length - ANNOTATIONS_SHOWN} more)`}
            </button>
          )}
        </div>
      )}
    </>
  );

  if (viewerMode) {
    const viewNote: Record<ViewerView, string> = {
      overlay: `Black: denoised by the analysis (${denoiseMethod}). Red: the original with the same filters and reference.`,
      denoised: `Denoised by the analysis (${denoiseMethod}): filtered, re-referenced and artifact-corrected.`,
      noise: `What the analysis (${denoiseMethod}) removed: the original, with the same filters and reference, minus the denoised signal.`,
      original: 'The recording as uploaded, with the display filters on the right.',
    };
    return frame(
      <>
        {/* Title bar */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-gray-200 bg-gray-50 px-3 py-1.5">
          <h2 className="text-sm font-bold text-neuro-dark">EEG Viewer</h2>
          {recordingName && (
            <span className="max-w-[28ch] truncate text-xs text-gray-600" title={recordingName}>
              {recordingName}
            </span>
          )}
          <div
            role="radiogroup"
            aria-label="What the traces show"
            className="inline-flex overflow-hidden rounded-md border border-gray-300"
          >
            {VIEWER_VIEWS.map((v) => {
              const unavailable = v.view !== 'original' && !cleanedFileUrl;
              return (
                <button
                  key={v.view}
                  role="radio"
                  aria-checked={view === v.view}
                  disabled={unavailable}
                  onClick={() => applyView(v.view)}
                  title={unavailable ? 'Available once the recording has been analysed' : `${v.title} (${v.key})`}
                  className={`px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    view === v.view ? 'bg-neuro-primary text-white' : 'bg-white text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  {v.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5">
            <label htmlFor="eeg-montage" className="text-xs font-semibold text-gray-700">
              Montage:
            </label>
            {montageSelect}
          </div>
          <button
            onClick={() => setChannelsOpen((v) => !v)}
            aria-expanded={channelsOpen}
            aria-controls="eeg-viewer-channels"
            className={`rounded-sm border px-2.5 py-1 text-xs font-medium ${
              channelsOpen ? 'border-neuro-primary bg-neuro-primary text-white' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-100'
            }`}
          >
            Channels ({selectedChannels.length}/{signalData.channelNames.length})
          </button>
          <div className="ml-auto flex items-center gap-1.5">
            {markers.length > 0 && (
              <>
                <button
                  onClick={() => jumpToMarker(-1)}
                  title={`Previous ${markerNoun} ([)`}
                  aria-label={`Previous ${markerNoun}`}
                  className="rounded-sm border border-gray-300 bg-white px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"
                >
                  ◀
                </button>
                <button
                  onClick={() => jumpToMarker(1)}
                  title={`Next ${markerNoun} (])`}
                  aria-label={`Next ${markerNoun}`}
                  className="rounded-sm border border-gray-300 bg-white px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"
                >
                  ▶
                </button>
              </>
            )}
            {allAnnotations.length > 0 && (
              <button
                onClick={() => setAnnotationsOpen((v) => !v)}
                aria-expanded={annotationsOpen}
                className="rounded-sm border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
              >
                Annotations ({allAnnotations.length})
              </button>
            )}
            <button
              onClick={() => setHelpOpen((v) => !v)}
              aria-expanded={helpOpen}
              title="Keyboard and mouse shortcuts (?)"
              className="rounded-sm border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
            >
              Shortcuts
            </button>
            <button
              onClick={toggleBrowserFullscreen}
              title="Hide the browser's own bars as well"
              className="rounded-sm border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
            >
              {browserFullscreen ? 'Leave full screen' : 'Full screen'}
            </button>
            <button
              onClick={exitViewerMode}
              title="Back to the analysis page (Esc)"
              className="rounded-sm bg-neuro-primary px-2.5 py-1 text-xs font-medium text-white hover:bg-neuro-accent"
            >
              Exit
            </button>
          </div>
        </div>

        {/* Settings row */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-gray-200 px-3 py-1.5">
          {toolbar}
          {markerToggles}
          <span className="text-xs text-gray-600">
            {viewNote[view]}
            {view !== 'original' && raw.isLoading ? ' Loading original…' : ''}
          </span>
        </div>

        {helpOpen && (
          <div className="border-b border-gray-200 bg-blue-50 px-3 py-2 text-xs text-gray-800">
            <ul className="grid grid-cols-1 gap-x-6 gap-y-0.5 sm:grid-cols-2 lg:grid-cols-3">
              <li><kbd className="font-semibold">1</kbd>–<kbd className="font-semibold">4</kbd>: overlay, denoised, noise, original</li>
              <li><kbd className="font-semibold">←</kbd> <kbd className="font-semibold">→</kbd>: scroll (with Shift, a whole window); Page Up/Down, Home, End</li>
              <li><kbd className="font-semibold">↑</kbd> <kbd className="font-semibold">↓</kbd> or the mouse wheel: taller or shorter traces</li>
              <li><kbd className="font-semibold">+</kbd> <kbd className="font-semibold">−</kbd> or Ctrl + wheel: shorter or longer window</li>
              <li>Drag the traces, or Shift + wheel: scroll through time</li>
              <li><kbd className="font-semibold">[</kbd> <kbd className="font-semibold">]</kbd>: previous or next {markerNoun}</li>
              <li><kbd className="font-semibold">C</kbd>: channel list. <kbd className="font-semibold">?</kbd>: this help. <kbd className="font-semibold">Esc</kbd>: exit</li>
              <li>Click the strip under the traces to jump there</li>
            </ul>
          </div>
        )}

        {/* Traces, with the channel list and details beside them */}
        <div className="flex min-h-0 flex-1">
          {channelsOpen && (
            <aside id="eeg-viewer-channels" aria-label="Channels" className="w-44 shrink-0 overflow-y-auto border-r border-gray-200 p-2">
              <div className="mb-2 flex gap-1">
                <button
                  onClick={() => setSelectedChannels(signalData.channelNames.map((_, i) => i))}
                  className="flex-1 rounded-sm border border-gray-300 px-1.5 py-0.5 text-xs text-gray-700 hover:bg-gray-100"
                >
                  All
                </button>
                <button
                  onClick={() => setSelectedChannels([])}
                  className="flex-1 rounded-sm border border-gray-300 px-1.5 py-0.5 text-xs text-gray-700 hover:bg-gray-100"
                >
                  None
                </button>
              </div>
              {channelButtons}
            </aside>
          )}
          <div className="relative min-w-0 flex-1">
            {rows.length > 0 ? (
              <div className="absolute inset-0 pr-2 pt-1">{chart}</div>
            ) : (
              <div className="p-4">{noChannels}</div>
            )}
          </div>
          {((selectedBand && showDetectedEvents) || (annotationsOpen && allAnnotations.length > 0)) && (
            <aside aria-label="Details" className="w-80 shrink-0 overflow-y-auto border-l border-gray-200 p-2">
              {eventDetails}
              {annotationsOpen && annotationsList}
            </aside>
          )}
        </div>

        {/* Position in the recording */}
        <div className="space-y-1 border-t border-gray-200 px-3 py-1.5">
          <EEGOverviewStrip
            totalDuration={signalData.duration}
            windowStart={timeStart}
            windowDuration={filterSettings.windowDurationSeconds}
            onSeek={setTimeStart}
            noise={noiseTimeline}
            rejected={showRejectedEpochs ? rejectedEpochs : undefined}
          />
          <EEGTimeSlider
            currentStart={timeStart}
            windowDuration={filterSettings.windowDurationSeconds}
            totalDuration={signalData.duration}
            onTimeChange={setTimeStart}
          />
        </div>
        {annotationModal}
      </>,
      false
    );
  }

  return (
    <div className="bg-white rounded-lg shadow-md p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h2 className="text-2xl font-bold text-neuro-dark">
          {source === 'cleaned' ? 'Noise-Corrected EEG Signals' : 'Raw EEG Signals'}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {cleanedFileUrl && <SourceToggle source={source} onChange={handleSourceChange} />}
          <button
            onClick={enterViewerMode}
            title="Open the traces in a full-window workspace"
            className="rounded-md border border-neuro-primary px-3 py-1 text-xs font-medium text-neuro-primary hover:bg-neuro-primary hover:text-white transition-colors"
          >
            EEG Viewer mode
          </button>
        </div>
      </div>
      {source === 'cleaned' && (
        <div className="mb-3 space-y-2">
          <p className="text-xs text-gray-600">
            Output of the analysis pipeline: filtered, re-referenced and artifact-corrected ({denoiseMethod})
            on the server. Display filters are off; shaded regions are epochs the analysis rejected.
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <label className="flex items-center gap-1.5 cursor-pointer text-gray-700">
              <input
                type="checkbox"
                checked={showOriginal}
                onChange={(e) => setShowOriginal(e.target.checked)}
                className="rounded-sm"
              />
              Show original (noisy) signal
            </label>
            {showOriginal && (
              <span className="flex items-center gap-3 text-gray-600" aria-hidden="true">
                <span className="flex items-center gap-1">
                  <span className="inline-block w-5 h-0.5 bg-gray-900" /> Corrected
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block w-5 h-0.5" style={{ background: 'rgba(220, 38, 38, 0.6)' }} />
                  Original (same filters &amp; reference)
                </span>
              </span>
            )}
            {showOriginal && raw.isLoading && <span className="text-gray-500">Loading original…</span>}
          </div>
        </div>
      )}

      {/* Channel selector */}
      <div className="mb-3">
        <h3 className="text-sm font-semibold mb-2 text-gray-900">
          Select Channels to Display:
        </h3>
        {channelButtons}
      </div>

      {/* Montage */}
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <label htmlFor="eeg-montage" className="text-sm font-semibold text-gray-900">
          Montage:
        </label>
        {montageSelect}
        <span id="eeg-montage-help" className="text-xs text-gray-600">
          {montage === 'recorded'
            ? montageBlocked?.linked_ears
              ? `Display only. Linked ears: ${montageBlocked.linked_ears}`
              : 'Display only: the analysis is not changed.'
            : 'Display only: the analysis is not changed.'}
        </span>
      </div>

      {/* Toolbar */}
      <div className="mb-3">{toolbar}</div>

      {markerToggles}

      {/* Chart */}
      {rows.length > 0 ? (
        <>
          {chart}

          {/* Time slider */}
          <EEGTimeSlider
            currentStart={timeStart}
            windowDuration={filterSettings.windowDurationSeconds}
            totalDuration={signalData.duration}
            onTimeChange={setTimeStart}
          />
          <p className="mt-1 text-xs text-gray-500">
            Scroll sideways, hold Shift and scroll, or drag the traces to move through time. With the traces focused:
            arrow keys, Page Up/Down, Home, End.
          </p>
        </>
      ) : (
        noChannels
      )}

      {eventDetails}
      {annotationModal}
      {annotationsList}
    </div>
  );
}

function SourceToggle({
  source,
  onChange,
}: {
  source: SignalSource;
  onChange: (source: SignalSource) => void;
}) {
  const options: { value: SignalSource; label: string }[] = [
    { value: 'raw', label: 'Original' },
    { value: 'cleaned', label: 'Correct noise' },
  ];
  return (
    <div role="radiogroup" aria-label="Signal source" className="inline-flex rounded-md border border-gray-300 overflow-hidden">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={source === o.value}
          onClick={() => onChange(o.value)}
          className={`px-3 py-1 text-xs font-medium transition-colors ${
            source === o.value ? 'bg-neuro-primary text-white' : 'bg-white text-gray-700 hover:bg-gray-100'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
