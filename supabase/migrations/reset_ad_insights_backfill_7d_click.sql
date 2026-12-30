-- Re-pull daily ad insights so purchases use the 7-day click window.
-- The first sync stored Meta's default action `value`, which includes view-through.
-- Raw actions were not kept, so the rows have to be fetched again.
-- Upserts are idempotent on (brand_id, ad_id, day).
-- Apply this in the Supabase SQL editor after the parser fix is deployed.
-- Deploy does not apply it. Safe to run more than once.

UPDATE public.meta_ad_insights_sync
SET
  backfill_cursor = NULL,
  backfill_complete = false,
  last_success_at = NULL,
  last_error = NULL,
  last_error_at = NULL,
  updated_at = now()
WHERE backfill_complete IS TRUE
   OR backfill_cursor IS NOT NULL
   OR last_success_at IS NOT NULL;
