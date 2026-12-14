-- Reference-cohort comparison ("how does this recording sit among healthy adults of the same age").
--
-- reference_cohort_recordings: one row per public-dataset recording and condition, analysed with
--   this app's own pipeline on the 19 channels of the 10-20 system. `features` holds the values the
--   model was fitted on (keys as in lib/server/norms/features.ts). Public research data only: no
--   Squiggly user's recording is ever written here.
-- reference_norm_models: the fitted age model per version; the app reads the active one.
--
-- Both tables are read by the server with the service role. RLS is on with no policies, so the
-- anon and authenticated roles cannot read or write them directly.

ALTER TABLE recordings ADD COLUMN IF NOT EXISTS subject_age NUMERIC(5, 2)
  CHECK (subject_age IS NULL OR (subject_age >= 0 AND subject_age <= 120));
ALTER TABLE recordings ADD COLUMN IF NOT EXISTS subject_sex TEXT
  CHECK (subject_sex IS NULL OR subject_sex IN ('F', 'M'));

CREATE TABLE IF NOT EXISTS reference_norm_models (
  version TEXT PRIMARY KEY,
  active BOOLEAN NOT NULL DEFAULT FALSE,
  model JSONB NOT NULL,
  validation JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- at most one active model
CREATE UNIQUE INDEX IF NOT EXISTS reference_norm_models_one_active ON reference_norm_models (active) WHERE active;

CREATE TABLE IF NOT EXISTS reference_cohort_recordings (
  model_version TEXT NOT NULL REFERENCES reference_norm_models(version) ON DELETE CASCADE,
  id TEXT NOT NULL,
  dataset TEXT NOT NULL,
  subject TEXT NOT NULL,
  session TEXT NOT NULL,
  condition TEXT NOT NULL CHECK (condition IN ('eo', 'ec')),
  cohort_group TEXT NOT NULL,
  age NUMERIC(5, 2) NOT NULL,
  age_low NUMERIC(5, 2) NOT NULL,
  age_high NUMERIC(5, 2) NOT NULL,
  sex TEXT,
  note TEXT,
  recorded_reference TEXT,
  epochs INTEGER NOT NULL,
  rejection_rate NUMERIC(6, 2),
  profile TEXT,
  bad_channels TEXT[] NOT NULL DEFAULT '{}',
  in_norm BOOLEAN NOT NULL,
  exclusion TEXT,
  features JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (model_version, id)
);
CREATE INDEX IF NOT EXISTS reference_cohort_recordings_lookup
  ON reference_cohort_recordings (model_version, condition, in_norm, age);

ALTER TABLE reference_norm_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE reference_cohort_recordings ENABLE ROW LEVEL SECURITY;
