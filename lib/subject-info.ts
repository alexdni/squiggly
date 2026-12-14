// Age and sex of the person recorded, as far as an uploaded file says. Two places carry them:
//   the EDF/BDF header's patient field, which EDF+ lays out as "code sex birthdate name"
//     ("MCH-0234567 F 02-MAY-1951 Haagse_Harry"); age is then the recording date less the birthdate
//   the file name, where qEEG exports write the age ("... 01.000.02 AGE 58  EC.edf", "AGE44EC")
// Only explicit statements count. A bare number or letter in a name is not read as an age or a
// sex ("Jamo-15m-EC" is fifteen minutes): a missing value is better than a wrong one.

import { edfRecordedAt } from '@/lib/recording-time';

export type SubjectSex = 'F' | 'M';
export type SubjectAgeSource = 'file header' | 'filename' | 'manual';

export interface DetectedSubject {
  /** years; one decimal when it comes from a birthdate */
  age: number | null;
  ageSource: Exclude<SubjectAgeSource, 'manual'> | null;
  sex: SubjectSex | null;
}

export const SUBJECT_AGE_MIN = 0;
export const SUBJECT_AGE_MAX = 120;

const plausible = (age: number) => Number.isFinite(age) && age > SUBJECT_AGE_MIN && age <= SUBJECT_AGE_MAX;

/** "AGE 58", "age_7", "AGE44EC", "34yo", "9 years old"; not "IMAGE12" or "stage 2". */
function ageInText(text: string): number | null {
  const m =
    text.match(/(?<![a-z])age[\s_:=-]*(\d{1,3})(?!\d)/i) ??
    text.match(/(?<![a-z0-9])(\d{1,3})[\s_-]*(?:yo|y\.o\.?|yrs?|years?)(?![a-z])/i);
  const age = m ? Number(m[1]) : NaN;
  return plausible(age) ? age : null;
}

/** "female", "Male", "sex-F", "gender: m", or the letter straight after a stated age ("AGE 44 M"). */
function sexInText(text: string): SubjectSex | null {
  const word = text.match(/(?<![a-z])(female|male)(?![a-z])/i);
  if (word) return word[1].toLowerCase() === 'female' ? 'F' : 'M';
  const letter =
    text.match(/(?<![a-z])(?:sex|gender)[\s_:=-]*([mf])(?![a-z])/i) ??
    text.match(/(?<![a-z])age[\s_:=-]*\d{1,3}[\s_-]*([mf])(?![a-z0-9])/i);
  return letter ? (letter[1].toUpperCase() as SubjectSex) : null;
}

export function subjectFromFilename(filename: string): Pick<DetectedSubject, 'age' | 'sex'> {
  const stem = filename.replace(/\.[a-z0-9]+$/i, '');
  return { age: ageInText(stem), sex: sexInText(stem) };
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** Whole and tenths of years between two calendar dates (UTC milliseconds). */
function yearsBetween(birth: number, recorded: number): number {
  return Math.floor(((recorded - birth) / (365.2425 * 24 * 3600 * 1000)) * 10) / 10;
}

/**
 * The header's 80-character patient field. `recordedOn` is the recording date ('2025-11-10...');
 * without it a birthdate gives no age.
 */
export function subjectFromPatientField(patientId: string, recordedOn: string | null): Pick<DetectedSubject, 'age' | 'sex'> {
  const fields = patientId.trim().split(/\s+/);
  let age: number | null = null;
  let sex: SubjectSex | null = null;
  // EDF+: second subfield is the sex (M, F or X), third the birthdate (dd-MMM-yyyy or X)
  if (fields.length >= 3 && /^[MFX]$/i.test(fields[1]) && /^(X|\d{1,2}-[A-Z]{3}-\d{4})$/i.test(fields[2])) {
    if (/^[MF]$/i.test(fields[1])) sex = fields[1].toUpperCase() as SubjectSex;
    const b = fields[2].match(/^(\d{1,2})-([A-Z]{3})-(\d{4})$/i);
    const r = recordedOn?.match(/^(\d{4})-(\d\d)-(\d\d)/);
    const month = b ? MONTHS.indexOf(b[2].toUpperCase()) : -1;
    if (b && r && month >= 0) {
      const years = yearsBetween(Date.UTC(Number(b[3]), month, Number(b[1])), Date.UTC(Number(r[1]), Number(r[2]) - 1, Number(r[3])));
      if (plausible(years)) age = years;
    }
  }
  // Anything else is free text; an explicit statement in it still counts
  return { age: age ?? ageInText(patientId), sex: sex ?? sexInText(patientId) };
}

/** The header's birthdate as written ("07-OCT-1982", upper case), or null. EDF and BDF only. */
export function headerBirthdate(head: Uint8Array, filename: string): string | null {
  const ext = filename.split('.').pop()?.toLowerCase();
  if ((ext !== 'edf' && ext !== 'bdf') || head.length < 88) return null;
  const patient = new TextDecoder('latin1').decode(head.subarray(8, 88));
  return patient.match(/\s[MFX]\s+(\d{1,2}-[A-Z]{3}-\d{4})(?:\s|$)/i)?.[1].toUpperCase() ?? null;
}

/** A header age this far from the age written in the file name is not the same person's. */
const AGREE_BELOW = -0.1;
const AGREE_ABOVE = 1.1;

/**
 * Age and sex from the first bytes of an uploaded file and its name.
 *
 * A birthdate in the header gives the more exact age, but recording software also writes a
 * default birthdate when the operator enters none (one such date sits in files of many different
 * people). So when the file name states an age as well, the header is used only if the two agree
 * to within a year; otherwise the name wins. `untrustedBirthdates` lists birthdates known to be
 * such defaults, for files whose name states no age.
 */
export function detectSubject(
  head: Uint8Array,
  filename: string,
  uploadedAt: Date,
  opts: { untrustedBirthdates?: ReadonlySet<string> } = {}
): DetectedSubject {
  const fromName = subjectFromFilename(filename);
  let header: Pick<DetectedSubject, 'age' | 'sex'> = { age: null, sex: null };
  let birthAge: number | null = null;
  const ext = filename.split('.').pop()?.toLowerCase();
  if ((ext === 'edf' || ext === 'bdf') && head.length >= 184) {
    try {
      const text = new TextDecoder('latin1').decode(head.subarray(0, 256));
      header = subjectFromPatientField(text.slice(8, 88), edfRecordedAt(text.slice(168, 176), text.slice(176, 184), uploadedAt));
      const birthdate = headerBirthdate(head, filename);
      if (birthdate && header.age !== null) {
        birthAge = header.age;
        const contradicted = fromName.age !== null && (birthAge - fromName.age < AGREE_BELOW || birthAge - fromName.age > AGREE_ABOVE);
        if (contradicted || opts.untrustedBirthdates?.has(birthdate)) {
          birthAge = null;
          header = { ...header, age: null };
        }
      }
    } catch {
      // unreadable header: the file name is all there is
    }
  }
  const age = birthAge ?? fromName.age ?? header.age;
  return {
    age,
    ageSource: age === null ? null : birthAge !== null || fromName.age === null ? 'file header' : 'filename',
    sex: header.sex ?? fromName.sex,
  };
}
