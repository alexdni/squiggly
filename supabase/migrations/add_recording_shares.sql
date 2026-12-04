-- Share a single recording ("session") with one person by email address. View only.
--
-- Deliberately NO row-level policies and no grants to anon/authenticated: browsers and OAuth
-- client tokens cannot read or write this table at all. Only server code holding the service role
-- touches it (lib/server/shares.ts), after it has authorized the signed-in user. The existing
-- policies on recordings and analyses are unchanged; a recipient's reads go through the server.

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
