-- Re-pull daily ad insights again.
-- The previous parser treated a missing 7d_click key as Meta's default `value`.
-- Meta omits 7d_click when an ad-day had only non-click purchases, so those
-- view-through purchases were stored. Raw actions were not kept.
-- Upserts are idempotent on (brand_id, ad_id, day).
-- Re-applying reset_ad_insights_backfill_7d_click.sql does the same reset.
-- This file is the explicit second reset. Apply it after the parser fix is deployed.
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
