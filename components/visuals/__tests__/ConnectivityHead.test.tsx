import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CONNECTIVITY_BAND_NAMES, type Connectivity } from '@/lib/analysis-results';
import CoherenceSection from '../CoherenceSection';
import ConnectivityHead from '../ConnectivityHead';
import { connectivityScale, signedEdges } from '../data';
import type { ReferenceComparisonResponse } from '@/lib/reference-comparison';

const channels = ['F3', 'F4'];
const byBand = (value: number) =>
  Object.fromEntries(
    CONNECTIVITY_BAND_NAMES.map((band) => [band, { matrix: [[0, value], [value, 0]], channels }])
  ) as Connectivity['connectivity_matrices'];
const wpliOnly = { connectivity_matrices: byBand(0.2), network_metrics: {}, pair_data: [] } as unknown as Connectivity;
const both: Connectivity = {
  ...wpliOnly,
  coherence: { n_epochs: 50, matrices: byBand(0.7) },
  coherence_refs: { laplacian: { n_epochs: 48, matrices: byBand(0.15) } },
};

describe('ConnectivityHead', () => {
  it('shows coherence values, its epoch count and chance level', () => {
    const html = renderToStaticMarkup(<ConnectivityHead connectivity={{ eo: both }} measure="coherence" />);
    expect(html).toContain('F3–F4: 0.700');
    expect(html).toContain('Coherence threshold');
    expect(html).toContain('50 epochs, chance level about 0.020');
    expect(html).not.toContain('wPLI');
  });

  it('still shows wPLI by default, with no epoch note', () => {
    const html = renderToStaticMarkup(<ConnectivityHead connectivity={{ eo: both }} />);
    expect(html).toContain('F3–F4: 0.200');
    expect(html).toContain('wPLI threshold');
    expect(html).not.toContain('chance level');
  });

  it('asks for a re-analysis when an older analysis has no coherence', () => {
    const html = renderToStaticMarkup(<ConnectivityHead connectivity={{ eo: wpliOnly }} measure="coherence" />);
    expect(html).toContain('need a re-analysis');
  });
});

describe('coherence references', () => {
  it('shows the chosen reference, with its default threshold', () => {
    const html = renderToStaticMarkup(<ConnectivityHead connectivity={{ eo: both }} measure="coherence_laplacian" />);
    expect(html).toContain('F3–F4: 0.150');
    expect(html).toContain('48 epochs');
    expect(html).toContain('0.10');
  });

  it('explains a recording that is not labelled as linked ears', () => {
    const html = renderToStaticMarkup(<ConnectivityHead connectivity={{ eo: both }} measure="coherence_linked_ears" />);
    expect(html).toContain('labelled as linked ears');
    expect(html).not.toContain('F3–F4');
  });

  it('starts the section on the average reference and names it', () => {
    const html = renderToStaticMarkup(<CoherenceSection connectivity={{ eo: both }} />);
    expect(html).toContain('Average reference:');
    expect(html).toContain('F3–F4: 0.700');
  });
});

describe('connectivityScale', () => {
  it('uses the chosen measure', () => {
    expect(connectivityScale([both], 0.1).vmax).toBeCloseTo(0.25);
    expect(connectivityScale([both], 0.1, 'coherence').vmax).toBeCloseTo(0.75);
  });
});

describe('coherence against the reference cohort', () => {
  const reference: ReferenceComparisonResponse = {
    available: true,
    age: 42,
    recording_age: 42,
    notes: [],
    conditions: {
      ec: {
        features: {
          'coh.alpha.F3.F4': [0.81, 2.6, 0.2, 0.45, 0.7],
          'coh.alpha.F3.C3': [0.1, -2.2, 0.2, 0.4, 0.6],
          'coh.alpha.C3.C4': [0.4, 0.3, 0.2, 0.38, 0.6],
          'cohlap.theta.F3.F4': [0.3, 3.4, 0.02, 0.08, 0.2],
        },
        coherence_note: 'Coherence here comes from 41 clean epochs.',
      },
    },
  };
  const render = (props: Partial<Parameters<typeof CoherenceSection>[0]> = {}) =>
    renderToStaticMarkup(<CoherenceSection connectivity={{ ec: both }} reference={reference} initialValues="z" {...props} />);

  it('keeps pairs beyond the threshold on either side, largest last', () => {
    const m = { channels: ['F3', 'F4', 'C3'], matrix: [[null, 2.6, -2.2], [2.6, null, 0.3], [-2.2, 0.3, null]] };
    expect(signedEdges(m, 2).map((e) => [e.a, e.b, e.value])).toEqual([['F3', 'C3', -2.2], ['F3', 'F4', 2.6]]);
    expect(signedEdges(m, 3)).toEqual([]);
  });

  it('offers the z-score view only when a reference cohort is installed', () => {
    expect(renderToStaticMarkup(<CoherenceSection connectivity={{ ec: both }} />)).not.toContain('Z-score vs reference cohort');
    expect(renderToStaticMarkup(<CoherenceSection connectivity={{ ec: both }} reference={{ ...reference, available: false }} />)).not.toContain('Z-score vs reference cohort');
    const html = renderToStaticMarkup(<CoherenceSection connectivity={{ ec: both }} reference={reference} />);
    expect(html).toContain('Z-score vs reference cohort');
    // coherence itself stays the default
    expect(html).toContain('F3–F4: 0.700');
  });

  it('draws the pairs beyond 2 standard deviations with their value and the cohort range', () => {
    const html = render();
    expect(html).toContain('F3–F4: z +2.6, coherence 0.81 (cohort median 0.45, 5th to 95th percentile 0.20 to 0.70)');
    expect(html).toContain('F3–C3: z -2.2');
    expect(html).not.toContain('C3–C4');
    expect(html).toContain('alpha band coherence z-scores, Eyes Closed: 2 pairs with a z-score beyond ±2.0');
    expect(html).toContain('42 years');
    expect(html).toContain('41 clean epochs');
    expect(html).toContain('not a diagnosis');
  });

  it('uses the Laplacian norms for the Laplacian, and linked-ears norms only for an analysis on linked ears', () => {
    const lap = render({ initialMeasure: 'coherence_laplacian' });
    expect(lap).toContain('F3–F4: z +3.4');
    expect(lap).not.toContain('z +2.6');
    // an average-reference analysis has no linked-ears z-scores: it is told how to get a comparison
    expect(render({ initialMeasure: 'coherence_linked_ears' })).toContain('when the analysis itself is on the linked-ears reference');
    const onLinkedEars: ReferenceComparisonResponse = {
      ...reference,
      model: { version: 'v5', reference: 'linked_ears', age_min: 18, age_max: 70, n: { ec: 692 }, datasets: [] },
      conditions: { ec: { features: { 'cohle.alpha.F3.F4': [0.9, 2.9, 0.3, 0.6, 0.85] } } },
    };
    expect(render({ initialMeasure: 'coherence_linked_ears', reference: onLinkedEars })).toContain('F3–F4: z +2.9');
  });

  it('says why there are no z-scores without an age', () => {
    const html = render({ reference: { ...reference, age: null, conditions: {}, reason: 'Enter the age of the person recorded to compare with the reference cohort.' } });
    expect(html).toContain('Enter the age of the person recorded');
    expect(html).toContain('Reference Cohort Comparison section');
  });
});
