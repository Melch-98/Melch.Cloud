-- Diagnostics for the hourly partnership approval read.
-- Nullable and additive. Existing rows stay as they are.
-- Scope columns store scope names only. meta_error_message is scrubbed
-- and must not contain an access token. last_checked_at is the check time.
--
-- Apply in the Supabase SQL editor. Deploy does not apply this file.

ALTER TABLE public.partnership_approval_sync
  ADD COLUMN IF NOT EXISTS scope_source text,
  ADD COLUMN IF NOT EXISTS scopes_granted text[],
  ADD COLUMN IF NOT EXISTS scopes_missing text[],
  ADD COLUMN IF NOT EXISTS resolution jsonb,
  ADD COLUMN IF NOT EXISTS meta_error_code integer,
  ADD COLUMN IF NOT EXISTS meta_error_message text;

COMMENT ON COLUMN public.partnership_approval_sync.scopes_granted IS
  'Scope names from /me/permissions or /debug_token. Never a token.';
COMMENT ON COLUMN public.partnership_approval_sync.scopes_missing IS
  'Required scope names that were not granted.';
COMMENT ON COLUMN public.partnership_approval_sync.resolution IS
  'Counts and ids from each Instagram resolution step. No access token.';
COMMENT ON COLUMN public.partnership_approval_sync.meta_error_message IS
  'Scrubbed Meta error message. No access token.';

-- ROLLBACK (do not run with the statements above)
-- ALTER TABLE public.partnership_approval_sync
--   DROP COLUMN IF EXISTS scope_source,
--   DROP COLUMN IF EXISTS scopes_granted,
--   DROP COLUMN IF EXISTS scopes_missing,
--   DROP COLUMN IF EXISTS resolution,
--   DROP COLUMN IF EXISTS meta_error_code,
--   DROP COLUMN IF EXISTS meta_error_message;
