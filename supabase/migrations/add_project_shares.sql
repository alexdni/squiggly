-- Share a whole project with one person by email address. View only. Covers every recording in
-- the project, including ones added later. Same rules as recording_shares
-- (add_recording_shares.sql): no row-level policies and no grants to anon/authenticated, so only
-- server code holding the service role reads or writes it (lib/server/shares.ts).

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
