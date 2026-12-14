-- Where recordings.subject_age came from: 'file header' (EDF/BDF birthdate and recording date),
-- 'filename' ("... AGE 58 EC.edf") or 'manual' (entered by a project member). NULL with no age.
-- Detected values are filled at upload and can be corrected; a manual value is never overwritten
-- by detection. See lib/subject-info.ts.
ALTER TABLE recordings ADD COLUMN IF NOT EXISTS subject_age_source TEXT
  CHECK (subject_age_source IS NULL OR subject_age_source IN ('file header', 'filename', 'manual'));
