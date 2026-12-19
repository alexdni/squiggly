'use client';

// Where this recording sits among the reference cohort: healthy adults from public datasets,
// analysed with this app's own pipeline on the same 19 channels, compared at the subject's age.
// Three views: z-score head maps laid out as the band power maps (per band or per 1 Hz bin, eyes
// open beside eyes closed), one channel's spectrum against the cohort's 5th-95th percentile band,
// and the alpha peak on the cohort's age curve. The numbers come from
// GET /api/analyses/[id]/reference; this component only draws them.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  LogarithmicScale,
  PointElement,
  Tooltip,
  type ChartOptions,
} from 'chart.js';
import type { BandName, Condition } from '@/lib/analysis-results';
import { CHANNELS_10_20 } from '@/lib/eeg-labels';
import { HZ_BINS } from '@/lib/psd-bins';
import {
  SUBJECT_AGE_MAX,
  SUBJECT_AGE_MIN,
  type ComparedFeature,
  type ReferenceComparisonResponse,
} from '@/lib/reference-comparison';
import { BAND_LABELS, CONDITION_LABELS, CONDITIONS, orderFrontToBack, type PowerMode } from './data';
import SubjectInfoEditor, { ageText as ageTextOf, type SubjectValues } from '../SubjectInfoEditor';
import SegmentedToggle from './SegmentedToggle';
import { BandMapCards, HzMapCards, MapOptions, MasterLegend, type Resolution } from './TopomapGrid';

ChartJS.register(LinearScale, LogarithmicScale, LineElement, PointElement, Tooltip, Legend, Filler);

/** Head maps clip here: beyond 3 SD the exact figure says little. */
const Z_SCALE = { vmin: -3, vmax: 3 };
const clipZ = (z: number) => Math.max(Z_SCALE.vmin, Math.min(Z_SCALE.vmax, z));
const Z_LEGEND = { format: (z: number) => (z > 0 ? `+${z}` : String(z)) };
const RECORDING_COLOR = '#0F766E';
const COHORT_LINE = '#64748B';
const COHORT_FILL = 'rgba(100, 116, 139, 0.18)';

const zText = (z: number) => `${z > 0 ? '+' : ''}${z.toFixed(1)}`;
const num = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toPrecision(2));

/** Plain names for the single-number features in the table. */
const SUMMARY_ROWS: { key: string; label: string; unit: string }[] = [
  { key: 'tbr.frontal', label: 'Theta/beta ratio, frontal', unit: '' },
  { key: 'tbr.central', label: 'Theta/beta ratio, central', unit: '' },
  { key: 'atr.occipital', label: 'Alpha/theta ratio, occipital', unit: '' },
  { key: 'atr.parietal', label: 'Alpha/theta ratio, parietal', unit: '' },
  { key: 'asym.frontal_alpha', label: 'Frontal alpha asymmetry (F4 vs F3)', unit: '' },
  { key: 'asym.parietal_alpha', label: 'Parietal alpha asymmetry (P4 vs P3)', unit: '' },
  { key: 'iaf.O1', label: 'Alpha peak, O1', unit: ' Hz' },
  { key: 'iaf.O2', label: 'Alpha peak, O2', unit: ' Hz' },
  { key: 'iaf.Pz', label: 'Alpha peak, Pz', unit: ' Hz' },
];

function describeKey(key: string): string {
  const [family, a, b] = key.split('.');
  const band = (BAND_LABELS as Record<string, string>)[a] ?? a;
  switch (family) {
    case 'abs':
      return `${band} absolute power, ${b}`;
    case 'rel':
      return `${band} relative power, ${b}`;
    case 'iaf':
      return `Alpha peak frequency, ${a}`;
    case 'lzc':
      return `Complexity (LZC), ${a}`;
    case 'asym':
      // asym.<band>.<left>-<right>; the three older asymmetries have a label of their own
      return b ? `${band} asymmetry, ${b} (right minus left)` : (SUMMARY_ROWS.find((r) => r.key === key)?.label ?? key);
    default:
      return SUMMARY_ROWS.find((r) => r.key === key)?.label ?? key;
  }
}

export interface ReferenceComparisonProps {
  analysisId: string;
  recordingId: string;
  /** age, sex and age source stored on the recording */
  subject?: SubjectValues;
  /** may store the age and sex on the recording; others can still try an age without saving it */
  canEdit?: boolean;
  /** a comparison already in hand; the section then does not fetch on mount */
  initialData?: ReferenceComparisonResponse;
  /** told of every comparison loaded, so other sections can show z-scores for the same age */
  onData?: (data: ReferenceComparisonResponse | null) => void;
}

export default function ReferenceComparison({ analysisId, recordingId, subject: initialSubject, canEdit = false, initialData, onData }: ReferenceComparisonProps) {
  const [subject, setSubject] = useState<SubjectValues>(initialSubject ?? {});
  const [ageText, setAgeText] = useState(ageTextOf(initialSubject?.subject_age));
  const [data, setData] = useState<ReferenceComparisonResponse | null>(initialData ?? null);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState<string | null>(null);
  const [condition, setCondition] = useState<Condition>(initialData && !initialData.conditions.ec && initialData.conditions.eo ? 'eo' : 'ec');
  const [mode, setMode] = useState<PowerMode>('relative');
  const [resolution, setResolution] = useState<Resolution>('bands');
  const [channel, setChannel] = useState('Pz');

  const load = useCallback(
    async (age: number | null) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/analyses/${analysisId}/reference${age !== null ? `?age=${age}` : ''}`);
        if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Could not load the comparison');
        setData((await res.json()) as ReferenceComparisonResponse);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [analysisId]
  );

  useEffect(() => {
    if (!initialData) void load(null);
  }, [load, initialData]);
  useEffect(() => {
    onData?.(data);
  }, [data, onData]);


  const submitAge = async () => {
    const age = Number(ageText);
    if (ageText.trim() === '' || !Number.isFinite(age) || age < SUBJECT_AGE_MIN || age > SUBJECT_AGE_MAX) {
      setError(`Enter an age in years between ${SUBJECT_AGE_MIN} and ${SUBJECT_AGE_MAX}.`);
      return;
    }
    await load(age);
  };

  const current = data?.conditions[condition];
  const features = useMemo(() => current?.features ?? {}, [current]);
  const prefix = mode === 'absolute' ? 'abs' : 'rel';

  // The maps show every comparable condition side by side, as the band power maps do
  const mapConditions = useMemo(
    () => CONDITIONS.filter((c) => data?.conditions[c] && !data.conditions[c]!.issue),
    [data]
  );
  const zValues = useCallback(
    (family: string, part: BandName | number, c: Condition) => {
      const values: Record<string, number> = {};
      const of = data?.conditions[c]?.features;
      if (!of) return values;
      for (const ch of CHANNELS_10_20) {
        const f = of[`${family}.${part}.${ch}`];
        if (f) values[ch] = clipZ(f[1]);
      }
      return values;
    },
    [data]
  );
  const hasBins = useMemo(() => Object.keys(features).some((k) => k.startsWith('psd.')), [features]);
  const showHz = resolution === 'hz' && hasBins;
  // The spectrum and tables below the maps show one condition at a time
  useEffect(() => {
    if (mapConditions.length && !mapConditions.includes(condition)) setCondition(mapConditions[0]);
  }, [mapConditions, condition]);
  const issues = CONDITIONS.flatMap((c) => (data?.conditions[c]?.issue ? [{ c, issue: data.conditions[c]!.issue! }] : []));

  const channels = useMemo(
    () => orderFrontToBack([...new Set(Object.keys(features).filter((k) => k.startsWith('psd.')).map((k) => k.split('.')[2]))]),
    [features]
  );
  const psdFamily = mode === 'absolute' ? 'psd' : 'psdrel';
  const spectrum = useMemo(() => {
    const pick = (i: 0 | 2 | 3 | 4) =>
      HZ_BINS.flatMap((hz) => {
        const f = features[`${psdFamily}.${hz}.${channel}`];
        // a bin is drawn at its centre
        return f ? [{ x: hz + 0.5, y: mode === 'relative' ? f[i] * 100 : f[i] }] : [];
      });
    return { value: pick(0), p5: pick(2), p50: pick(3), p95: pick(4) };
  }, [features, psdFamily, channel, mode]);

  const psdOptions = useMemo<ChartOptions<'line'>>(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      parsing: false,
      interaction: { mode: 'nearest', axis: 'x', intersect: false },
      plugins: {
        legend: { display: true, position: 'bottom', labels: { boxWidth: 18, filter: (item) => item.text !== 'hidden' } },
        tooltip: {
          filter: (item) => item.dataset.label !== 'hidden',
          callbacks: {
            title: (items) => (items[0] ? `${Math.floor(Number(items[0].parsed.x))}-${Math.floor(Number(items[0].parsed.x)) + 1} Hz` : ''),
            label: (item) => `${item.dataset.label}: ${num(Number(item.parsed.y))}${mode === 'relative' ? ' %' : ' µV²/Hz'}`,
          },
        },
      },
      scales: {
        x: { type: 'linear', min: 1, max: 45, title: { display: true, text: 'Frequency (Hz)', color: '#4B5563' }, grid: { color: '#F1F5F9' } },
        y: {
          type: 'logarithmic',
          title: { display: true, text: mode === 'relative' ? 'Share of 1-45 Hz power (%)' : 'Power (µV²/Hz)', color: '#4B5563' },
          ticks: { callback: (v) => (/^[125]/.test(Number(v).toExponential()) ? String(Number(Number(v).toPrecision(1))) : '') },
          grid: { color: '#F1F5F9' },
        },
      },
    }),
    [mode]
  );

  const iaf = data?.iaf_curves?.[condition];
  const iafCurve = iaf?.channels[channel];
  const iafPoint = features[`iaf.${channel}`];
  const iafOptions = useMemo<ChartOptions<'line'>>(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      parsing: false,
      plugins: {
        legend: { display: true, position: 'bottom', labels: { boxWidth: 18, filter: (item) => item.text !== 'hidden' } },
        tooltip: { filter: (item) => item.dataset.label !== 'hidden' },
      },
      scales: {
        x: { type: 'linear', min: data?.model?.age_min, max: data?.model?.age_max, title: { display: true, text: 'Age (years)', color: '#4B5563' }, grid: { color: '#F1F5F9' } },
        y: { type: 'linear', min: 6, max: 13, title: { display: true, text: 'Alpha peak (Hz)', color: '#4B5563' }, grid: { color: '#F1F5F9' } },
      },
    }),
    [data?.model?.age_min, data?.model?.age_max]
  );

  const largest = useMemo(
    () =>
      Object.entries(features)
        .filter(([k]) => /^(abs|rel|iaf|lzc|tbr|atr|asym)\./.test(k))
        .sort((a, b) => Math.abs(b[1][1]) - Math.abs(a[1][1]))
        .slice(0, 8),
    [features]
  );

  if (!loading && data && !data.available) return null;

  const model = data?.model;
  const band = (lower: { x: number; y: number }[], upper: { x: number; y: number }[], mid: { x: number; y: number }[]) => [
    { label: 'hidden', data: lower, borderColor: 'transparent', pointRadius: 0, fill: false },
    { label: 'Cohort 5th-95th percentile', data: upper, borderColor: 'transparent', backgroundColor: COHORT_FILL, pointRadius: 0, fill: '-1' as const },
    { label: 'Cohort median', data: mid, borderColor: COHORT_LINE, borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, fill: false },
  ];
  const row = (label: string, unit: string, f: ComparedFeature, scale = 1) => (
    <tr key={label} className="hover:bg-gray-50">
      <td className="px-3 py-1.5 text-xs font-medium text-gray-900">{label}</td>
      <td className="px-3 py-1.5 text-xs text-gray-900 text-center font-mono">{num(f[0] * scale)}{unit}</td>
      <td className="px-3 py-1.5 text-xs text-gray-900 text-center font-mono">{num(f[3] * scale)}{unit}</td>
      <td className="px-3 py-1.5 text-xs text-gray-900 text-center font-mono">{num(f[2] * scale)} to {num(f[4] * scale)}{unit}</td>
      <td className={`px-3 py-1.5 text-xs text-center font-mono ${Math.abs(f[1]) >= 2 ? 'font-bold text-gray-900' : 'text-gray-900'}`}>{zText(f[1])}</td>
    </tr>
  );
  const tableHead = (
    <thead className="bg-gray-50">
      <tr>
        {['Measure', 'This recording', 'Cohort median', '5th to 95th percentile', 'z'].map((h, i) => (
          <th key={h} scope="col" className={`px-3 py-2 text-xs font-medium text-gray-700 uppercase ${i ? 'text-center' : 'text-left'}`}>{h}</th>
        ))}
      </tr>
    </thead>
  );

  return (
    <div className="bg-white rounded-lg shadow-md p-6 mb-6" data-report-section="Reference Cohort Comparison" data-visual>
      <h2 className="text-2xl font-bold text-neuro-dark mb-2">Reference Cohort Comparison</h2>
      <p className="text-sm text-gray-800 mb-4">
        How this recording compares with healthy adults of the same age
        {model ? (
          <>
            {' '}
            ({model.n.ec ?? 0} eyes-closed and {model.n.eo ?? 0} eyes-open recordings, ages {model.age_min} to {model.age_max}, from{' '}
            {model.datasets.length} public datasets analysed with this same pipeline
            {model.reference === 'linked_ears' ? ', on the linked-ears reference like this analysis' : ''})
          </>
        ) : null}
        . A z-score counts standard deviations from the cohort&apos;s expected value at that age. For research and education; it
        is not a diagnosis.
      </p>

      <div className="flex flex-wrap items-end gap-4 mb-4" data-export-ignore>
        {canEdit ? (
          <div>
            <span className="block text-xs font-medium text-gray-700 mb-1">Age at recording (years) and sex</span>
            <SubjectInfoEditor
              recordingId={recordingId}
              label="this recording"
              value={subject}
              onSaved={(updated) => {
                setSubject(updated);
                void load(updated.subject_age != null ? Number(updated.subject_age) : null);
              }}
            />
          </div>
        ) : (
          <>
            <label className="text-sm text-gray-800">
              <span className="block text-xs font-medium text-gray-700 mb-1">Age at recording (years)</span>
              <input
                type="number"
                inputMode="decimal"
                min={SUBJECT_AGE_MIN}
                max={SUBJECT_AGE_MAX}
                step="0.1"
                value={ageText}
                onChange={(e) => setAgeText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void submitAge()}
                className="w-28 rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-900 bg-white"
              />
            </label>
            <button
              type="button"
              onClick={() => void submitAge()}
              disabled={loading}
              className="px-4 py-1.5 rounded-lg bg-neuro-primary text-white text-sm font-medium hover:opacity-90 disabled:opacity-50"
            >
              Compare
            </button>
          </>
        )}
      </div>

      {error && <p role="alert" className="text-sm text-red-700 mb-3">{error}</p>}
      {loading && <p className="text-sm text-gray-600">Loading comparison...</p>}
      {!loading && data?.reason && <p className="text-sm text-gray-800">{data.reason}</p>}
      {!loading &&
        issues.map(({ c, issue }) => (
          <p key={c} className="text-sm text-gray-800 mb-2">
            {Object.keys(data?.conditions ?? {}).length > 1 ? `${CONDITION_LABELS[c]}: ` : ''}
            {issue}
          </p>
        ))}
      {!loading && data?.notes.map((n) => <p key={n} className="text-sm text-amber-800 mb-2">{n}</p>)}

      {!loading && mapConditions.length > 0 && data?.age !== null && (
        <>
          <h3 className="text-lg font-semibold text-gray-900 mt-2 mb-1">Band power z-scores, age {data?.age}</h3>
          <p className="text-xs text-gray-700 mb-3">
            The same maps and options as Band Power Topographic Maps, coloured by z-score instead of power: blue is below
            the cohort, gray near it, red above.
            {mode === 'absolute' ? ' Absolute power depends on the amplifier and cap as well as the person, so its cohort range is wide.' : ''}
          </p>
          <div data-export-ignore>
            <MapOptions resolution={resolution} onResolutionChange={setResolution} showResolution={hasBins} mode={mode} onModeChange={setMode} />
          </div>
          <div className="mb-4">
            <MasterLegend
              title={`Color Legend (z-score, ${mode} power)`}
              note="(every map on the same scale: -3 to +3 standard deviations from the cohort at this age)"
            />
          </div>
          <div className="mb-6">
            {showHz && (
              <HzMapCards
                conditions={mapConditions}
                valuesOf={(bin, c) => zValues(mode === 'absolute' ? 'psd' : 'psdrel', HZ_BINS[bin], c)}
                scale={Z_SCALE}
                legend={Z_LEGEND}
                what={`${mode} power z-score`}
              />
            )}
            <BandMapCards
              conditions={mapConditions}
              valuesOf={(band, c) => zValues(prefix, band, c)}
              scaleOf={() => Z_SCALE}
              legend={Z_LEGEND}
              what={`${mode} power z-score`}
              hidden={showHz}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 mb-2">
            <h3 className="text-lg font-semibold text-gray-900">
              Spectrum and alpha peak against the cohort, {CONDITION_LABELS[condition]}
            </h3>
            {mapConditions.length > 1 && (
              <span data-export-ignore>
                <SegmentedToggle label="Condition" value={condition} options={mapConditions.map((c) => [c, CONDITION_LABELS[c]])} onChange={setCondition} />
              </span>
            )}
            <label className="text-sm text-gray-800" data-export-ignore>
              <span className="sr-only">Channel</span>
              <select value={channel} onChange={(e) => setChannel(e.target.value)} className="rounded-lg border border-gray-300 px-2 py-1 text-sm text-gray-900 bg-white">
                {channels.map((ch) => (
                  <option key={ch} value={ch}>{ch}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
            <div className="bg-white" style={{ height: 300 }} role="img" aria-label={`Power spectrum of ${channel} against the cohort's 5th to 95th percentile band`}>
              <Line
                options={psdOptions}
                data={{
                  datasets: [
                    ...band(spectrum.p5, spectrum.p95, spectrum.p50),
                    { label: `This recording, ${channel}`, data: spectrum.value, borderColor: RECORDING_COLOR, borderWidth: 2, pointRadius: 0, fill: false },
                  ],
                }}
              />
            </div>
            <div className="bg-white" style={{ height: 300 }} role="img" aria-label={`Alpha peak frequency at ${channel} against the cohort across age`}>
              {iafCurve && iaf ? (
                <Line
                  options={iafOptions}
                  data={{
                    datasets: [
                      ...band(
                        iaf.ages.map((x, i) => ({ x, y: iafCurve.p5[i] })),
                        iaf.ages.map((x, i) => ({ x, y: iafCurve.p95[i] })),
                        iaf.ages.map((x, i) => ({ x, y: iafCurve.p50[i] }))
                      ),
                      ...(iafPoint && data?.age !== null && data?.age !== undefined
                        ? [{ label: `This recording, ${channel}: ${iafPoint[0].toFixed(1)} Hz`, data: [{ x: data.age, y: iafPoint[0] }], borderColor: RECORDING_COLOR, backgroundColor: RECORDING_COLOR, pointRadius: 6, showLine: false }]
                        : []),
                    ],
                  }}
                />
              ) : (
                <p className="text-sm text-gray-600">No alpha peak curve for {channel}.</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="overflow-x-auto border border-gray-200 rounded-sm">
              <table className="min-w-full divide-y divide-gray-200 text-sm">
                <caption className="px-3 py-2 text-left text-sm font-semibold text-gray-900">Ratios, asymmetry and alpha peak</caption>
                {tableHead}
                <tbody className="bg-white divide-y divide-gray-200">
                  {SUMMARY_ROWS.filter((r) => features[r.key]).map((r) => row(r.label, r.unit, features[r.key]))}
                </tbody>
              </table>
            </div>
            <div className="overflow-x-auto border border-gray-200 rounded-sm">
              <table className="min-w-full divide-y divide-gray-200 text-sm">
                <caption className="px-3 py-2 text-left text-sm font-semibold text-gray-900">Largest single differences from the cohort (Pattern Detection below ranks clusters across sites and frequencies)</caption>
                {tableHead}
                <tbody className="bg-white divide-y divide-gray-200">
                  {largest.map(([key, f]) =>
                    // relative power is stored as a fraction and shown as a percentage
                    row(describeKey(key), key.startsWith('iaf.') ? ' Hz' : key.startsWith('rel.') ? ' %' : key.startsWith('abs.') ? ' µV²' : '', f, key.startsWith('rel.') ? 100 : 1)
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {model && (
            <details className="mt-4 text-xs text-gray-700">
              <summary className="cursor-pointer font-medium text-gray-800">How the reference cohort was built (model {model.version})</summary>
              <p className="mt-2">
                Each dataset was reduced to the 19 channels of the 10-20 system and run through the same cleaning, average
                reference and feature code as an upload. Expected values follow a curve fitted across age; the spread combines
                differences between people with differences between recording sites. With many values on this page, a few
                beyond 2 standard deviations are expected by chance.
              </p>
            </details>
          )}
        </>
      )}

      {!loading && model && model.datasets.length > 0 && (
        <div className="mt-6 border-t border-gray-200 pt-4">
          <h3 className="text-lg font-semibold text-gray-900 mb-1">Sources</h3>
          <p className="text-xs text-gray-700 mb-2">
            The cohort is built from these public datasets. Each entry names the files that were analysed, how many of the
            recordings entered the model, and the publication to cite.
          </p>
          <ol className="list-decimal pl-5 space-y-2 text-xs text-gray-800">
            {model.datasets.map((d) => (
              <li key={d.id}>
                <a href={d.url} target="_blank" rel="noreferrer" className="font-medium text-neuro-primary underline">{d.name}</a>
                {'. '}
                {[d.n.ec ? `${d.n.ec} eyes-closed` : '', d.n.eo ? `${d.n.eo} eyes-open` : ''].filter(Boolean).join(' and ')} recordings, ages{' '}
                {d.age_min} to {d.age_max}. Licence: {d.license}.
                {d.files && <span className="block mt-0.5">Files used: {d.files}</span>}
                <span className="block mt-0.5">
                  {d.citation}{' '}
                  {d.paper_url && (
                    <a href={d.paper_url} target="_blank" rel="noreferrer" className="text-neuro-primary underline break-all">{d.paper_url}</a>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
