'use client';

import { useCallback, useMemo, useRef } from 'react';

interface EEGOverviewStripProps {
  totalDuration: number;
  windowStart: number;
  windowDuration: number;
  onSeek: (newStart: number) => void;
  /** fraction of the signal denoising removed, one value per `epochSec` from the recording start */
  noise?: { epochSec: number; values: number[] } | null;
  /** stretches the analysis rejected, seconds */
  rejected?: { start: number; end: number }[];
}

const W = 1000;
const H = 36;

/**
 * The whole recording in one strip under the traces: how much denoising removed over time, where
 * epochs were rejected, and where the window is. Click or drag to move the window there.
 */
export default function EEGOverviewStrip({
  totalDuration,
  windowStart,
  windowDuration,
  onSeek,
  noise,
  rejected,
}: EEGOverviewStripProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);

  const area = useMemo(() => {
    if (!noise || noise.values.length === 0 || totalDuration <= 0) return null;
    // ENOVA can exceed 1 on very noisy seconds; the strip tops out at 1
    const y = (v: number) => H - Math.min(1, Math.max(0, v)) * H;
    const x = (i: number) => Math.min(W, ((i * noise.epochSec) / totalDuration) * W);
    let d = `M0,${H}`;
    noise.values.forEach((v, i) => {
      d += ` L${x(i).toFixed(1)},${y(v).toFixed(1)} L${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`;
    });
    return `${d} L${x(noise.values.length).toFixed(1)},${H} Z`;
  }, [noise, totalDuration]);

  const seek = useCallback(
    (clientX: number) => {
      const el = ref.current;
      if (!el || totalDuration <= 0) return;
      const rect = el.getBoundingClientRect();
      const t = ((clientX - rect.left) / Math.max(1, rect.width)) * totalDuration;
      onSeek(Math.min(Math.max(0, totalDuration - windowDuration), Math.max(0, t - windowDuration / 2)));
    },
    [onSeek, totalDuration, windowDuration]
  );

  if (totalDuration <= 0) return null;
  const pct = (t: number) => `${Math.min(100, Math.max(0, (t / totalDuration) * 100))}%`;
  const step = Math.max(1, windowDuration / 2);

  return (
    <div className="flex items-center gap-2">
      <span className="w-[60px] shrink-0 text-right text-[10px] leading-tight text-gray-600">
        {area ? 'Noise removed' : 'Recording'}
      </span>
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label="Position in the recording"
        aria-valuemin={0}
        aria-valuemax={Math.round(Math.max(0, totalDuration - windowDuration))}
        aria-valuenow={Math.round(windowStart)}
        aria-valuetext={`${windowStart.toFixed(1)} to ${(windowStart + windowDuration).toFixed(1)} seconds`}
        className="relative h-9 flex-1 cursor-pointer overflow-hidden rounded-sm border border-gray-300 bg-gray-50 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-neuro-primary"
        onMouseDown={(e) => {
          dragging.current = true;
          seek(e.clientX);
        }}
        onMouseMove={(e) => {
          if (dragging.current) seek(e.clientX);
        }}
        onMouseUp={() => (dragging.current = false)}
        onMouseLeave={() => (dragging.current = false)}
        onKeyDown={(e) => {
          // the strip has its own arrow keys; keep them from also scrolling the traces
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopPropagation();
            const max = Math.max(0, totalDuration - windowDuration);
            onSeek(Math.min(max, Math.max(0, windowStart + (e.key === 'ArrowLeft' ? -step : step))));
          }
        }}
      >
        {area && (
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
            <path d={area} fill="rgba(220, 38, 38, 0.45)" />
          </svg>
        )}
        {rejected?.map((r, i) => (
          <span
            key={i}
            aria-hidden="true"
            className="absolute bottom-0 h-1.5 bg-red-600"
            style={{ left: pct(r.start), width: `max(1px, ${((r.end - r.start) / totalDuration) * 100}%)` }}
          />
        ))}
        <span
          aria-hidden="true"
          className="absolute inset-y-0 border-x-2 border-neuro-primary bg-neuro-primary/15"
          style={{ left: pct(windowStart), width: `max(3px, ${(windowDuration / totalDuration) * 100}%)` }}
        />
      </div>
    </div>
  );
}
