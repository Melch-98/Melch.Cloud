-- Partnership ads live on the same submissions rows as the creative queue
-- (is_whitelist = true) with a few extra columns, plus one in-app notice
-- row per batch per expiry milestone.
--
-- Additive. Does not rewrite existing rows and does not mark a null
-- usage_end_date as perpetual. Existing whitelist batches stay as they are:
-- usage_perpetual defaults to false, partnership_delivery stays null.
-- There is no expiry email column. Notices are in-app only.
--
-- Apply in the Supabase SQL editor. Deploy does not apply this file.
--
-- RLS assumption, read from the live database on 2026-12-04:
--   submissions policies are "Tenant read/insert/update/delete submissions".
--   Each one allows the row when current_user_is_admin() is true, or when
--   brand_id = current_user_brand_id().
--   current_user_is_admin() is SECURITY DEFINER and true when
--   users_profile.role = 'admin' for auth.uid().
--   current_user_brand_id() is SECURITY DEFINER and returns that profile's
--   brand_id. A profile with no brand_id does not match another brand.
-- usage_notices uses that same rule: an admin reads and updates every brand;
-- everyone else only the brand on their profile. The hourly cron writes
-- notices with the service role, which bypasses RLS. The browser cannot insert.

ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS partnership_delivery text,
  ADD COLUMN IF NOT EXISTS ad_code text,
  ADD COLUMN IF NOT EXISTS usage_start_date date,
  ADD COLUMN IF NOT EXISTS rights_terms text,
  ADD COLUMN IF NOT EXISTS platform text DEFAULT 'meta',
  ADD COLUMN IF NOT EXISTS meta_ad_ids text[],
  ADD COLUMN IF NOT EXISTS usage_perpetual boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS product_name text;

-- product_name is the batch product for a partnership, including a code-only
-- batch that has no submission_files row. File rows keep their own product_name.

ALTER TABLE public.submissions
  DROP CONSTRAINT IF EXISTS submissions_partnership_delivery_check;

ALTER TABLE public.submissions
  ADD CONSTRAINT submissions_partnership_delivery_check
  CHECK (partnership_delivery IS NULL OR partnership_delivery IN ('files', 'ad_code'));

CREATE INDEX IF NOT EXISTS submissions_whitelist_status_idx
  ON public.submissions (batch_status, created_at DESC)
  WHERE is_whitelist IS TRUE;

CREATE TABLE IF NOT EXISTS public.usage_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.submissions(id) ON DELETE CASCADE,
  brand_id uuid NOT NULL REFERENCES public.brands(id) ON DELETE CASCADE,
  milestone text NOT NULL,
  due_date date NOT NULL,
  notified_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  CONSTRAINT usage_notices_milestone_check CHECK (milestone IN ('7d', '1d', '0d')),
  CONSTRAINT usage_notices_submission_milestone UNIQUE (submission_id, milestone)
);

CREATE INDEX IF NOT EXISTS usage_notices_brand_idx
  ON public.usage_notices (brand_id, notified_at DESC);

ALTER TABLE public.usage_notices ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.usage_notices FROM PUBLIC, anon;
GRANT SELECT, UPDATE ON TABLE public.usage_notices TO authenticated;
GRANT ALL ON TABLE public.usage_notices TO service_role;

DROP POLICY IF EXISTS "Tenant read usage notices" ON public.usage_notices;
CREATE POLICY "Tenant read usage notices"
  ON public.usage_notices
  FOR SELECT
  TO authenticated
  USING (public.current_user_is_admin() OR brand_id = public.current_user_brand_id());

DROP POLICY IF EXISTS "Tenant update usage notices" ON public.usage_notices;
CREATE POLICY "Tenant update usage notices"
  ON public.usage_notices
  FOR UPDATE
  TO authenticated
  USING (public.current_user_is_admin() OR brand_id = public.current_user_brand_id())
  WITH CHECK (public.current_user_is_admin() OR brand_id = public.current_user_brand_id());

-- ROLLBACK (do not run with the statements above)
-- DROP POLICY IF EXISTS "Tenant update usage notices" ON public.usage_notices;
-- DROP POLICY IF EXISTS "Tenant read usage notices" ON public.usage_notices;
-- DROP TABLE IF EXISTS public.usage_notices;
-- DROP INDEX IF EXISTS public.submissions_whitelist_status_idx;
-- ALTER TABLE public.submissions DROP CONSTRAINT IF EXISTS submissions_partnership_delivery_check;
-- ALTER TABLE public.submissions
--   DROP COLUMN IF EXISTS partnership_delivery,
--   DROP COLUMN IF EXISTS ad_code,
--   DROP COLUMN IF EXISTS usage_start_date,
--   DROP COLUMN IF EXISTS rights_terms,
--   DROP COLUMN IF EXISTS platform,
--   DROP COLUMN IF EXISTS meta_ad_ids,
--   DROP COLUMN IF EXISTS usage_perpetual,
--   DROP COLUMN IF EXISTS product_name;
