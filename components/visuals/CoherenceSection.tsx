'use client';

import { useMemo, useState } from 'react';
import { CONNECTIVITY_BAND_NAMES, CONNECTIVITY_BANDS, type Condition, type Connectivity } from '@/lib/analysis-results';
import { CHANNELS_10_20 } from '@/lib/eeg-labels';
import { COHERENCE_FAMILIES, type ComparedFeature, type ReferenceComparisonResponse } from '@/lib/reference-comparison';
import ConnectivityHead, { ConnectivityGraph, ThresholdSlider } from './ConnectivityHead';
import { CONDITIONS, CONDITION_LABELS, type CoherenceMeasure } from './data';
import SegmentedToggle from './SegmentedToggle';
import { ColorLegend } from './Topomap';
import { coolwarm } from './topo';

const NOTES: Record<CoherenceMeasure, string> = {
  coherence:
    'Average reference: each channel minus the mean of all channels. Strong activity anywhere spreads to every pair, so distant pairs can read high.',
  coherence_linked_ears:
    "Linked ears: the recording's own reference. Every channel shares the ear signal, so activity at the ears raises coherence across pairs.",
  coherence_laplacian:
    'Laplacian: each channel minus the mean of its nearest 10-20 neighbours (Hjorth). Reference-free and mostly local, so volume conduction is reduced and values read lower. Interpolated channels are left out.',
};

/** Picks the reference. The note stays visible in exports, which leave the toggle out. */
export function CoherenceReference({
  value,
  onChange,
}: {
  value: CoherenceMeasure;
  onChange: (v: CoherenceMeasure) => void;
}) {
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center gap-3 mb-2" data-export-ignore>
        <span className="text-sm font-medium text-gray-900">Reference</span>
        <SegmentedToggle
          label="Coherence reference"
          value={value}
          options={[
            ['coherence', 'Average'],
            ['coherence_linked_ears', 'Linked ears'],
            ['coherence_laplacian', 'Laplacian'],
          ]}
          onChange={onChange}
        />
      </div>
      <p className="text-sm text-gray-600">{NOTES[value]}</p>
    </div>
  );
}

/** Edge colours clip here, as the z-score head maps. */
const Z_SCALE = { vmin: -3, vmax: 3 };
const DEFAULT_Z_THRESHOLD = 2;
const zText = (z: number) => `${z > 0 ? '+' : ''}${z.toFixed(1)}`;

const Z_FAMILY: Partial<Record<CoherenceMeasure, string>> = {
  coherence: COHERENCE_FAMILIES.average,
  coherence_laplacian: COHERENCE_FAMILIES.laplacian,
  coherence_linked_ears: COHERENCE_FAMILIES.linked_ears,
};

/** z-score of every channel pair in one band, as a matrix over the 10-20 channels; null without any. */
export function coherenceZMatrix(features: Record<string, ComparedFeature>, family: string, band: string) {
  const channels = [...CHANNELS_10_20];
  let found = false;
  const matrix = channels.map((a, i) =>
    channels.map((b, j) => {
      const f = i < j ? features[`${family}.${band}.${a}.${b}`] : i > j ? features[`${family}.${band}.${b}.${a}`] : undefined;
      if (f) found = true;
      return f ? f[1] : null;
    })
  );
  return found ? { matrix, channels } : null;
}

/**
 * Coherence against the reference cohort: head graphs of the pairs whose coherence lies beyond a
 * chosen number of standard deviations from the cohort's expected value at the subject's age.
 */
function CoherenceZ({ measure, reference }: { measure: CoherenceMeasure; reference: ReferenceComparisonResponse }) {
  const [threshold, setThreshold] = useState(DEFAULT_Z_THRESHOLD);
  const family = Z_FAMILY[measure];
  const byCondition = useMemo(
    () =>
      CONDITIONS.flatMap((c) => {
        const cond = reference.conditions[c];
        if (!cond || !family) return [];
        const bands = CONNECTIVITY_BAND_NAMES.map((band) => ({ band, z: coherenceZMatrix(cond.features, family, band) }));
        return [{ c, cond, bands, any: bands.some((b) => b.z) }];
      }),
    [reference, family]
  );

  if (!family || (measure === 'coherence_linked_ears' && reference.model?.reference !== 'linked_ears')) {
    return (
      <p className="text-sm text-gray-800">
        Linked-ears coherence is compared with the cohort when the analysis itself is on the linked-ears reference: it
        is then set against the linked-ears cohort. For this analysis, choose the average reference or the Laplacian
        to compare with the cohort.
      </p>
    );
  }
  if (reference.age === null || byCondition.length === 0) {
    return (
      <p className="text-sm text-gray-800">
        {reference.reason ?? 'There is no comparison with the reference cohort for this analysis.'} The age is set in the
        Reference Cohort Comparison section.
      </p>
    );
  }
  return (
    <div>
      <p className="text-sm text-gray-800 mb-3">
        Each line is a pair of electrodes whose coherence differs from healthy adults of the same age (
        {reference.age} years) by at least the chosen number of standard deviations: red above the cohort, blue below.
        Pairs with an interpolated channel are left out. With 171 pairs in each band, about 1 pair in 20 lies beyond 2
        standard deviations by chance. For research and education; it is not a diagnosis.
      </p>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
        <div data-export-ignore>
          <ThresholdSlider value={threshold} onChange={setThreshold} label="Show pairs beyond ± z" max={4} step={0.1} digits={1} />
        </div>
        <ColorLegend className="w-full max-w-56" scale={Z_SCALE} colormap={coolwarm} format={zText} label="z-score against the reference cohort" />
      </div>
      {byCondition.map(({ c, cond, bands, any }) => (
        <div key={c} className="mb-6 last:mb-0">
          <h3 className="text-base font-semibold text-gray-900 mb-2">
            {CONDITION_LABELS[c]}
            <span className="ml-2 text-sm font-normal text-gray-700">pairs beyond ±{threshold.toFixed(1)}</span>
          </h3>
          {cond.issue ? (
            <p className="text-sm text-gray-800">{cond.issue}</p>
          ) : !any ? (
            <p className="text-sm text-gray-800">
              No coherence z-scores for this condition. Analyses made before coherence on this reference was added need a
              re-analysis.
            </p>
          ) : (
            <>
              {cond.coherence_note && <p className="text-sm text-amber-800 mb-2">{cond.coherence_note}</p>}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {bands.map(({ band, z }) => {
                  const [lo, hi] = CONNECTIVITY_BANDS[band];
                  return (
                    <figure key={band} className="border border-gray-200 rounded-lg p-2">
                      <figcaption className="text-center text-sm mb-1">
                        <span className="font-semibold text-gray-900 capitalize">{band}</span>{' '}
                        <span className="text-xs text-gray-600">
                          {lo}–{hi} Hz
                        </span>
                      </figcaption>
                      <ConnectivityGraph
                        matrix={z}
                        threshold={threshold}
                        scale={Z_SCALE}
                        label={`${band} band coherence z-scores, ${CONDITION_LABELS[c]}`}
                        measure={measure}
                        signed
                        edgeTitle={(e) => {
                          const f = cond.features[`${family}.${band}.${e.a}.${e.b}`];
                          return `${e.a}–${e.b}: z ${zText(e.value)}${f ? `, coherence ${f[0].toFixed(2)} (cohort median ${f[3].toFixed(2)}, 5th to 95th percentile ${f[2].toFixed(2)} to ${f[4].toFixed(2)})` : ''}`;
                        }}
                      />
                    </figure>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

type Values = 'coherence' | 'z';

/**
 * Coherence head graphs for one analysis, with a reference choice and, when a reference cohort is
 * installed, a choice between the coherence itself and its z-score against the cohort.
 */
export default function CoherenceSection({
  connectivity,
  reference,
  initialValues = 'coherence',
  initialMeasure = 'coherence',
}: {
  connectivity: Partial<Record<Condition, Connectivity | null>> | null | undefined;
  /** the comparison with the reference cohort, once loaded; without it there is no z-score option */
  reference?: ReferenceComparisonResponse | null;
  /** what is shown first */
  initialValues?: Values;
  initialMeasure?: CoherenceMeasure;
}) {
  const [measure, setMeasure] = useState<CoherenceMeasure>(initialMeasure);
  const [values, setValues] = useState<Values>(initialValues);
  const canCompare = Boolean(reference?.available);
  return (
    <div>
      {canCompare && (
        <div className="flex flex-wrap items-center gap-3 mb-3" data-export-ignore>
          <span className="text-sm font-medium text-gray-900">Show</span>
          <SegmentedToggle<Values>
            label="Coherence values"
            value={values}
            options={[
              ['coherence', 'Coherence'],
              ['z', 'Z-score vs reference cohort'],
            ]}
            onChange={setValues}
          />
        </div>
      )}
      <CoherenceReference value={measure} onChange={setMeasure} />
      {canCompare && values === 'z' ? (
        <CoherenceZ measure={measure} reference={reference!} />
      ) : (
        // Remounted so the threshold returns to this reference's default
        <ConnectivityHead key={measure} connectivity={connectivity} measure={measure} />
      )}
    </div>
  );
}
