'use client';

import { useState } from 'react';
import { REJECTION_LABELS, REJECTION_STEP, smoothPath, type DashboardSummary } from '@/lib/dashboard-summary';

// The charts under the dashboard's usage figures: how the files' analyses stand, how noisy the
// source files were, uploads by month, and the channel counts recorded. Plain HTML marks coloured by the --viz-* variables in
// globals.css, so they follow the light and dark themes. Every mark names its value on hover and
// keyboard focus, and each chart lists its numbers in text as well.

type Totals = DashboardSummary['totals'];

const CARD = 'rounded-lg border border-gray-200 bg-white p-5';
const TITLE = 'text-sm font-semibold text-neuro-dark';
const NOTE = 'text-xs text-gray-600';

/** A value shown above a mark while it is hovered or focused. */
function Tip({ children }: { children: React.ReactNode }) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-neuro-dark px-2 py-1 text-xs font-medium text-white shadow-lg group-hover:block group-focus-visible:block"
    >
      {children}
    </span>
  );
}

const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '0%');

// Order keeps red and green apart, which colour-blind readers cannot separate side by side
const STATUSES = [
  { key: 'analyzed', label: 'Analyzed', mark: '✓', color: 'var(--viz-good)' },
  { key: 'inProgress', label: 'In progress', mark: '…', color: 'var(--viz-progress)' },
  { key: 'notAnalyzed', label: 'Not analyzed', mark: '○', color: 'var(--viz-neutral)' },
  { key: 'failed', label: 'Failed', mark: '✕', color: 'var(--viz-critical)' },
] as const;

function StatusChart({ totals }: { totals: Totals }) {
  const parts = STATUSES.map((s) => ({ ...s, value: totals[s.key] }));
  return (
    <section className={CARD} aria-labelledby="usage-status-title">
      <h4 id="usage-status-title" className={TITLE}>Analysis status</h4>
      <p className={NOTE}>Each file under its latest analysis</p>
      <div className="mt-4 flex h-2 gap-0.5" aria-hidden="true">
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <div key={p.key} className="h-full min-w-1 rounded-full" style={{ flexGrow: p.value, flexBasis: 0, backgroundColor: p.color }} />
          ))}
      </div>
      <ul className="mt-4 space-y-2">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-2 text-sm text-gray-800">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: p.color }} aria-hidden="true" />
            <span aria-hidden="true" className="w-3 text-center text-xs text-gray-600">{p.mark}</span>
            <span>{p.label}</span>
            <span className="ml-auto font-semibold tabular-nums">{p.value.toLocaleString()}</span>
            <span className="w-10 text-right tabular-nums text-gray-600">{percent(p.value, totals.sessions)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Rejection bands in REJECTION_LABELS order. Over 30% is where an analysis counts as low confidence.
const QUALITY_BANDS = [
  { tag: 'Clean', color: 'var(--viz-bar)', mark: '' },
  { tag: 'Good', color: 'var(--viz-bar)', mark: '' },
  { tag: 'Fair', color: 'var(--viz-bar)', mark: '' },
  { tag: 'Noisy', color: 'var(--viz-warning)', mark: '!' },
  { tag: 'Low confidence', color: 'var(--viz-critical)', mark: '✕' },
] as const;

// Plot geometry, in SVG user units (the drawing scales with the card's width)
const W = 600;
const H = 230;
const PLOT = { left: 44, right: 12, top: 26, bottom: 34 };
const PLOT_W = W - PLOT.left - PLOT.right;
const PLOT_H = H - PLOT.top - PLOT.bottom;

/** A round number at or above `value` for the top of the share axis. */
function niceCeil(value: number): number {
  for (const step of [5, 10, 20, 25, 40, 50, 60, 80, 100]) if (value <= step) return step;
  return 100;
}

function QualityChart({ totals }: { totals: Totals }) {
  const { bands, assessed, median, histogram } = totals.quality;
  const [active, setActive] = useState<number | null>(null);
  const noisy = bands[3] + bands[4];

  // The axis runs to the last occupied step, and at least to 40% so the 30% line is always in view
  const lastUsed = histogram.reduce((last, files, i) => (files > 0 ? i : last), 0);
  const steps = Math.min(histogram.length, Math.max(40 / REJECTION_STEP, lastUsed + 2));
  const xMax = steps * REJECTION_STEP;
  const shares = histogram.slice(0, steps).map((files) => (assessed > 0 ? (files / assessed) * 100 : 0));
  const yMax = niceCeil(Math.max(...shares, 1));
  const x = (rejected: number) => PLOT.left + (rejected / xMax) * PLOT_W;
  const y = (share: number) => PLOT.top + PLOT_H - (share / yMax) * PLOT_H;

  // One point per step, at its middle, with the curve held to the baseline at both ends
  const points: Array<[number, number]> = [
    [x(0), y(shares[0])],
    ...shares.map((share, i): [number, number] => [x((i + 0.5) * REJECTION_STEP), y(share)]),
    [x(xMax), y(0)],
  ];
  const curve = smoothPath(points);
  const baseline = y(0);
  const stepLabel = (i: number) => `${i * REJECTION_STEP}–${(i + 1) * REJECTION_STEP}%`;

  return (
    <section className={CARD} aria-labelledby="usage-quality-title">
      <div className="flex items-baseline justify-between gap-3">
        <h4 id="usage-quality-title" className={TITLE}>Signal quality</h4>
        {median !== null && <span className={`${NOTE} tabular-nums`}>Median {median.toFixed(1)}% rejected</span>}
      </div>
      <p className={NOTE}>How much of each analyzed file was rejected as artifact</p>
      {assessed === 0 ? (
        <p className="mt-4 text-sm text-gray-600">No analyzed files yet</p>
      ) : (
        <>
          <div className="relative mt-3">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="block w-full"
              role="img"
              aria-label={`Distribution of analyzed files by percent of the recording rejected. ${REJECTION_LABELS.map((label, i) => `${label}: ${bands[i]} files`).join('; ')}.`}
              onMouseLeave={() => setActive(null)}
            >
              {/* Zones: 20-30% noisy, 30% and up low confidence */}
              <rect x={x(20)} y={PLOT.top} width={x(30) - x(20)} height={PLOT_H} fill="var(--viz-warning)" opacity={0.12} />
              <rect x={x(30)} y={PLOT.top} width={x(xMax) - x(30)} height={PLOT_H} fill="var(--viz-critical)" opacity={0.12} />
              <text x={x(25)} y={PLOT.top - 8} textAnchor="middle" fontSize={11} fill="var(--viz-text)">! Noisy</text>
              <text x={(x(30) + x(xMax)) / 2} y={PLOT.top - 8} textAnchor="middle" fontSize={11} fill="var(--viz-text)">✕ Low confidence</text>

              {/* Share axis: three recessive lines */}
              {[0, yMax / 2, yMax].map((tick) => (
                <g key={tick}>
                  <line x1={PLOT.left} x2={W - PLOT.right} y1={y(tick)} y2={y(tick)} stroke="var(--viz-axis)" strokeWidth={1} opacity={tick === 0 ? 1 : 0.5} />
                  <text x={PLOT.left - 6} y={y(tick) + 4} textAnchor="end" fontSize={11} fill="var(--viz-text)">{tick}%</text>
                </g>
              ))}
              {Array.from({ length: Math.floor(xMax / 10) + 1 }, (_, i) => i * 10).map((tick) => (
                <text key={tick} x={x(tick)} y={baseline + 16} textAnchor="middle" fontSize={11} fill="var(--viz-text)">{tick}%</text>
              ))}
              <text x={PLOT.left + PLOT_W / 2} y={H - 2} textAnchor="middle" fontSize={11} fill="var(--viz-text)">Share of the recording rejected</text>

              <path d={`${curve} L${x(xMax)},${baseline} L${x(0)},${baseline} Z`} fill="var(--viz-bar)" opacity={0.18} />
              <path d={curve} fill="none" stroke="var(--viz-bar)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

              {median !== null && median <= xMax && (
                <g>
                  <line x1={x(median)} x2={x(median)} y1={PLOT.top} y2={baseline} stroke="var(--viz-text)" strokeWidth={1} strokeDasharray="3 3" />
                  <text x={x(median) + 4} y={PLOT.top + 10} fontSize={11} fill="var(--viz-text)">Median</text>
                </g>
              )}

              {active !== null && (
                <g pointerEvents="none">
                  <line x1={points[active + 1][0]} x2={points[active + 1][0]} y1={PLOT.top} y2={baseline} stroke="var(--viz-text)" strokeWidth={1} opacity={0.5} />
                  <circle cx={points[active + 1][0]} cy={points[active + 1][1]} r={5} fill="var(--viz-bar)" stroke="var(--viz-surface)" strokeWidth={2} />
                </g>
              )}
              {/* One hover and focus target per step, the full height of the plot */}
              {shares.map((share, i) => (
                <rect
                  key={i}
                  x={x(i * REJECTION_STEP)}
                  y={PLOT.top}
                  width={PLOT_W / steps}
                  height={PLOT_H}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${stepLabel(i)} rejected: ${histogram[i]} file${histogram[i] === 1 ? '' : 's'}, ${Math.round(share)}% of analyzed files`}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  style={{ outline: 'none' }}
                />
              ))}
            </svg>
            {active !== null && (
              <div
                role="tooltip"
                className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-neuro-dark px-2 py-1 text-xs font-medium text-white shadow-lg"
                style={{ left: `${(points[active + 1][0] / W) * 100}%`, top: `calc(${(points[active + 1][1] / H) * 100}% - 10px)` }}
              >
                {stepLabel(active)} rejected: {histogram[active].toLocaleString()} file{histogram[active] === 1 ? '' : 's'} ({Math.round(shares[active])}%)
              </div>
            )}
          </div>

          {/* The same files in the five quality bands */}
          <ul className="mt-3 grid grid-cols-5 gap-2">
            {bands.map((files, i) => (
              <li key={REJECTION_LABELS[i]} className="border-t-2 pt-1.5" style={{ borderColor: QUALITY_BANDS[i].color }}>
                <div className="text-xs text-gray-600">{REJECTION_LABELS[i]}</div>
                <div className="text-sm font-semibold tabular-nums text-gray-800">
                  {files.toLocaleString()} <span className="font-normal text-gray-600">{percent(files, assessed)}</span>
                </div>
                <div className="hidden text-[11px] text-gray-600 sm:block">
                  {QUALITY_BANDS[i].mark && <span aria-hidden="true">{QUALITY_BANDS[i].mark} </span>}
                  {QUALITY_BANDS[i].tag}
                </div>
              </li>
            ))}
          </ul>
          <p className={`mt-3 ${NOTE}`}>
            {noisy === 0
              ? 'No file lost 20% or more of its recording.'
              : `${noisy.toLocaleString()} of ${assessed.toLocaleString()} files (${percent(noisy, assessed)}) lost 20% or more: check electrode contact and movement at the source.`}
          </p>
        </>
      )}
    </section>
  );
}

function monthName(month: string, long = false): string {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, 1));
  return long
    ? date.toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
    : date.toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' });
}

function UploadsChart({ totals }: { totals: Totals }) {
  const months = totals.uploadsByMonth;
  const max = Math.max(1, ...months.map((m) => m.files));
  const total = months.reduce((n, m) => n + m.files, 0);
  const peak = months.reduce((best, m) => (m.files > best.files ? m : best), months[0]);
  return (
    <section className={CARD} aria-labelledby="usage-uploads-title">
      <div className="flex items-baseline justify-between gap-3">
        <h4 id="usage-uploads-title" className={TITLE}>Files uploaded</h4>
        <span className={`${NOTE} tabular-nums`}>{total.toLocaleString()} in the last 12 months</span>
      </div>
      <p className={NOTE}>By month</p>
      <ol className="mt-4 flex h-28 items-end gap-0.5 border-b" style={{ borderColor: 'var(--viz-axis)' }}>
        {months.map((m) => (
          <li
            key={m.month}
            tabIndex={0}
            aria-label={`${monthName(m.month, true)}: ${m.files} file${m.files === 1 ? '' : 's'}`}
            className="group relative flex h-full flex-1 items-end justify-center rounded-t-sm outline-hidden hover:bg-gray-100 focus-visible:bg-gray-100"
          >
            <Tip>
              {monthName(m.month, true)}: {m.files.toLocaleString()}
            </Tip>
            {m.files > 0 && m.month === peak.month && (
              <span className="absolute text-[11px] font-medium tabular-nums text-gray-700" style={{ bottom: `calc(${(m.files / max) * 82}% + 4px)` }}>
                {m.files.toLocaleString()}
              </span>
            )}
            {m.files > 0 && (
              <span
                className="block w-full max-w-6 rounded-t-sm"
                style={{ height: `max(3px, ${(m.files / max) * 82}%)`, backgroundColor: 'var(--viz-bar)' }}
              />
            )}
          </li>
        ))}
      </ol>
      <div className="mt-1 flex gap-0.5" aria-hidden="true">
        {months.map((m, i) => (
          <span key={m.month} className="flex-1 text-center text-[11px] text-gray-600">
            {/* Every other month, always including the current one */}
            {(months.length - 1 - i) % 2 === 0 ? monthName(m.month) : ''}
          </span>
        ))}
      </div>
    </section>
  );
}

const MAX_CHANNEL_ROWS = 6;

function ChannelsChart({ totals }: { totals: Totals }) {
  const all = Object.entries(totals.channels)
    .map(([channels, files]) => ({ label: `${channels} ch`, files }))
    .sort((a, b) => b.files - a.files);
  const rows = all.length > MAX_CHANNEL_ROWS ? all.slice(0, MAX_CHANNEL_ROWS - 1) : all;
  const rest = all.slice(rows.length);
  if (rest.length > 0) {
    rows.push({ label: `Other (${rest.length})`, files: rest.reduce((n, r) => n + r.files, 0) });
  }
  const max = Math.max(1, ...rows.map((r) => r.files));
  return (
    <section className={CARD} aria-labelledby="usage-channels-title">
      <h4 id="usage-channels-title" className={TITLE}>Channel counts</h4>
      <p className={NOTE}>Files by number of channels recorded</p>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-gray-600">No files yet</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {rows.map((r) => (
            <li
              key={r.label}
              tabIndex={0}
              aria-label={`${r.label}: ${r.files} file${r.files === 1 ? '' : 's'}, ${percent(r.files, totals.sessions)}`}
              className="group relative flex items-center gap-2 rounded-sm text-sm outline-hidden hover:bg-gray-100 focus-visible:bg-gray-100"
            >
              <Tip>
                {r.label}: {r.files.toLocaleString()} file{r.files === 1 ? '' : 's'} ({percent(r.files, totals.sessions)})
              </Tip>
              <span className="w-20 shrink-0 truncate text-gray-800">{r.label}</span>
              <span className="flex h-3 flex-1 items-center">
                <span
                  className="block h-full rounded-r-sm"
                  style={{ width: `max(3px, ${(r.files / max) * 100}%)`, backgroundColor: 'var(--viz-bar)' }}
                />
              </span>
              <span className="w-9 shrink-0 text-right font-semibold tabular-nums text-gray-800">{r.files.toLocaleString()}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function UsageCharts({ totals }: { totals: Totals }) {
  return (
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <StatusChart totals={totals} />
      <QualityChart totals={totals} />
      <UploadsChart totals={totals} />
      <ChannelsChart totals={totals} />
    </div>
  );
}
