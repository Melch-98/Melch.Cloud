-- Not applied by deploy. Ops applies this file after merge.
-- No application code reads public.daily_pnl.

DROP POLICY IF EXISTS "Anon read daily_pnl" ON public.daily_pnl;

REVOKE SELECT ON public.daily_pnl FROM anon;

DO $$
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RETURN;
  END IF;
  IF EXISTS (
    SELECT 1 FROM cron.job WHERE jobname = 'kick-pending-dropbox-syncs'
  ) THEN
    PERFORM cron.unschedule('kick-pending-dropbox-syncs');
  END IF;
END $$;

-- Rollback. Leave these lines commented.
-- GRANT SELECT ON public.daily_pnl TO anon;
-- Recreate policy "Anon read daily_pnl" from a database backup. Its USING clause is not in this repo.
-- Restore the cron job from the schedule and command saved before this migration:
-- SELECT cron.schedule('kick-pending-dropbox-syncs', '<schedule>', '<command>');
