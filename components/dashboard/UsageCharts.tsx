'use client';

import type { DashboardSummary } from '@/lib/dashboard-summary';

// The three charts under the dashboard's usage figures: how the files' analyses stand, uploads by
// month, and the channel counts recorded. Plain HTML marks coloured by the --viz-* variables in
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
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <StatusChart totals={totals} />
      <UploadsChart totals={totals} />
      <ChannelsChart totals={totals} />
    </div>
  );
}
