-- Drop the seasonal pacing tables. No application code reads them.
-- Also unschedule any pg_cron job whose command is only for that pacing
-- page, Shopify ingestion, or Triple Whale. Shop order tables, daily_pnl,
-- and brand credential columns stay. Apply this in the Supabase SQL editor.
-- This file is not applied by the app deploy.

DO $$
DECLARE
  job_id bigint;
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RETURN;
  END IF;
  FOR job_id IN
    SELECT jobid
    FROM cron.job
    WHERE command ILIKE '%bfcm%'
       OR command ILIKE '%shopify%'
       OR command ILIKE '%triplewhale%'
       OR command ILIKE '%triple_whale%'
  LOOP
    PERFORM cron.unschedule(job_id);
  END LOOP;
END $$;

DROP TABLE IF EXISTS public.bfcm_hour_notes;
DROP TABLE IF EXISTS public.bfcm_goals;
