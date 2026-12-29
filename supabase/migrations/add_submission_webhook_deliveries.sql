-- Once-only claim for per-brand creative submission webhooks.
-- One row per submission. The unique primary key is the lock: a second
-- insert for the same submission fails, so concurrent sync-drive, cron
-- retry, and admin retry cannot emit a second event.
--
-- Service role only. The browser never reads or writes this table.
-- URLs and HMAC secrets stay in Vercel environment variables, not here.
--
-- Apply in the Supabase SQL editor. Deploy does not apply this file.
-- Existing synced submissions are not backfilled.

CREATE TABLE IF NOT EXISTS public.submission_webhook_deliveries (
  submission_id uuid PRIMARY KEY REFERENCES public.submissions(id) ON DELETE CASCADE,
  brand_id uuid NOT NULL REFERENCES public.brands(id) ON DELETE CASCADE,
  event_id uuid NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz,
  last_status integer,
  last_error text
);

CREATE INDEX IF NOT EXISTS submission_webhook_deliveries_brand_idx
  ON public.submission_webhook_deliveries (brand_id, claimed_at DESC);

ALTER TABLE public.submission_webhook_deliveries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.submission_webhook_deliveries FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.submission_webhook_deliveries TO service_role;
