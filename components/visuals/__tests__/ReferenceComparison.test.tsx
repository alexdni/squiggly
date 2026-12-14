import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BAND_NAMES } from '@/lib/analysis-results';
import { CHANNELS_10_20 } from '@/lib/eeg-labels';
import type { ComparedFeature, ReferenceComparisonResponse } from '@/lib/reference-comparison';
import ReferenceComparison from '../ReferenceComparison';

const model = {
  version: 'v1',
  age_min: 18,
  age_max: 80,
  n: { eo: 800, ec: 900 },
  datasets: [
    {
      id: 'a',
      name: 'Dataset A',
      license: 'CC0',
      citation: 'A et al. 2024.',
      url: 'https://example.org/a',
      paper_url: 'https://doi.org/10.0000/a',
      files: 'Eyes-closed recordings of session 1.',
      n: { ec: 900 },
      age_min: 20,
      age_max: 70,
    },
  ],
};

const features: Record<string, ComparedFeature> = {
  'tbr.frontal': [3.21, 2.4, 1.1, 1.9, 3.0],
  'iaf.O1': [9.1, -1.2, 8.6, 10.1, 11.6],
};
for (const ch of CHANNELS_10_20) for (const b of BAND_NAMES) features[`rel.${b}.${ch}`] = [0.2, 0.5, 0.1, 0.18, 0.3];

const compared: ReferenceComparisonResponse = {
  available: true,
  model,
  age: 42,
  recording_age: 42,
  notes: [],
  conditions: { ec: { features } },
  iaf_curves: { ec: { ages: [18, 80], channels: { Pz: { p5: [8.5, 8], p50: [10.2, 9.6], p95: [11.9, 11.2] } } } },
};

const render = (initialData: ReferenceComparisonResponse, canEdit = true) =>
  renderToStaticMarkup(
    <ReferenceComparison
      analysisId="a1"
      recordingId="r1"
      subject={{ subject_age: initialData.recording_age, subject_sex: 'F', subject_age_source: 'filename' }}
      canEdit={canEdit}
      initialData={initialData}
    />
  );

describe('ReferenceComparison', () => {
  it('says who the cohort is and shows values, the cohort range and z-scores', () => {
    const html = render(compared);
    expect(html).toContain('900 eyes-closed and 800 eyes-open recordings, ages 18 to 80');
    expect(html).toContain('not a diagnosis');
    expect(html).toContain('Band power z-scores, age 42');
    expect(html).toContain('Theta/beta ratio, frontal');
    expect(html).toContain('+2.4');
    expect(html).toContain('1.10 to 3.00');
    expect(html).toContain('Dataset A');
  });

  it('lays the z-score maps out as the band power maps, with the same options', () => {
    const html = render({ ...compared, conditions: { eo: { features }, ec: { features: { ...features, 'psd.10.Pz': [4, 1, 1, 3, 9] } } } });
    expect(html).toContain('aria-label="Frequency resolution"');
    expect(html).toContain('1 Hz bins');
    expect(html).toContain('aria-label="Band power scale"');
    expect(html).toContain('Color Legend (z-score, relative power)');
    // one map per band and condition, eyes open beside eyes closed
    expect(html).toContain('Alpha 1 relative power z-score, Eyes Open');
    expect(html).toContain('Alpha 1 relative power z-score, Eyes Closed');
  });

  it('cites each dataset with the files used and links to the dataset and its paper', () => {
    const html = render(compared);
    expect(html).toContain('>Sources<');
    expect(html).toContain('<a href="https://example.org/a"');
    expect(html).toContain('Files used: Eyes-closed recordings of session 1.');
    expect(html).toContain('A et al. 2024.');
    expect(html).toContain('<a href="https://doi.org/10.0000/a"');
    expect(html).toContain('900 eyes-closed recordings, ages 20 to 70');
  });

  it('still cites the sources when no age is known', () => {
    const html = render({ ...compared, age: null, recording_age: null, conditions: {}, reason: 'Enter the age.' });
    expect(html).toContain('>Sources<');
  });

  it('gives an editor the age and sex selector, saying where a detected age came from', () => {
    const html = render(compared);
    expect(html).toContain('aria-label="Sex, this recording"');
    expect(html).toContain('<option value="F" selected="">Female</option>');
    expect(html).toContain('Age from the file name');
    expect(html).not.toContain('>Compare<');
  });

  it('lets a viewer try an age without the selector', () => {
    const html = render(compared, false);
    expect(html).toContain('>Compare<');
    expect(html).not.toContain('aria-label="Sex, this recording"');
  });

  it('asks for an age when none is known', () => {
    const html = render({ ...compared, age: null, recording_age: null, conditions: {}, reason: 'Enter the age of the person recorded to compare with the reference cohort.' });
    expect(html).toContain('Enter the age of the person recorded');
    expect(html).not.toContain('Band power z-scores');
  });

  it('explains a recording that cannot be compared', () => {
    const html = render({ ...compared, conditions: { ec: { issue: 'This recording has a different set of channels.', features: {} } } });
    expect(html).toContain('different set of channels');
    expect(html).not.toContain('Band power z-scores');
  });

  it('renders nothing when no reference model is installed', () => {
    expect(render({ available: false, age: null, recording_age: null, notes: [], conditions: {} })).toBe('');
  });
});
