import { describe, expect, it } from 'vitest';
import { detectSubject, headerBirthdate, subjectFromFilename, subjectFromPatientField } from '../subject-info';

/** First 256 header bytes of an EDF with the given patient field and start date. */
function edfHead(patient: string, startDate = '10.11.25', startTime = '21.53.17'): Uint8Array {
  const text = '0'.padEnd(8) + patient.padEnd(80) + 'Startdate X X X X'.padEnd(80) + startDate + startTime + ''.padEnd(72);
  return new TextEncoder().encode(text);
}
const uploaded = new Date('2026-01-15T12:00:00Z');

describe('subjectFromFilename', () => {
  it('reads the age qEEG exports put in the name', () => {
    expect(subjectFromFilename('AndyA QEEG 02.000.02 AGE 58  EC.edf').age).toBe(58);
    expect(subjectFromFilename('06231982LY01.000.02AGE44EC.edf').age).toBe(44);
    expect(subjectFromFilename('12062016 KJB 01.000.02 AGE 9  EC.edf').age).toBe(9);
    expect(subjectFromFilename('6658 AFTER IBO AGE49EC.edf').age).toBe(49);
    expect(subjectFromFilename('client_age-7_EO.csv').age).toBe(7);
  });

  it('reads other explicit forms', () => {
    expect(subjectFromFilename('Sam 34yo EC.edf').age).toBe(34);
    expect(subjectFromFilename('rest 9 years old.edf').age).toBe(9);
    expect(subjectFromFilename('Sam_female_34yo.edf').sex).toBe('F');
    expect(subjectFromFilename('P12 sex-M EC.edf').sex).toBe('M');
    expect(subjectFromFilename('P12 AGE 44 F EC.edf')).toEqual({ age: 44, sex: 'F' });
  });

  it('does not guess from bare numbers, letters or look-alike words', () => {
    for (const name of ['Jamo-15m-EC.edf', 'S001R03.edf', '2Abby_Resting_64ch-ec.edf', 'IMAGE12.edf', 'stage 2.edf', 'Alex_EC.edf', 'F3 test M1.edf', 'case1_ec_20261022_131056.edf']) {
      expect(subjectFromFilename(name)).toEqual({ age: null, sex: null });
    }
  });

  it('rejects impossible ages', () => {
    expect(subjectFromFilename('AGE 0 EC.edf').age).toBeNull();
    expect(subjectFromFilename('AGE 140 EC.edf').age).toBeNull();
  });
});

describe('subjectFromPatientField', () => {
  it('reads the EDF+ sex and birthdate', () => {
    expect(subjectFromPatientField('MCH-0234567 F 02-MAY-1951 Haagse_Harry', '2025-11-10T21:53:17')).toEqual({ age: 74.5, sex: 'F' });
    expect(subjectFromPatientField('X M 10-NOV-2015 X', '2025-11-10')).toEqual({ age: 10, sex: 'M' });
    // the day before a birthday
    expect(subjectFromPatientField('X M 11-NOV-2015 X', '2025-11-10').age).toBe(9.9);
  });

  it('gives nothing for an anonymised header', () => {
    expect(subjectFromPatientField('X X X X', '2025-11-10')).toEqual({ age: null, sex: null });
    expect(subjectFromPatientField('', '2025-11-10')).toEqual({ age: null, sex: null });
  });

  it('keeps the sex when the birthdate or the recording date is missing', () => {
    expect(subjectFromPatientField('X F X X', '2025-11-10')).toEqual({ age: null, sex: 'F' });
    expect(subjectFromPatientField('X F 02-MAY-1951 X', null)).toEqual({ age: null, sex: 'F' });
  });

  it('does not read a name as EDF+ fields', () => {
    expect(subjectFromPatientField('Mary F Smith', '2025-11-10')).toEqual({ age: null, sex: null });
    expect(subjectFromPatientField('John Age: 41 Sex: M', '2025-11-10')).toEqual({ age: 41, sex: 'M' });
  });
});

describe('detectSubject', () => {
  it('uses a header birthdate when the name agrees with it or states no age', () => {
    expect(detectSubject(edfHead('X F 02-MAY-1951 X'), 'QEEG AGE 74 EC.edf', uploaded)).toEqual({ age: 74.5, ageSource: 'file header', sex: 'F' });
    expect(detectSubject(edfHead('X F 02-MAY-1951 X'), 'QEEG EC.edf', uploaded)).toEqual({ age: 74.5, ageSource: 'file header', sex: 'F' });
  });

  it('takes the age in the name when the header birthdate contradicts it', () => {
    // a default birthdate left in by the recording software
    expect(detectSubject(edfHead('X M 07-OCT-1982 X'), 'QEEG AGE 61 EC.edf', uploaded)).toEqual({ age: 61, ageSource: 'filename', sex: 'M' });
    expect(detectSubject(edfHead('X M 07-OCT-1982 X'), 'QEEG AGE 35 EC.edf', uploaded)).toEqual({ age: 35, ageSource: 'filename', sex: 'M' });
  });

  it('ignores a birthdate known to be a default', () => {
    const untrustedBirthdates = new Set(['07-OCT-1982']);
    expect(detectSubject(edfHead('X M 07-oct-1982 X'), 'QEEG EC.edf', uploaded, { untrustedBirthdates })).toEqual({ age: null, ageSource: null, sex: 'M' });
    expect(headerBirthdate(edfHead('X M 07-oct-1982 X'), 'a.edf')).toBe('07-OCT-1982');
    expect(headerBirthdate(edfHead('X X X X'), 'a.edf')).toBeNull();
  });

  it('falls back to the name, taking the sex from the header', () => {
    expect(detectSubject(edfHead('X M X X'), 'QEEG AGE 58  EC.edf', uploaded)).toEqual({ age: 58, ageSource: 'filename', sex: 'M' });
    expect(detectSubject(edfHead('X X X X'), 'QEEG AGE 58  EC.edf', uploaded)).toEqual({ age: 58, ageSource: 'filename', sex: null });
  });

  it('uses only the name for a CSV', () => {
    expect(detectSubject(new TextEncoder().encode('timestamp,Fp1\n0,1\n'), 'rest AGE 12.csv', uploaded)).toEqual({ age: 12, ageSource: 'filename', sex: null });
  });

  it('finds nothing when nothing is stated', () => {
    expect(detectSubject(edfHead('X X X X'), 'Alex_EC.edf', uploaded)).toEqual({ age: null, ageSource: null, sex: null });
    expect(detectSubject(new Uint8Array(10), 'Alex_EC.edf', uploaded)).toEqual({ age: null, ageSource: null, sex: null });
  });
});
