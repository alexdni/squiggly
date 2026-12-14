'use client';

import { useMemo } from 'react';
import type { Condition, MicrostateFit, MicrostateSummary } from '@/lib/analysis-results';
import { MICROSTATE_CHANNELS, MICROSTATE_SHORT_SECONDS, MICROSTATE_TEMPLATES, MICROSTATE_TEMPLATE_NOTES } from '@/lib/microstate-templates';
import type { ComparedFeature, ReferenceComparisonResponse } from '@/lib/reference-comparison';
import Topomap from './Topomap';
import { coolwarm } from './topo';
import { CONDITIONS, CONDITION_LABELS } from './data';

export interface MicrostatesSectionProps {
  microstates: Partial<Record<Condition, MicrostateSummary | null>> | null | undefined;
  /** the reference-cohort comparison loaded by its own section; adds z-scores when it has them */
  reference?: ReferenceComparisonResponse | null;
}

/** The three numbers shown per class: the reference model's key prefix, the result field, how to print it. */
export const MICROSTATE_METRICS = [
  { family: 'msdur', field: 'duration_ms', label: 'Duration', unit: 'ms', scale: 1, digits: 0 },
  { family: 'msocc', field: 'occurrence_hz', label: 'Occurrence', unit: 'per s', scale: 1, digits: 2 },
  { family: 'mscov', field: 'coverage', label: 'Coverage', unit: '%', scale: 100, digits: 0 },
] as const;

const isFit = (m: MicrostateSummary | null | undefined): m is MicrostateFit & { templates: string } => !!m && 'classes' in m;
const zText = (z: number) => `${z > 0 ? '+' : ''}${z.toFixed(1)}`;

function TemplateMaps() {
  const maps = useMemo(
    () =>
      MICROSTATE_TEMPLATES.maps.map((map) => {
        const peak = Math.max(...map.map(Math.abs)) || 1;
        return Object.fromEntries(MICROSTATE_CHANNELS.map((ch, i) => [ch, map[i] / peak]));
      }),
    []
  );
  return (
    <div className="flex flex-wrap justify-center gap-6 mb-2">
      {MICROSTATE_TEMPLATES.classes.map((name, i) => (
        <div key={name} style={{ width: 150 }}>
          <Topomap
            values={maps[i]}
            scale={{ vmin: -1, vmax: 1 }}
            colormap={coolwarm}
            label={`Map ${name}`}
            sublabel={MICROSTATE_TEMPLATE_NOTES[name] ?? ''}
            ariaLabel={`Microstate map ${name}: ${MICROSTATE_TEMPLATE_NOTES[name] ?? ''}`}
            maxSize={140}
          />
        </div>
      ))}
    </div>
  );
}

function ConditionTable({ condition, fit, features }: { condition: Condition; fit: MicrostateFit; features: Record<string, ComparedFeature> | undefined }) {
  const compared = MICROSTATE_TEMPLATES.classes.some((name) => features?.[`msdur.${name}`]);
  return (
    <div className="overflow-x-auto border border-gray-200 rounded-sm">
      <table className="min-w-full divide-y divide-gray-200 text-sm">
        <caption className="px-3 py-2 text-left text-sm font-semibold text-gray-900">
          {CONDITION_LABELS[condition]}
          <span className="ml-2 font-normal text-xs text-gray-700">
            {Math.round(fit.seconds)} s analysed, the four maps explain {Math.round(fit.gev_total * 100)}% of the variance
          </span>
        </caption>
        <thead className="bg-gray-50">
          <tr>
            <th scope="col" className="px-3 py-2 text-left text-xs font-medium text-gray-700 uppercase">Map</th>
            {MICROSTATE_METRICS.map((m) => (
              <th key={m.family} scope="col" className="px-3 py-2 text-center text-xs font-medium text-gray-700 uppercase">
                {m.label} ({m.unit}){compared ? ', z' : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="bg-white divide-y divide-gray-200">
          {MICROSTATE_TEMPLATES.classes.map((name) => {
            const stats = fit.classes[name];
            if (!stats) return null;
            return (
              <tr key={name} className="hover:bg-gray-50">
                <th scope="row" className="px-3 py-1.5 text-left text-xs font-medium text-gray-900">{name}</th>
                {MICROSTATE_METRICS.map((m) => {
                  const f = features?.[`${m.family}.${name}`];
                  const value = (stats[m.field] * m.scale).toFixed(m.digits);
                  return (
                    <td
                      key={m.family}
                      className="px-3 py-1.5 text-xs text-gray-900 text-center font-mono"
                      title={f ? `Cohort median ${(f[3] * m.scale).toFixed(m.digits)}, 5th to 95th percentile ${(f[2] * m.scale).toFixed(m.digits)} to ${(f[4] * m.scale).toFixed(m.digits)} ${m.unit}` : undefined}
                    >
                      {value}
                      {f && <span className={`ml-2 ${Math.abs(f[1]) >= 2 ? 'font-bold' : 'text-gray-600'}`}>{zText(f[1])}</span>}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {fit.seconds < MICROSTATE_SHORT_SECONDS && (
        <p className="px-3 py-2 text-xs text-amber-800 border-t border-gray-200">
          Only {Math.round(fit.seconds)} s of clean data went into these numbers; with less than {MICROSTATE_SHORT_SECONDS} s they move
          more from one recording to the next.
        </p>
      )}
    </div>
  );
}

/**
 * Microstate maps and, per condition, how long each holds, how often it appears and how much of
 * the time it covers, with z-scores against the reference cohort when that comparison is loaded.
 */
export default function MicrostatesSection({ microstates, reference }: MicrostatesSectionProps) {
  const present = CONDITIONS.filter((c) => microstates?.[c]);
  if (present.length === 0) {
    return <p className="text-sm text-gray-600">No microstate data. Re-analyze the recording to compute it.</p>;
  }
  const fitted = present.filter((c) => isFit(microstates![c]));
  const anyZ = fitted.some((c) => reference?.conditions?.[c]?.features?.['msdur.A']);
  return (
    <div>
      <TemplateMaps />
      <p className="text-xs text-gray-700 text-center mb-4">Red and blue are opposite polarity; a map and its mirror in polarity count as the same state.</p>
      {fitted.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {fitted.map((c) => (
            <ConditionTable key={c} condition={c} fit={microstates![c] as MicrostateFit} features={reference?.conditions?.[c]?.features} />
          ))}
        </div>
      )}
      {present
        .filter((c) => !isFit(microstates![c]))
        .map((c) => (
          <p key={c} className="mt-3 text-sm text-gray-700">
            {CONDITION_LABELS[c]}: {(microstates![c] as { unavailable: string }).unavailable}
          </p>
        ))}
      {fitted.length > 0 && (
        <p className="mt-3 text-xs text-gray-700">
          {anyZ
            ? `z-scores compare with healthy adults of age ${reference?.age} in the reference cohort; hover a value for the cohort's range. `
            : reference?.available
              ? 'Set the age in the Reference Cohort Comparison section to add z-scores. '
              : ''}
          These numbers describe the recording and vary with alertness from one session to the next. Differences reported in
          research are averages across groups of people; they do not identify a condition in one person.
        </p>
      )}
    </div>
  );
}
