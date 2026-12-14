'use client';

import { useMemo, useState } from 'react';
import { BAND_NAMES, BANDS, type BandName, type BandPower, type Condition, type PsdData } from '@/lib/analysis-results';
import { HZ_BINS, binChannels, binValues } from '@/lib/psd-bins';
import SegmentedToggle from './SegmentedToggle';
import type { Scale } from './topo';
import Topomap from './Topomap';
import { CANVAS_SIZE, LEGEND_GRADIENT_CSS, fmtAbs, fmtRel, qeegDiscrete } from './topoRender';
import {
  BAND_LABELS,
  CONDITIONS,
  CONDITION_LABELS,
  bandValues,
  computeBandScales,
  minMaxScale,
  type PowerMode,
} from './data';

export interface TopomapGridProps {
  bandPower: Partial<Record<Condition, BandPower | null>> | null | undefined;
  /** Controlled absolute/relative mode (e.g. shared across both sides of a comparison). */
  mode?: PowerMode;
  onModeChange?: (mode: PowerMode) => void;
  /** Per-band scales to use instead of pooling this analysis's EO/EC (comparison view). */
  scales?: Partial<Record<BandName, Scale>>;
  /** Hide the mode toggle (when the parent renders a shared one). */
  hideToggle?: boolean;
  /** At most two band cards per row (for half-width placement, e.g. comparison columns). */
  compact?: boolean;
  /** Per-channel PSD. When given, the maps can also be shown in 1 Hz bins from 1 to 45 Hz. */
  psd?: Partial<Record<Condition, PsdData | null>> | null;
}

export type Resolution = 'bands' | 'hz';

interface MapLegendSpec {
  format: (v: number) => string;
  unit?: string;
}

/**
 * One map card per 1 Hz bin, EO and EC side by side. Each bin is on its own scale shared by its
 * conditions (min/max) unless one fixed scale is given.
 */
export function HzMapCards({
  conditions,
  valuesOf,
  scale: fixedScale,
  legend,
  what,
}: {
  conditions: Condition[];
  /** channel -> value of bin index `bin` (into HZ_BINS) */
  valuesOf: (bin: number, c: Condition) => Record<string, number>;
  scale?: Scale;
  legend: MapLegendSpec;
  /** what a map shows, for its accessible name: "absolute power" */
  what: string;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {HZ_BINS.map((hz, bin) => {
        const values = Object.fromEntries(conditions.map((c) => [c, valuesOf(bin, c)]));
        const scale = fixedScale ?? minMaxScale(conditions.flatMap((c) => Object.values(values[c])));
        // The last bin holds 45 Hz itself, the analysis ceiling
        const range = bin === HZ_BINS.length - 1 ? `${hz} Hz` : `${hz}–${hz + 1} Hz`;
        return (
          <figure key={hz} className="border border-gray-200 rounded-lg p-2">
            <figcaption className="text-center text-xs font-semibold mb-1">
              {range}
            </figcaption>
            <div className={`grid gap-2 ${conditions.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {conditions.map((c) => (
                <Topomap
                  key={c}
                  values={values[c]}
                  scale={scale}
                  colormap={qeegDiscrete}
                  label={c.toUpperCase()}
                  legend={{ ...legend, gradient: LEGEND_GRADIENT_CSS }}
                  ariaLabel={`${range} ${what}, ${CONDITION_LABELS[c]}`}
                  maxSize={HZ_MAP_SIZE}
                />
              ))}
            </div>
          </figure>
        );
      })}
    </div>
  );
}

/** One card per band with EO and EC side by side on that band's scale. */
export function BandMapCards({
  conditions,
  valuesOf,
  scaleOf,
  legend,
  what,
  compact = false,
  hidden = false,
}: {
  conditions: Condition[];
  valuesOf: (band: BandName, c: Condition) => Record<string, number>;
  scaleOf: (band: BandName) => Scale | null;
  legend: MapLegendSpec;
  /** what a map shows, for its accessible name: "absolute power" */
  what: string;
  /** At most two band cards per row. */
  compact?: boolean;
  hidden?: boolean;
}) {
  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${compact ? '' : 'xl:grid-cols-4'} ${hidden ? 'hidden' : ''}`}>
      {BAND_NAMES.map((band) => {
        const [lo, hi] = BANDS[band];
        return (
          <figure key={band} className="border border-gray-200 rounded-lg p-3">
            <figcaption className="flex flex-col items-center mb-1">
              <span className="text-xs font-semibold">{BAND_LABELS[band]}</span>
              <span style={{ fontSize: 9, color: '#888', minHeight: 12 }}>
                {lo}–{hi} Hz
              </span>
            </figcaption>
            <div className={`grid gap-3 ${conditions.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {conditions.map((c) => (
                <Topomap
                  key={c}
                  values={valuesOf(band, c)}
                  scale={scaleOf(band)}
                  colormap={qeegDiscrete}
                  label={c.toUpperCase()}
                  legend={{ ...legend, gradient: LEGEND_GRADIENT_CSS }}
                  ariaLabel={`${BAND_LABELS[band]} ${what}, ${CONDITION_LABELS[c]}`}
                  maxSize={CANVAS_SIZE}
                />
              ))}
            </div>
          </figure>
        );
      })}
    </div>
  );
}

const HZ_MAP_SIZE = 110;

export function PowerModeToggle({
  mode,
  onChange,
}: {
  mode: PowerMode;
  onChange: (mode: PowerMode) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Band power scale" className="inline-flex rounded-lg border border-gray-300 overflow-hidden text-sm">
      {(['absolute', 'relative'] as const).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          onClick={() => onChange(m)}
          className={`px-3 py-1.5 font-medium transition-colors ${
            mode === m ? 'bg-neuro-primary text-white' : 'bg-white text-gray-800 hover:bg-gray-50'
          }`}
        >
          {m === 'absolute' ? 'Absolute (µV²)' : 'Relative (%)'}
        </button>
      ))}
    </div>
  );
}

/** The options above a set of band maps: frequency bands or 1 Hz bins, absolute or relative power. */
export function MapOptions({
  resolution,
  onResolutionChange,
  showResolution,
  mode,
  onModeChange,
}: {
  resolution: Resolution;
  onResolutionChange: (r: Resolution) => void;
  /** false when there is no spectrum to draw 1 Hz bins from */
  showResolution: boolean;
  mode: PowerMode;
  onModeChange: (mode: PowerMode) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-4 mb-2">
      {showResolution && (
        <SegmentedToggle
          label="Frequency resolution"
          value={resolution}
          options={[
            ['bands', 'Frequency bands'],
            ['hz', '1 Hz bins'],
          ]}
          onChange={onResolutionChange}
        />
      )}
      <PowerModeToggle mode={mode} onChange={onModeChange} />
    </div>
  );
}

/** DivergenceWebapp's master band-power colour legend. */
export function MasterLegend({ title, note }: { title: string; note: string }) {
  return (
    <div className="flex flex-col items-center">
      <span className="text-sm font-semibold">{title}</span>
      <div
        aria-hidden="true"
        style={{ width: 240, height: 14, marginTop: 6, borderRadius: 2, background: LEGEND_GRADIENT_CSS, border: '1px solid #bbb' }}
      />
      <span className="text-xs" style={{ color: '#888', marginTop: 4 }}>
        {note}
      </span>
    </div>
  );
}

/**
 * Band power maps drawn as DivergenceWebapp's band-power topomaps (discrete QEEG bands, min/max
 * legend under each map): one card per band with EO and EC side by side on a shared scale (min/max
 * pooled across conditions, or across both analyses in a comparison).
 */
export default function TopomapGrid({
  bandPower,
  mode: controlledMode,
  onModeChange,
  scales: scaleOverride,
  hideToggle = false,
  compact = false,
  psd,
}: TopomapGridProps) {
  const [resolution, setResolution] = useState<Resolution>('bands');
  const [localMode, setLocalMode] = useState<PowerMode>('absolute');
  const mode = controlledMode ?? localMode;
  const setMode = (m: PowerMode) => {
    setLocalMode(m);
    onModeChange?.(m);
  };

  const conditions = CONDITIONS.filter((c) => bandPower?.[c]);
  const hzConditions = CONDITIONS.filter((c) => psd?.[c]);
  const showHz = resolution === 'hz' && hzConditions.length > 0;
  const values = useMemo(() => {
    const out: Partial<Record<BandName, Partial<Record<Condition, Record<string, number>>>>> = {};
    for (const band of BAND_NAMES) {
      out[band] = {};
      for (const c of CONDITIONS) out[band]![c] = bandValues(bandPower?.[c], band, mode);
    }
    return out;
  }, [bandPower, mode]);
  const ownScales = useMemo(
    () => computeBandScales(CONDITIONS.map((c) => bandPower?.[c]), mode),
    [bandPower, mode]
  );
  const scales = scaleOverride ?? ownScales;
  const binned = useMemo(() => {
    const out: Partial<Record<Condition, Record<string, (number | null)[]>>> = {};
    if (showHz) for (const c of CONDITIONS) if (psd?.[c]) out[c] = binChannels(psd[c]!);
    return out;
  }, [psd, showHz]);

  if (conditions.length === 0) {
    return <p className="text-sm text-gray-600">No band power data available.</p>;
  }

  const legend = { format: mode === 'absolute' ? fmtAbs : fmtRel, unit: mode === 'absolute' ? ' µV²' : '' }; // relative already carries % via fmtRel

  return (
    <div>
      {!hideToggle && (
        <MapOptions
          resolution={resolution}
          onResolutionChange={setResolution}
          showResolution={hzConditions.length > 0}
          mode={mode}
          onModeChange={setMode}
        />
      )}
      <div className="mb-4">
        <MasterLegend
          title={`Color Legend (${mode === 'absolute' ? 'µV²' : '% of total'})`}
          note={`(each ${showHz ? 'bin' : 'band'} scaled to its own min/max, shared across conditions)`}
        />
      </div>
      {showHz && (
        <HzMapCards
          conditions={hzConditions}
          valuesOf={(bin, c) => (binned[c] ? binValues(binned[c]!, bin, mode) : {})}
          legend={legend}
          what={`${mode} power`}
        />
      )}
      <BandMapCards
        conditions={conditions}
        valuesOf={(band, c) => values[band]?.[c] ?? {}}
        scaleOf={(band) => scales[band] ?? null}
        legend={legend}
        what={`${mode} power`}
        compact={compact}
        hidden={showHz}
      />
    </div>
  );
}
