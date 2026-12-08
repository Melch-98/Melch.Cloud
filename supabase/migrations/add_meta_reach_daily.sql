-- Daily Meta account reach and total spend for the New Reach vs Spend chart.
-- One row per brand per day. Reach is that day's unique people, not a sum.
-- new_reach is Meta's user_segment_key new-audience bucket when the breakdown
-- returned. Null means the breakdown did not return, which is not zero new people.
--
-- Apply this in the Supabase SQL editor. Deploy does not apply it.
-- The cron writes with the service role. The browser can read, not write.

CREATE TABLE IF NOT EXISTS public.meta_reach_daily (
  brand_id uuid NOT NULL REFERENCES public.brands(id) ON DELETE CASCADE,
  day date NOT NULL,
  spend numeric(14, 2) NOT NULL CHECK (spend >= 0),
  total_reach bigint NOT NULL CHECK (total_reach >= 0),
  new_reach bigint CHECK (new_reach IS NULL OR new_reach >= 0),
  currency text CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  synced_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (brand_id, day)
);

CREATE TABLE IF NOT EXISTS public.meta_reach_sync (
  brand_id uuid PRIMARY KEY REFERENCES public.brands(id) ON DELETE CASCADE,
  account_id text,
  reach_kind text CHECK (reach_kind IS NULL OR reach_kind IN ('new_segment', 'total')),
  backfill_cursor date,
  backfill_complete boolean NOT NULL DEFAULT false,
  last_success_at timestamptz,
  last_error text,
  last_error_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.meta_reach_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meta_reach_sync ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.meta_reach_daily FROM anon, authenticated;
REVOKE ALL ON TABLE public.meta_reach_sync FROM anon, authenticated;
GRANT SELECT ON TABLE public.meta_reach_daily TO authenticated;
GRANT SELECT ON TABLE public.meta_reach_sync TO authenticated;
GRANT ALL ON TABLE public.meta_reach_daily TO service_role;
GRANT ALL ON TABLE public.meta_reach_sync TO service_role;

DROP POLICY IF EXISTS "admins read meta reach" ON public.meta_reach_daily;
CREATE POLICY "admins read meta reach"
  ON public.meta_reach_daily
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users_profile
      WHERE users_profile.id = auth.uid()
        AND users_profile.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "brand readers read own meta reach" ON public.meta_reach_daily;
CREATE POLICY "brand readers read own meta reach"
  ON public.meta_reach_daily
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users_profile
      WHERE users_profile.id = auth.uid()
        AND users_profile.role IN ('founder', 'strategist')
        AND users_profile.brand_id = meta_reach_daily.brand_id
    )
  );

DROP POLICY IF EXISTS "admins read meta reach sync" ON public.meta_reach_sync;
CREATE POLICY "admins read meta reach sync"
  ON public.meta_reach_sync
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users_profile
      WHERE users_profile.id = auth.uid()
        AND users_profile.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "brand readers read own meta reach sync" ON public.meta_reach_sync;
CREATE POLICY "brand readers read own meta reach sync"
  ON public.meta_reach_sync
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users_profile
      WHERE users_profile.id = auth.uid()
        AND users_profile.role IN ('founder', 'strategist')
        AND users_profile.brand_id = meta_reach_sync.brand_id
    )
  );
