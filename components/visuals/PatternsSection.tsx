'use client';

// What the recording shows against the reference cohort, as findings first and screens second,
// each with its evidence, its gates and the studies behind it. Drawn from the `patterns` block of
// GET /api/analyses/[id]/reference (lib/patterns); this component only lays it out.

import type { DeviationCluster, FiredPattern, PatternReference, PatternsBlock } from '@/lib/patterns/types';

const CONDITION: Record<string, string> = { eo: 'Eyes open', ec: 'Eyes closed' };
const signed = (z: number) => `${z > 0 ? '+' : ''}${z.toFixed(2)}`;
const percent = (v: number) => (v < 0.001 ? 'under 0.1%' : `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`);
const seconds = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function References({ references }: { references: PatternReference[] }) {
  return (
    <details className="mt-3 text-xs text-gray-700">
      <summary className="cursor-pointer font-medium text-gray-800">Research behind this ({references.length} sources)</summary>
      <ul className="mt-2 space-y-2">
        {references.map((r) => (
          <li key={r.url + r.citation}>
            <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-neuro-primary underline">
              {r.citation}
            </a>
            <div className="text-gray-700">{r.finding}</div>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Finding({ pattern }: { pattern: FiredPattern }) {
  const screen = pattern.tier === 2;
  const gates = Object.entries(pattern.gates).filter(([, v]) => v !== 'n/a');
  return (
    <div className={`p-4 rounded-lg border ${screen ? 'bg-gray-50 border-gray-300' : 'bg-yellow-50 border-yellow-300'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-semibold text-gray-900">{pattern.label}</h4>
        <span className="text-xs text-gray-700">
          {screen ? 'Screen, not a diagnosis' : 'Finding'} · confidence {pattern.confidence}
          {pattern.review ? ` · ${pattern.review}` : ''}
        </span>
      </div>
      <p className="mt-1 text-sm text-gray-800">
        <span className="font-medium">Associated in the literature with:</span> {pattern.associated_with}
      </p>
      {pattern.note && <p className="mt-1 text-sm text-gray-800">{pattern.note}</p>}
      {pattern.components && <p className="mt-1 text-sm text-gray-800">Rests on: {pattern.components.join('; ')}.</p>}
      <dl className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-gray-700">
        {pattern.sites.length > 0 && (
          <div>
            <dt className="inline font-medium text-gray-800">Sites: </dt>
            <dd className="inline">{pattern.sites.join(', ')}</dd>
          </div>
        )}
        {pattern.bands.length > 0 && (
          <div>
            <dt className="inline font-medium text-gray-800">Bands: </dt>
            <dd className="inline">{pattern.bands.join(', ')}</dd>
          </div>
        )}
        <div>
          <dt className="inline font-medium text-gray-800">Conditions: </dt>
          <dd className="inline">{pattern.conditions.map((c) => CONDITION[c] ?? c).join(', ')}</dd>
        </div>
        {gates.length > 0 && (
          <div>
            <dt className="inline font-medium text-gray-800">Checks: </dt>
            <dd className="inline">{gates.map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join('; ')}</dd>
          </div>
        )}
        <div className="sm:col-span-2">
          <dt className="inline font-medium text-gray-800">In healthy adults: </dt>
          <dd className="inline">
            {pattern.cohort_fire_rate === null
              ? 'not calibrated against the cohort yet'
              : `fires in ${percent(pattern.cohort_fire_rate)} of the reference cohort`}
          </dd>
        </div>
      </dl>
      {pattern.evidence.length > 0 && (
        <p className="mt-2 text-xs text-gray-700">
          <span className="font-medium text-gray-800">Evidence: </span>
          {pattern.evidence
            .map((e) => `${e.feature} (${CONDITION[e.condition]?.toLowerCase() ?? e.condition})${e.value !== null ? ` ${e.value}` : ''}${e.z !== null ? `, z ${signed(e.z)}` : ''}`)
            .join(' · ')}
        </p>
      )}
      {pattern.events && pattern.events.length > 0 && (
        <p className="mt-1 text-xs text-gray-700">
          <span className="font-medium text-gray-800">Bursts at: </span>
          {pattern.events.map((e) => `${seconds(e.start_s)} (${e.channels.join('/')})`).join(', ')}. Open them in the EEG viewer to confirm or dismiss.
        </p>
      )}
      <References references={pattern.references} />
    </div>
  );
}

function Clusters({ clusters }: { clusters: DeviationCluster[] }) {
  return (
    <div className="overflow-x-auto border border-gray-200 rounded-sm">
      <table className="min-w-full divide-y divide-gray-200 text-sm">
        <caption className="px-3 py-2 text-left text-sm font-semibold text-gray-900">
          Where the spectra differ from the cohort: clusters across neighbouring sites and frequencies, largest first
        </caption>
        <thead className="bg-gray-50">
          <tr>
            {['Condition', 'Frequency', 'Sites', 'Direction', 'Peak', 'In healthy adults'].map((h) => (
              <th key={h} className="px-3 py-2 text-left text-xs font-medium text-gray-700">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="bg-white divide-y divide-gray-200">
          {clusters.map((k) => (
            <tr key={`${k.family}.${k.condition}.${k.sign}.${k.peak.site}.${k.peak.hz}`}>
              <td className="px-3 py-2 text-gray-900">{CONDITION[k.condition]}</td>
              <td className="px-3 py-2 text-gray-900">
                {k.hz[0]}-{k.hz[1] + 1} Hz
              </td>
              <td className="px-3 py-2 text-gray-900">{k.sites.join(', ')}</td>
              <td className="px-3 py-2 text-gray-900">
                {k.sign > 0 ? 'more' : 'less'} {k.family === 'psdrel' ? 'relative' : 'absolute'} power
              </td>
              <td className="px-3 py-2 text-gray-900">
                {k.peak.site} {k.peak.hz} Hz, z {signed(k.peak.z)}
              </td>
              <td className="px-3 py-2 text-gray-900">{k.cohort_rate === null ? 'not calibrated' : `${percent(k.cohort_rate)} have one as large`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PatternsSection({ patterns }: { patterns: PatternsBlock | null | undefined }) {
  if (!patterns) return null;
  const findings = patterns.fired.filter((p) => p.tier === 1);
  const screens = patterns.fired.filter((p) => p.tier === 2);
  const { state, calibration } = patterns;
  return (
    <div className="bg-white rounded-lg shadow-md p-6 mb-6" data-report-section="Pattern Detection">
      <h2 className="text-2xl font-bold text-neuro-dark mb-1">Pattern Detection</h2>
      <p className="text-sm text-gray-700 mb-4">
        What this recording shows against healthy adults of the same age: EEG findings first, then screens. A finding says
        the recording is unusual for the age; it does not identify a disorder. {patterns.disclaimer}
      </p>

      {state.ec_awake_fraction !== null && (
        <p className="text-sm text-gray-800 mb-4">
          <span className="font-medium">State with eyes closed:</span> posterior alpha present in{' '}
          {Math.round(state.ec_awake_fraction * 100)}% of the epochs
          {state.ec_drowsy_onset_s !== null ? `; drowsiness from ${seconds(state.ec_drowsy_onset_s)} after eye closure` : '; no sustained drowsiness'}
          {state.ec_awake_only ? '. Eyes-closed z-scores below use the awake epochs only.' : '.'}
        </p>
      )}

      <h3 className="text-lg font-semibold text-gray-900 mb-2">Findings</h3>
      {findings.length > 0 ? (
        <div className="space-y-3 mb-5">
          {findings.map((p, i) => (
            <Finding key={`${p.id}.${i}`} pattern={p} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-gray-800 mb-5">None of the {patterns.assessed.length} patterns assessed fired.</p>
      )}

      {screens.length > 0 && (
        <>
          <h3 className="text-lg font-semibold text-gray-900 mb-1">Screens</h3>
          <p className="text-xs text-gray-700 mb-2">
            Built from the findings above and resting on differences between group averages. A screen is a reason to look
            further, never a statement about the person.
          </p>
          <div className="space-y-3 mb-5">
            {screens.map((p, i) => (
              <Finding key={`${p.id}.${i}`} pattern={p} />
            ))}
          </div>
        </>
      )}

      {patterns.clusters.length > 0 && (
        <div className="mb-5">
          <Clusters clusters={patterns.clusters} />
        </div>
      )}

      {(patterns.suppressed.length > 0 || patterns.notices.length > 0) && (
        <div className="mb-4 text-sm text-gray-800">
          <h3 className="text-lg font-semibold text-gray-900 mb-1">Notices</h3>
          <ul className="list-disc pl-5 space-y-1">
            {patterns.suppressed.map((s) => (
              <li key={`${s.id}.${s.gate}`}>
                <span className="font-medium">{s.id.replace(/_/g, ' ')} held back:</span> {s.reason}
              </li>
            ))}
            {patterns.notices.map((n) => (
              <li key={n.id}>{n.message}</li>
            ))}
          </ul>
        </div>
      )}

      <details className="text-xs text-gray-700">
        <summary className="cursor-pointer font-medium text-gray-800">What was assessed, and what was not</summary>
        <p className="mt-2">
          <span className="font-medium text-gray-800">Assessed ({patterns.assessed.length}):</span>{' '}
          {patterns.assessed.map((id) => id.replace(/_/g, ' ')).join(', ')}. A pattern that is listed here and not shown
          above was looked for and did not fire.
        </p>
        {patterns.not_assessed.length > 0 && (
          <ul className="mt-2 list-disc pl-5 space-y-1">
            {patterns.not_assessed.map((n) => (
              <li key={n.id}>
                <span className="font-medium text-gray-800">{n.id.replace(/_/g, ' ')} not assessed:</span> {n.reason}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2">
          {calibration.cohort_n
            ? `Thresholds are set on ${calibration.cohort_n} healthy cohort recordings (model ${calibration.model}) so that a pattern fires in at most ${((1 - calibration.percentile) * 100).toFixed(1)}% of them, or less where the default threshold is stricter. With ${patterns.assessed.length} patterns assessed, one firing by chance is not rare.`
            : 'The thresholds are defaults: the installed reference model carries no cohort calibration.'}
        </p>
        <p className="mt-2 font-medium text-gray-800">Not reported, on purpose:</p>
        <ul className="mt-1 list-disc pl-5 space-y-2">
          {patterns.not_reported.map((n) => (
            <li key={n.id}>
              <span className="font-medium text-gray-800">{n.id.replace(/_/g, ' ')}:</span> {n.reason}
              <References references={n.references} />
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
