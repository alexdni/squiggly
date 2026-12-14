'use client';

// Age and sex of the person recorded, editable in place: an age box and a sex selector that save
// on change. Under them, where the age came from when the app read it from the file, so a
// detected value can be told from one somebody entered.

import { useEffect, useState } from 'react';
import { SUBJECT_AGE_MAX, SUBJECT_AGE_MIN, type SubjectAgeSource, type SubjectSex } from '@/lib/subject-info';

export interface SubjectValues {
  subject_age?: number | string | null;
  subject_sex?: string | null;
  subject_age_source?: string | null;
}

export const SEX_OPTIONS: [SubjectSex | '', string][] = [
  ['', 'Sex'],
  ['F', 'Female'],
  ['M', 'Male'],
];

const SOURCE_NOTE: Record<SubjectAgeSource, string> = {
  'file header': 'from the file header',
  filename: 'from the file name',
  manual: '',
};

/** Text in the age box → years, null for empty, or undefined when it is not a usable age. */
export function parseAge(text: string): number | null | undefined {
  if (text.trim() === '') return null;
  const age = Number(text);
  return Number.isFinite(age) && age > SUBJECT_AGE_MIN && age <= SUBJECT_AGE_MAX ? age : undefined;
}

export const ageText = (age: number | string | null | undefined) => (age === null || age === undefined || age === '' ? '' : String(Number(age)));

/** PATCH the recording; resolves to the updated row or throws with the server's message. */
export async function saveSubject(recordingId: string, update: { subject_age?: number | null; subject_sex?: SubjectSex | null }): Promise<SubjectValues> {
  const res = await fetch(`/api/recordings/${recordingId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(update),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? 'Could not save');
  return body.recording as SubjectValues;
}

export interface SubjectInfoEditorProps {
  recordingId: string;
  /** names the recording for screen readers */
  label: string;
  value: SubjectValues;
  /** false shows the values without controls */
  canEdit?: boolean;
  onSaved?: (updated: SubjectValues) => void;
}

export default function SubjectInfoEditor({ recordingId, label, value, canEdit = true, onSaved }: SubjectInfoEditorProps) {
  const [age, setAge] = useState(ageText(value.subject_age));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // a bulk change or a refetch replaces what the row shows
  useEffect(() => setAge(ageText(value.subject_age)), [value.subject_age]);

  const sex = value.subject_sex === 'F' || value.subject_sex === 'M' ? value.subject_sex : '';
  const source = value.subject_age_source as SubjectAgeSource | null | undefined;

  if (!canEdit) {
    const parts = [ageText(value.subject_age) && `${ageText(value.subject_age)} y`, sex === 'F' ? 'Female' : sex === 'M' ? 'Male' : ''].filter(Boolean);
    return <span className="text-sm text-gray-800">{parts.join(', ') || 'Not set'}</span>;
  }

  const save = async (update: { subject_age?: number | null; subject_sex?: SubjectSex | null }) => {
    setSaving(true);
    setError(null);
    try {
      onSaved?.(await saveSubject(recordingId, update));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const commitAge = () => {
    if (age === ageText(value.subject_age)) return;
    const parsed = parseAge(age);
    if (parsed === undefined) {
      setError(`Age in years, up to ${SUBJECT_AGE_MAX}`);
      return;
    }
    void save({ subject_age: parsed });
  };

  return (
    <div>
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          inputMode="decimal"
          min={SUBJECT_AGE_MIN}
          max={SUBJECT_AGE_MAX}
          step="0.1"
          placeholder="Age"
          aria-label={`Age at recording, ${label}`}
          value={age}
          disabled={saving}
          onChange={(e) => setAge(e.target.value)}
          onBlur={commitAge}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          className="w-16 rounded-md border border-gray-300 bg-white px-2 py-1 text-sm text-gray-900"
        />
        <select
          aria-label={`Sex, ${label}`}
          value={sex}
          disabled={saving}
          onChange={(e) => void save({ subject_sex: (e.target.value || null) as SubjectSex | null })}
          className="rounded-md border border-gray-300 bg-white px-1.5 py-1 text-sm text-gray-900"
        >
          {SEX_OPTIONS.map(([v, text]) => (
            <option key={v} value={v}>{text}</option>
          ))}
        </select>
      </div>
      {error ? (
        <div role="alert" className="mt-0.5 text-xs text-red-700">{error}</div>
      ) : (
        source && SOURCE_NOTE[source] && value.subject_age != null && <div className="mt-0.5 text-xs text-gray-500">Age {SOURCE_NOTE[source]}</div>
      )}
    </div>
  );
}
