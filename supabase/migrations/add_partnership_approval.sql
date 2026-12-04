-- Partnership agreement length and the day Meta first shows the
-- creator's account-level permission as APPROVED.
--
-- Additive. Does not rewrite existing rows. A null agreement length
-- leaves the stored usage_end_date as the stop date. Ad-code rows are
-- not polled. Whitelist rows with no end date and no length stay out
-- of polling and alerts.
--
-- meta_permission_created_time is Meta's permission_created_time.
-- It is not the day the creator accepted.
-- permission_accepted_on is the UTC day this app first saw APPROVED,
-- or an admin correction.
--
-- Apply in the Supabase SQL editor. Deploy does not apply this file.
--
-- RLS matches usage_notices: current_user_is_admin() or
-- brand_id = current_user_brand_id(). The hourly cron writes the sync
-- table with the service role. Authenticated can read it and cannot write.

ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS agreement_length_days integer,
  ADD COLUMN IF NOT EXISTS permission_accepted_on date,
  ADD COLUMN IF NOT EXISTS permission_status text,
  ADD COLUMN IF NOT EXISTS meta_permission_created_time timestamptz,
  ADD COLUMN IF NOT EXISTS permission_accepted_source text;

ALTER TABLE public.submissions
  DROP CONSTRAINT IF EXISTS submissions_agreement_length_days_check;

ALTER TABLE public.submissions
  ADD CONSTRAINT submissions_agreement_length_days_check
  CHECK (
    agreement_length_days IS NULL
    OR (agreement_length_days >= 1 AND agreement_length_days <= 3650)
  );

ALTER TABLE public.submissions
  DROP CONSTRAINT IF EXISTS submissions_permission_accepted_source_check;

ALTER TABLE public.submissions
  ADD CONSTRAINT submissions_permission_accepted_source_check
  CHECK (
    permission_accepted_source IS NULL
    OR permission_accepted_source IN ('meta', 'manual')
  );

COMMENT ON COLUMN public.submissions.agreement_length_days IS
  'Days after the creator accepts. The stop date is permission_accepted_on plus this many days.';

COMMENT ON COLUMN public.submissions.permission_accepted_on IS
  'UTC day Melch.Cloud first saw Meta permission_status APPROVED, or an admin correction.';

COMMENT ON COLUMN public.submissions.meta_permission_created_time IS
  'Meta permission_created_time, stored raw. Not the accept day.';

CREATE TABLE IF NOT EXISTS public.partnership_approval_sync (
  brand_id uuid PRIMARY KEY REFERENCES public.brands(id) ON DELETE CASCADE,
  ig_user_id text,
  last_error text,
  last_checked_at timestamptz,
  last_ok_at timestamptz
);

ALTER TABLE public.partnership_approval_sync ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.partnership_approval_sync FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.partnership_approval_sync TO authenticated;
GRANT ALL ON TABLE public.partnership_approval_sync TO service_role;

DROP POLICY IF EXISTS "Tenant read partnership approval sync" ON public.partnership_approval_sync;
CREATE POLICY "Tenant read partnership approval sync"
  ON public.partnership_approval_sync
  FOR SELECT
  TO authenticated
  USING (public.current_user_is_admin() OR brand_id = public.current_user_brand_id());

-- ROLLBACK (do not run with the statements above)
-- DROP POLICY IF EXISTS "Tenant read partnership approval sync" ON public.partnership_approval_sync;
-- DROP TABLE IF EXISTS public.partnership_approval_sync;
-- ALTER TABLE public.submissions DROP CONSTRAINT IF EXISTS submissions_permission_accepted_source_check;
-- ALTER TABLE public.submissions DROP CONSTRAINT IF EXISTS submissions_agreement_length_days_check;
-- ALTER TABLE public.submissions
--   DROP COLUMN IF EXISTS agreement_length_days,
--   DROP COLUMN IF EXISTS permission_accepted_on,
--   DROP COLUMN IF EXISTS permission_status,
--   DROP COLUMN IF EXISTS meta_permission_created_time,
--   DROP COLUMN IF EXISTS permission_accepted_source;
