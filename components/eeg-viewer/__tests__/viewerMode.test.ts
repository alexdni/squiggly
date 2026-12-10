import { describe, expect, it } from 'vitest';
import {
  adjacentMarker,
  isTypingTarget,
  noiseRows,
  stepSensitivity,
  stepWindow,
  viewerKeyAction,
  VIEWER_VIEWS,
  windowStartFor,
} from '../viewerMode';

describe('viewerKeyAction', () => {
  it('maps 1-4 to the four views in toolbar order', () => {
    expect(VIEWER_VIEWS.map((v) => v.view)).toEqual(['overlay', 'denoised', 'noise', 'original']);
    expect(['1', '2', '3', '4'].map((k) => viewerKeyAction(k))).toEqual(
      VIEWER_VIEWS.map((v) => ({ type: 'view', view: v.view }))
    );
  });

  it('maps the other shortcuts and ignores everything else', () => {
    expect(viewerKeyAction('Escape')).toEqual({ type: 'exit' });
    expect(viewerKeyAction('ArrowUp')).toEqual({ type: 'sensitivity', direction: -1 });
    expect(viewerKeyAction('ArrowDown')).toEqual({ type: 'sensitivity', direction: 1 });
    expect(viewerKeyAction('+')).toEqual({ type: 'window', direction: -1 });
    expect(viewerKeyAction('-')).toEqual({ type: 'window', direction: 1 });
    expect(viewerKeyAction('[')).toEqual({ type: 'marker', direction: -1 });
    expect(viewerKeyAction(']')).toEqual({ type: 'marker', direction: 1 });
    expect(viewerKeyAction('c')).toEqual({ type: 'channels' });
    expect(viewerKeyAction('?')).toEqual({ type: 'help' });
    expect(viewerKeyAction('ArrowLeft')).toBeNull(); // scrolling is keyPanSeconds' job
    expect(viewerKeyAction('x')).toBeNull();
  });

  it('leaves browser shortcuts alone', () => {
    expect(viewerKeyAction('1', { ctrl: true })).toBeNull();
    expect(viewerKeyAction('-', { meta: true })).toBeNull();
    expect(viewerKeyAction('c', { alt: true })).toBeNull();
  });
});

describe('stepping', () => {
  it('always moves the sensitivity and stays in range', () => {
    let v = 70;
    for (let i = 0; i < 60; i++) {
      const next = stepSensitivity(v, -1);
      expect(next).toBeLessThanOrEqual(v);
      v = next;
    }
    expect(v).toBe(5);
    for (let i = 0; i < 80; i++) v = stepSensitivity(v, 1);
    expect(v).toBe(1000);
    expect(stepSensitivity(70, 1)).toBeGreaterThan(70);
    expect(stepSensitivity(6, 1)).toBe(7);
  });

  it('walks the window ladder and stops at the ends', () => {
    expect(stepWindow(10, 1)).toBe(15);
    expect(stepWindow(10, -1)).toBe(5);
    expect(stepWindow(5, -1)).toBe(5);
    expect(stepWindow(60, 1)).toBe(60);
    expect(stepWindow(12, 1)).toBe(20); // off the ladder: from the next rung up
  });
});

describe('markers', () => {
  const spans = [{ start: 30 }, { start: 4 }, { start: 12 }];
  it('finds the next and previous marker around the window', () => {
    expect(adjacentMarker(spans, 0, 1)).toBe(4);
    expect(adjacentMarker(spans, 4, 1)).toBe(12);
    expect(adjacentMarker(spans, 30, 1)).toBeNull();
    expect(adjacentMarker(spans, 30, -1)).toBe(12);
    expect(adjacentMarker(spans, 4, -1)).toBeNull();
    expect(adjacentMarker([], 10, 1)).toBeNull();
  });

  it('places the window with a little lead, inside the recording', () => {
    expect(windowStartFor(12, 10, 100)).toBe(11);
    expect(windowStartFor(0.5, 10, 100)).toBe(0);
    expect(windowStartFor(98, 10, 100)).toBe(90);
    expect(windowStartFor(5, 60, 20)).toBe(0);
  });
});

describe('noiseRows', () => {
  it('is the original minus the denoised, per row', () => {
    expect(noiseRows([[5, 7, 9]], [[1, 2, 3]])).toEqual([[4, 5, 6]]);
  });

  it('leaves rows without a matching original empty', () => {
    expect(noiseRows([null, [1, 2]], [[1, 2], [1, 2, 3]])).toEqual([null, null]);
    expect(noiseRows(undefined, [[1]])).toEqual([null]);
  });
});

describe('isTypingTarget', () => {
  it('is true for form fields and editable content only', () => {
    expect(isTypingTarget({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'SELECT' } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'CANVAS' } as unknown as EventTarget)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
