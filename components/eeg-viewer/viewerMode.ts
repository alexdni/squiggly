// EEG Viewer mode: the full-window workspace. Pure helpers for its views, keys and stepping, so
// they can be tested without the DOM.

/** What the traces show. `overlay`, `denoised` and `noise` need the cleaned recording. */
export type ViewerView = 'overlay' | 'denoised' | 'noise' | 'original';

export const VIEWER_VIEWS: { view: ViewerView; label: string; key: string; title: string }[] = [
  { view: 'overlay', label: 'Overlay', key: '1', title: 'Denoised traces over the original (red)' },
  { view: 'denoised', label: 'Denoised', key: '2', title: 'Denoised traces only' },
  { view: 'noise', label: 'Noise', key: '3', title: 'What denoising removed: original minus denoised' },
  { view: 'original', label: 'Original', key: '4', title: 'The recording as uploaded, with the display filters' },
];

export const WINDOW_SECONDS = [5, 10, 15, 20, 30, 60] as const;
export const SENSITIVITY_RANGE = { min: 5, max: 1000 } as const;

/** Next sensitivity (µV per row half-height) one step up or down, on a ~15% ladder of round values. */
export function stepSensitivity(current: number, direction: 1 | -1): number {
  const raw = direction > 0 ? current * 1.15 : current / 1.15;
  // round to 1 µV under 20, to 5 µV above, and always move by at least one unit
  const unit = raw < 20 ? 1 : 5;
  let next = Math.round(raw / unit) * unit;
  if (next === current) next += direction * unit;
  return Math.min(SENSITIVITY_RANGE.max, Math.max(SENSITIVITY_RANGE.min, next));
}

/** Next window length in the fixed ladder; stays put at either end. */
export function stepWindow(current: number, direction: 1 | -1): number {
  const ladder = WINDOW_SECONDS as readonly number[];
  let i = ladder.indexOf(current);
  if (i < 0) i = ladder.findIndex((w) => w >= current);
  if (i < 0) i = ladder.length - 1;
  return ladder[Math.min(ladder.length - 1, Math.max(0, i + direction))];
}

export type ViewerKeyAction =
  | { type: 'exit' }
  | { type: 'view'; view: ViewerView }
  | { type: 'sensitivity'; direction: 1 | -1 }
  | { type: 'window'; direction: 1 | -1 }
  | { type: 'marker'; direction: 1 | -1 }
  | { type: 'channels' }
  | { type: 'help' };

/**
 * The viewer-mode action for a key press, or null. Time scrolling (arrows, Page Up/Down, Home,
 * End) is handled by keyPanSeconds. Keys typed into a form field never reach this.
 */
export function viewerKeyAction(key: string, mods: { ctrl?: boolean; alt?: boolean; meta?: boolean } = {}): ViewerKeyAction | null {
  if (mods.ctrl || mods.alt || mods.meta) return null;
  const view = VIEWER_VIEWS.find((v) => v.key === key);
  if (view) return { type: 'view', view: view.view };
  switch (key) {
    case 'Escape':
      return { type: 'exit' };
    case 'ArrowUp':
      return { type: 'sensitivity', direction: -1 }; // smaller µV per row = taller traces
    case 'ArrowDown':
      return { type: 'sensitivity', direction: 1 };
    case '+':
    case '=':
      return { type: 'window', direction: -1 };
    case '-':
    case '_':
      return { type: 'window', direction: 1 };
    case '[':
      return { type: 'marker', direction: -1 };
    case ']':
      return { type: 'marker', direction: 1 };
    case 'c':
    case 'C':
      return { type: 'channels' };
    case '?':
      return { type: 'help' };
    default:
      return null;
  }
}

/**
 * Start of the next (or previous) marked span relative to the window, or null when there is none.
 * "Next" is the first span starting after the left edge of the window; "previous" the last one
 * starting before it.
 */
export function adjacentMarker(spans: { start: number }[], windowStart: number, direction: 1 | -1): number | null {
  const eps = 1e-6;
  const starts = spans.map((s) => s.start).sort((a, b) => a - b);
  if (direction > 0) {
    const next = starts.find((s) => s > windowStart + eps);
    return next ?? null;
  }
  for (let i = starts.length - 1; i >= 0; i--) if (starts[i] < windowStart - eps) return starts[i];
  return null;
}

/** Where to put the window so a marker sits a little in from its left edge. */
export function windowStartFor(markerStart: number, windowSeconds: number, duration: number): number {
  const lead = Math.min(1, windowSeconds * 0.1);
  return Math.min(Math.max(0, duration - windowSeconds), Math.max(0, markerStart - lead));
}

/** Per-row noise: original minus denoised. Rows without an original stay empty (null). */
export function noiseRows(original: (number[] | null)[] | undefined, denoised: number[][]): (number[] | null)[] {
  return denoised.map((row, i) => {
    const o = original?.[i];
    if (!o || o.length !== row.length) return null;
    const out = new Array<number>(row.length);
    for (let j = 0; j < row.length; j++) out[j] = o[j] - row[j];
    return out;
  });
}

/** True when the key press is being typed into a field and must not trigger a shortcut. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as { tagName?: string; isContentEditable?: boolean } | null;
  if (!el || typeof el.tagName !== 'string') return false;
  return el.isContentEditable === true || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}
