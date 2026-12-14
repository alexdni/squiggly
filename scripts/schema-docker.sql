-- Squiggly Database Schema for Docker (standalone PostgreSQL)
-- This schema is for local Docker deployments without Supabase

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users table (replaces auth.users from Supabase)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- Projects table
CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  description TEXT,
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Project members table (for collaboration)
CREATE TABLE IF NOT EXISTS project_members (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'collaborator', 'viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id, user_id)
);

-- Recordings table
CREATE TABLE IF NOT EXISTS recordings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  duration_seconds NUMERIC(10, 2) NOT NULL,
  sampling_rate INTEGER NOT NULL,
  n_channels INTEGER NOT NULL,
  montage TEXT NOT NULL DEFAULT '10-20',
  reference TEXT NOT NULL DEFAULT 'LE',
  recorded_at TEXT,
  subject_age NUMERIC(5, 2),
  subject_sex TEXT,
  subject_age_source TEXT,
  condition_type TEXT DEFAULT 'BOTH',
  eo_label TEXT,
  ec_label TEXT,
  eo_start NUMERIC(10, 2),
  eo_end NUMERIC(10, 2),
  ec_start NUMERIC(10, 2),
  ec_end NUMERIC(10, 2),
  uploaded_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Analyses table
CREATE TABLE IF NOT EXISTS analyses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  recording_id UUID NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  config JSONB NOT NULL,
  results JSONB,
  error_log TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Export logs table
CREATE TABLE IF NOT EXISTS export_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  analysis_id UUID NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  export_type TEXT NOT NULL CHECK (export_type IN ('pdf', 'json', 'png', 'zip')),
  file_path TEXT NOT NULL,
  exported_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- EEG Annotations table (for persisting viewer annotations)
CREATE TABLE IF NOT EXISTS eeg_annotations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  recording_id UUID NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
  start_time NUMERIC(10, 4) NOT NULL,
  end_time NUMERIC(10, 4) NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('artifact', 'event', 'note')),
  description TEXT,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_id);
CREATE INDEX IF NOT EXISTS idx_project_members_project ON project_members(project_id);
CREATE INDEX IF NOT EXISTS idx_project_members_user ON project_members(user_id);
CREATE INDEX IF NOT EXISTS idx_recordings_project ON recordings(project_id);
CREATE INDEX IF NOT EXISTS idx_recordings_uploaded_by ON recordings(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_analyses_recording ON analyses(recording_id);
CREATE INDEX IF NOT EXISTS idx_analyses_status ON analyses(status);
CREATE INDEX IF NOT EXISTS idx_export_logs_analysis ON export_logs(analysis_id);
CREATE INDEX IF NOT EXISTS idx_eeg_annotations_recording ON eeg_annotations(recording_id);

-- Updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply updated_at trigger to relevant tables
DROP TRIGGER IF EXISTS update_users_updated_at ON users;
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_projects_updated_at ON projects;
CREATE TRIGGER update_projects_updated_at BEFORE UPDATE ON projects
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_recordings_updated_at ON recordings;
CREATE TRIGGER update_recordings_updated_at BEFORE UPDATE ON recordings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_analyses_updated_at ON analyses;
CREATE TRIGGER update_analyses_updated_at BEFORE UPDATE ON analyses
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- TheraQ four-phase comparison (mirrors supabase/migrations/add_theraq_phase_comparison.sql)
ALTER TABLE recordings ADD COLUMN IF NOT EXISTS phase TEXT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'recordings_phase_check') THEN
    ALTER TABLE recordings
      ADD CONSTRAINT recordings_phase_check CHECK (phase IN ('EO1', 'EC', 'EO2', 'TASK'));
  END IF;
END$$;

CREATE TABLE IF NOT EXISTS project_analyses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'theraq',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  phase_map JSONB NOT NULL,
  config JSONB NOT NULL,
  results JSONB,
  error_log TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_project_analyses_project ON project_analyses(project_id);
CREATE INDEX IF NOT EXISTS idx_project_analyses_status ON project_analyses(status);

DROP TRIGGER IF EXISTS update_project_analyses_updated_at ON project_analyses;
CREATE TRIGGER update_project_analyses_updated_at BEFORE UPDATE ON project_analyses
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Reference-cohort comparison (see supabase/migrations/add_reference_norms.sql). Empty until a
-- model is loaded with scripts/norms/load-db.ts; the app then shows no comparison.
ALTER TABLE recordings ADD COLUMN IF NOT EXISTS subject_age NUMERIC(5, 2);
ALTER TABLE recordings ADD COLUMN IF NOT EXISTS subject_sex TEXT;
ALTER TABLE recordings ADD COLUMN IF NOT EXISTS subject_age_source TEXT;
CREATE TABLE IF NOT EXISTS reference_norm_models (
  version TEXT PRIMARY KEY,
  active BOOLEAN NOT NULL DEFAULT FALSE,
  model JSONB NOT NULL,
  validation JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS reference_cohort_recordings (
  model_version TEXT NOT NULL REFERENCES reference_norm_models(version) ON DELETE CASCADE,
  id TEXT NOT NULL,
  dataset TEXT NOT NULL,
  subject TEXT NOT NULL,
  session TEXT NOT NULL,
  condition TEXT NOT NULL,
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

-- Note: In Docker mode, we don't use Row Level Security (RLS).
-- Access control is handled at the application layer.
