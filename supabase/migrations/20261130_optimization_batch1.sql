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

-- Rollback
-- GRANT SELECT ON public.daily_pnl TO anon;
-- Recreate "Anon read daily_pnl" from backup. The USING clause is not in this repo.
-- SELECT cron.schedule('kick-pending-dropbox-syncs', '<schedule>', '<command>');
