-- Retry columns for undelivered creative submission webhooks.
-- Safe if add_submission_webhook_deliveries.sql already created the table
-- without these columns. Deploy does not apply this file.

ALTER TABLE public.submission_webhook_deliveries
  ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS last_attempt_at timestamptz,
  ADD COLUMN IF NOT EXISTS retry_lock_until timestamptz;

CREATE INDEX IF NOT EXISTS submission_webhook_deliveries_undelivered_idx
  ON public.submission_webhook_deliveries (claimed_at)
  WHERE delivered_at IS NULL;
