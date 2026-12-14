import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SubjectInfoEditor, { ageText, parseAge } from '../SubjectInfoEditor';

describe('SubjectInfoEditor', () => {
  it('shows the stored age and sex and where a detected age came from', () => {
    const html = renderToStaticMarkup(
      <SubjectInfoEditor recordingId="r1" label="a.edf" value={{ subject_age: '58.00', subject_sex: 'M', subject_age_source: 'file header' }} />
    );
    expect(html).toContain('value="58"');
    expect(html).toContain('<option value="M" selected="">Male</option>');
    expect(html).toContain('Age from the file header');
    expect(html).toContain('aria-label="Age at recording, a.edf"');
  });

  it('says nothing about the source of a hand-entered or missing age', () => {
    expect(renderToStaticMarkup(<SubjectInfoEditor recordingId="r1" label="a.edf" value={{ subject_age: 41, subject_age_source: 'manual' }} />)).not.toContain('Age from');
    const empty = renderToStaticMarkup(<SubjectInfoEditor recordingId="r1" label="a.edf" value={{}} />);
    expect(empty).toContain('placeholder="Age"');
    expect(empty).not.toContain('Age from');
  });

  it('is plain text for someone who cannot edit', () => {
    expect(renderToStaticMarkup(<SubjectInfoEditor recordingId="r1" label="a.edf" canEdit={false} value={{ subject_age: 9.5, subject_sex: 'F' }} />)).toBe(
      '<span class="text-sm text-gray-800">9.5 y, Female</span>'
    );
    expect(renderToStaticMarkup(<SubjectInfoEditor recordingId="r1" label="a.edf" canEdit={false} value={{}} />)).toContain('Not set');
  });

  it('accepts ages in years, empty for none, and refuses the rest', () => {
    expect(parseAge('34')).toBe(34);
    expect(parseAge('9.5')).toBe(9.5);
    expect(parseAge(' ')).toBeNull();
    expect(parseAge('0')).toBeUndefined();
    expect(parseAge('130')).toBeUndefined();
    expect(parseAge('abc')).toBeUndefined();
    expect(ageText('58.00')).toBe('58');
    expect(ageText(null)).toBe('');
  });
});
