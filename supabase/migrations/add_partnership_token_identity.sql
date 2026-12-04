-- Non-secret identity of the partnership Meta token (META_PARTNERSHIP_TOKEN).
-- Nullable and additive. Does not store the token.
--
-- Apply in the Supabase SQL editor. Deploy does not apply this file.

ALTER TABLE public.partnership_approval_sync
  ADD COLUMN IF NOT EXISTS token_identity jsonb;

COMMENT ON COLUMN public.partnership_approval_sync.token_identity IS
  'debug_token type, app_id, application, expires_at, is_valid, and granular_scopes target ids. No access token.';

-- ROLLBACK (do not run with the statements above)
-- ALTER TABLE public.partnership_approval_sync
--   DROP COLUMN IF EXISTS token_identity;
