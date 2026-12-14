-- Squiggly Database Schema for Supabase
-- Run this in the Supabase SQL Editor to set up the database

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Projects table
CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  description TEXT,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Project members table (for collaboration)
CREATE TABLE IF NOT EXISTS project_members (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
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
  eo_label TEXT,
  ec_label TEXT,
  eo_start NUMERIC(10, 2),
  eo_end NUMERIC(10, 2),
  ec_start NUMERIC(10, 2),
  ec_end NUMERIC(10, 2),
  uploaded_by UUID NOT NULL REFERENCES auth.users(id),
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
  exported_by UUID NOT NULL REFERENCES auth.users(id),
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
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX idx_projects_owner ON projects(owner_id);
CREATE INDEX idx_project_members_project ON project_members(project_id);
CREATE INDEX idx_project_members_user ON project_members(user_id);
CREATE INDEX idx_recordings_project ON recordings(project_id);
CREATE INDEX idx_recordings_uploaded_by ON recordings(uploaded_by);
CREATE INDEX idx_analyses_recording ON analyses(recording_id);
CREATE INDEX idx_analyses_status ON analyses(status);
CREATE INDEX idx_export_logs_analysis ON export_logs(analysis_id);
CREATE INDEX idx_eeg_annotations_recording ON eeg_annotations(recording_id);

-- Updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply updated_at trigger to relevant tables
CREATE TRIGGER update_projects_updated_at BEFORE UPDATE ON projects
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_recordings_updated_at BEFORE UPDATE ON recordings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_analyses_updated_at BEFORE UPDATE ON analyses
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Row Level Security (RLS) Policies

-- Enable RLS on all tables
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE recordings ENABLE ROW LEVEL SECURITY;
ALTER TABLE analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE export_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE eeg_annotations ENABLE ROW LEVEL SECURITY;

-- Projects policies
CREATE POLICY "Users can view projects they own or are members of"
  ON projects FOR SELECT
  USING (
    owner_id = auth.uid() OR
    EXISTS (
      SELECT 1 FROM project_members
      WHERE project_members.project_id = projects.id
      AND project_members.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can create their own projects"
  ON projects FOR INSERT
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Project owners can update their projects"
  ON projects FOR UPDATE
  USING (owner_id = auth.uid());

CREATE POLICY "Project owners can delete their projects"
  ON projects FOR DELETE
  USING (owner_id = auth.uid());

-- Project members policies (simplified to avoid recursion)
-- Users can view their own memberships
CREATE POLICY "Users can view their own memberships"
  ON project_members FOR SELECT
  USING (user_id = auth.uid());

-- Project owners can view all members of their projects
CREATE POLICY "Project owners can view all members"
  ON project_members FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = project_members.project_id
      AND projects.owner_id = auth.uid()
    )
  );

-- Project owners can add members
CREATE POLICY "Project owners can add members"
  ON project_members FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = project_members.project_id
      AND projects.owner_id = auth.uid()
    )
  );

-- Project owners can update members
CREATE POLICY "Project owners can update members"
  ON project_members FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = project_members.project_id
      AND projects.owner_id = auth.uid()
    )
  );

-- Project owners can delete members
CREATE POLICY "Project owners can delete members"
  ON project_members FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = project_members.project_id
      AND projects.owner_id = auth.uid()
    )
  );

-- Recordings policies
CREATE POLICY "Users can view recordings in their projects"
  ON recordings FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = recordings.project_id
      AND (
        projects.owner_id = auth.uid() OR
        EXISTS (
          SELECT 1 FROM project_members
          WHERE project_members.project_id = projects.id
          AND project_members.user_id = auth.uid()
        )
      )
    )
  );

CREATE POLICY "Users can upload recordings to their projects"
  ON recordings FOR INSERT
  WITH CHECK (
    uploaded_by = auth.uid() AND
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = recordings.project_id
      AND (
        projects.owner_id = auth.uid() OR
        EXISTS (
          SELECT 1 FROM project_members
          WHERE project_members.project_id = projects.id
          AND project_members.user_id = auth.uid()
          AND project_members.role IN ('owner', 'collaborator')
        )
      )
    )
  );

CREATE POLICY "Owners and collaborators can delete recordings"
  ON recordings FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM projects
      WHERE projects.id = recordings.project_id
      AND (
        projects.owner_id = auth.uid() OR
        EXISTS (
          SELECT 1 FROM project_members
          WHERE project_members.project_id = projects.id
          AND project_members.user_id = auth.uid()
          AND project_members.role IN ('owner', 'collaborator')
        )
      )
    )
  );

-- Analyses policies
CREATE POLICY "Users can view analyses for recordings they have access to"
  ON analyses FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM recordings
      JOIN projects ON recordings.project_id = projects.id
      WHERE recordings.id = analyses.recording_id
      AND (
        projects.owner_id = auth.uid() OR
        EXISTS (
          SELECT 1 FROM project_members
          WHERE project_members.project_id = projects.id
          AND project_members.user_id = auth.uid()
        )
      )
    )
  );

-- Writes: project editors create/delete, any member may update (status, settings, AI
-- interpretation). Server-side jobs use the service role, which bypasses RLS. Never add a
-- FOR ALL USING (true) policy here: without TO <role> it also applies to the public anon key.
-- (Same as supabase/migrations/restrict_analyses_rls_to_project_members.sql.)

DROP POLICY IF EXISTS "Editors can create analyses" ON public.analyses;
CREATE POLICY "Editors can create analyses"
  ON public.analyses FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.recordings r
      JOIN public.projects p ON p.id = r.project_id
      WHERE r.id = analyses.recording_id
        AND (
          p.owner_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.project_members pm
            WHERE pm.project_id = p.id
              AND pm.user_id = auth.uid()
              AND pm.role IN ('owner', 'collaborator')
          )
        )
    )
  );

DROP POLICY IF EXISTS "Members can update analyses" ON public.analyses;
CREATE POLICY "Members can update analyses"
  ON public.analyses FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.recordings r
      JOIN public.projects p ON p.id = r.project_id
      WHERE r.id = analyses.recording_id
        AND (
          p.owner_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.project_members pm
            WHERE pm.project_id = p.id AND pm.user_id = auth.uid()
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.recordings r
      JOIN public.projects p ON p.id = r.project_id
      WHERE r.id = analyses.recording_id
        AND (
          p.owner_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.project_members pm
            WHERE pm.project_id = p.id AND pm.user_id = auth.uid()
          )
        )
    )
  );

DROP POLICY IF EXISTS "Editors can delete analyses" ON public.analyses;
CREATE POLICY "Editors can delete analyses"
  ON public.analyses FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.recordings r
      JOIN public.projects p ON p.id = r.project_id
      WHERE r.id = analyses.recording_id
        AND (
          p.owner_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.project_members pm
            WHERE pm.project_id = p.id
              AND pm.user_id = auth.uid()
              AND pm.role IN ('owner', 'collaborator')
          )
        )
    )
  );

-- Export logs policies
CREATE POLICY "Users can view their own export logs"
  ON export_logs FOR SELECT
  USING (
    exported_by = auth.uid() OR
    EXISTS (
      SELECT 1 FROM analyses
      JOIN recordings ON analyses.recording_id = recordings.id
      JOIN projects ON recordings.project_id = projects.id
      WHERE analyses.id = export_logs.analysis_id
      AND (
        projects.owner_id = auth.uid() OR
        EXISTS (
          SELECT 1 FROM project_members
          WHERE project_members.project_id = projects.id
          AND project_members.user_id = auth.uid()
        )
      )
    )
  );

CREATE POLICY "Users can create export logs"
  ON export_logs FOR INSERT
  WITH CHECK (exported_by = auth.uid());

-- EEG annotations policies
CREATE POLICY "Users can view annotations for recordings they have access to"
  ON eeg_annotations FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM recordings
      JOIN projects ON recordings.project_id = projects.id
      WHERE recordings.id = eeg_annotations.recording_id
      AND (
        projects.owner_id = auth.uid() OR
        EXISTS (
          SELECT 1 FROM project_members
          WHERE project_members.project_id = projects.id
          AND project_members.user_id = auth.uid()
        )
      )
    )
  );

CREATE POLICY "Users can create annotations for recordings they have access to"
  ON eeg_annotations FOR INSERT
  WITH CHECK (
    created_by = auth.uid() AND
    EXISTS (
      SELECT 1 FROM recordings
      JOIN projects ON recordings.project_id = projects.id
      WHERE recordings.id = eeg_annotations.recording_id
      AND (
        projects.owner_id = auth.uid() OR
        EXISTS (
          SELECT 1 FROM project_members
          WHERE project_members.project_id = projects.id
          AND project_members.user_id = auth.uid()
          AND project_members.role IN ('owner', 'collaborator')
        )
      )
    )
  );

CREATE POLICY "Users can delete their own annotations"
  ON eeg_annotations FOR DELETE
  USING (created_by = auth.uid());

-- Storage buckets policies (to be configured in Supabase dashboard)
-- Create these buckets in the Supabase Storage UI:
-- 1. recordings (private)
-- 2. visuals (private)
-- 3. exports (private)

-- Storage policies can be configured via:
-- INSERT INTO storage.buckets (id, name, public) VALUES ('recordings', 'recordings', false);
-- INSERT INTO storage.buckets (id, name, public) VALUES ('visuals', 'visuals', false);
-- INSERT INTO storage.buckets (id, name, public) VALUES ('exports', 'exports', false);

-- Session sharing (same as supabase/migrations/add_recording_shares.sql). Supabase only: it relies on
-- auth.users and the service role, so the Docker/local-auth mode does not use it.
CREATE TABLE IF NOT EXISTS public.recording_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recording_id UUID NOT NULL REFERENCES public.recordings(id) ON DELETE CASCADE,
  -- always stored trimmed and lower-cased; matched against the recipient's confirmed account email
  recipient_email TEXT NOT NULL CHECK (recipient_email = lower(btrim(recipient_email)) AND recipient_email LIKE '%_@_%'),
  shared_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shared_by_email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (recording_id, recipient_email)
);

CREATE INDEX IF NOT EXISTS idx_recording_shares_recipient ON public.recording_shares(recipient_email);
CREATE INDEX IF NOT EXISTS idx_recording_shares_shared_by ON public.recording_shares(shared_by, created_at);

ALTER TABLE public.recording_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recording_shares FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.recording_shares TO service_role;

-- Does an account exist for this address? Used to send someone opening a share link to sign-in or
-- to sign-up. Service role only: it must never be callable from a browser.
CREATE OR REPLACE FUNCTION public.email_has_account(p_email TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM auth.users u WHERE lower(u.email) = lower(btrim(p_email)));
$$;

REVOKE ALL ON FUNCTION public.email_has_account(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_has_account(TEXT) TO service_role;

-- Project sharing (same as supabase/migrations/add_project_shares.sql)
CREATE TABLE IF NOT EXISTS public.project_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL CHECK (recipient_email = lower(btrim(recipient_email)) AND recipient_email LIKE '%_@_%'),
  shared_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shared_by_email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, recipient_email)
);

CREATE INDEX IF NOT EXISTS idx_project_shares_recipient ON public.project_shares(recipient_email);
CREATE INDEX IF NOT EXISTS idx_project_shares_shared_by ON public.project_shares(shared_by, created_at);

ALTER TABLE public.project_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_shares FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.project_shares TO service_role;
