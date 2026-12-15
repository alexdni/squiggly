import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { MicrostateSummary } from '@/lib/analysis-results';
import { MICROSTATE_TEMPLATES } from '@/lib/microstate-templates';
import type { ReferenceComparisonResponse } from '@/lib/reference-comparison';
import MicrostatesSection from '../MicrostatesSection';

const fit = (seconds: number): MicrostateSummary => ({
  templates: 'test',
  seconds,
  gev_total: 0.68,
  peaks_per_sec: 20,
  mean_fit: 0.8,
  classes: Object.fromEntries(
    MICROSTATE_TEMPLATES.classes.map((name, i) => [name, { duration_ms: 70 + i, occurrence_hz: 3.25, coverage: 0.25, gev: 0.17 }])
  ),
});

const reference = (z: number): ReferenceComparisonResponse => ({
  available: true,
  age: 45,
  recording_age: 45,
  notes: [],
  conditions: { ec: { features: { 'msdur.A': [70, z, 55, 68, 84], 'mscov.A': [0.25, 0.3, 0.15, 0.24, 0.35] } } },
});

describe('MicrostatesSection', () => {
  it('shows the maps and each class per condition', () => {
    const html = renderToStaticMarkup(<MicrostatesSection microstates={{ eo: fit(150), ec: fit(170) }} />);
    for (const name of MICROSTATE_TEMPLATES.classes) expect(html).toContain(`Map ${name}`);
    expect(html).toContain('Eyes Open');
    expect(html).toContain('Eyes Closed');
    expect(html).toContain('170 s analysed, the four maps explain 68% of the variance');
    expect(html).toContain('>73<'); // duration of D, ms
    expect(html).toContain('>3.25<');
    expect(html).toContain('>25<'); // coverage as a percentage
    expect(html).not.toContain('z-scores compare');
    expect(html).toContain('What microstates are');
    expect(html).toContain('How to use these numbers');
    expect(html).toContain('Color Legend (relative voltage)');
  });

  it('adds z-scores and the cohort range when the comparison has them', () => {
    const html = renderToStaticMarkup(<MicrostatesSection microstates={{ ec: fit(170) }} reference={reference(2.4)} />);
    expect(html).toContain('+2.4');
    expect(html).toContain('font-bold');
    expect(html).toContain('Cohort median 68, 5th to 95th percentile 55 to 84 ms');
    expect(html).toContain('Cohort median 24, 5th to 95th percentile 15 to 35 %');
    expect(html).toContain('healthy adults of age 45');
  });

  it('points to the age field when the cohort is there but no comparison was made', () => {
    const html = renderToStaticMarkup(
      <MicrostatesSection microstates={{ ec: fit(170) }} reference={{ available: true, age: null, recording_age: null, notes: [], conditions: {} }} />
    );
    expect(html).toContain('Set the age in the Reference Cohort Comparison section');
  });

  it('warns when little data went in and says why a condition has none', () => {
    const html = renderToStaticMarkup(
      <MicrostatesSection microstates={{ eo: { unavailable: 'Microstates need all 19 channels of the 10-20 system.' }, ec: fit(75) }} />
    );
    expect(html).toContain('Only 75 s of clean data');
    expect(html).toContain('Eyes Open: Microstates need all 19 channels');
  });

  it('asks for a re-analysis when an older analysis has none', () => {
    expect(renderToStaticMarkup(<MicrostatesSection microstates={undefined} />)).toContain('Re-analyze');
  });
});
