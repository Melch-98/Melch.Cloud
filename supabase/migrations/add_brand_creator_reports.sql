-- Unlisted per-brand creator reports, brand report colors, and daily Meta ad insights.
-- Apply this in the Supabase SQL editor. Deploy does not apply it.
-- Safe to run more than once.
--
-- Reports read meta_ad_insights_daily. They do not call Meta on page view.
-- brand_report_links and the insights tables are service-role only.
-- Theme columns on brands are readable by signed-in users (same pattern as the
-- other public brand columns) and writable only through the admin API.

ALTER TABLE public.brands
  ADD COLUMN IF NOT EXISTS report_bg text,
  ADD COLUMN IF NOT EXISTS report_surface text,
  ADD COLUMN IF NOT EXISTS report_text text,
  ADD COLUMN IF NOT EXISTS report_muted text,
  ADD COLUMN IF NOT EXISTS report_accent text,
  ADD COLUMN IF NOT EXISTS report_chart_trybe text,
  ADD COLUMN IF NOT EXISTS report_chart_ugc text,
  ADD COLUMN IF NOT EXISTS report_chart_other text,
  ADD COLUMN IF NOT EXISTS report_good text,
  ADD COLUMN IF NOT EXISTS report_bad text,
  ADD COLUMN IF NOT EXISTS report_display_font text;

ALTER TABLE public.brands DROP CONSTRAINT IF EXISTS brands_report_bg_hex;
ALTER TABLE public.brands ADD CONSTRAINT brands_report_bg_hex
  CHECK (report_bg IS NULL OR report_bg ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE public.brands DROP CONSTRAINT IF EXISTS brands_report_surface_hex;
ALTER TABLE public.brands ADD CONSTRAINT brands_report_surface_hex
  CHECK (report_surface IS NULL OR report_surface ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE public.brands DROP CONSTRAINT IF EXISTS brands_report_text_hex;
ALTER TABLE public.brands ADD CONSTRAINT brands_report_text_hex
  CHECK (report_text IS NULL OR report_text ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE public.brands DROP CONSTRAINT IF EXISTS brands_report_muted_hex;
ALTER TABLE public.brands ADD CONSTRAINT brands_report_muted_hex
  CHECK (report_muted IS NULL OR report_muted ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE public.brands DROP CONSTRAINT IF EXISTS brands_report_accent_hex;
ALTER TABLE public.brands ADD CONSTRAINT brands_report_accent_hex
  CHECK (report_accent IS NULL OR report_accent ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE public.brands DROP CONSTRAINT IF EXISTS brands_report_chart_trybe_hex;
ALTER TABLE public.brands ADD CONSTRAINT brands_report_chart_trybe_hex
  CHECK (report_chart_trybe IS NULL OR report_chart_trybe ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE public.brands DROP CONSTRAINT IF EXISTS brands_report_chart_ugc_hex;
ALTER TABLE public.brands ADD CONSTRAINT brands_report_chart_ugc_hex
  CHECK (report_chart_ugc IS NULL OR report_chart_ugc ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE public.brands DROP CONSTRAINT IF EXISTS brands_report_chart_other_hex;
ALTER TABLE public.brands ADD CONSTRAINT brands_report_chart_other_hex
  CHECK (report_chart_other IS NULL OR report_chart_other ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE public.brands DROP CONSTRAINT IF EXISTS brands_report_good_hex;
ALTER TABLE public.brands ADD CONSTRAINT brands_report_good_hex
  CHECK (report_good IS NULL OR report_good ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE public.brands DROP CONSTRAINT IF EXISTS brands_report_bad_hex;
ALTER TABLE public.brands ADD CONSTRAINT brands_report_bad_hex
  CHECK (report_bad IS NULL OR report_bad ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE public.brands DROP CONSTRAINT IF EXISTS brands_report_display_font_check;
ALTER TABLE public.brands ADD CONSTRAINT brands_report_display_font_check
  CHECK (
    report_display_font IS NULL OR report_display_font IN (
      'poppins', 'inter', 'playfair', 'dm-sans', 'source-serif'
    )
  );

GRANT SELECT (
  report_bg,
  report_surface,
  report_text,
  report_muted,
  report_accent,
  report_chart_trybe,
  report_chart_ugc,
  report_chart_other,
  report_good,
  report_bad,
  report_display_font
) ON TABLE public.brands TO authenticated;

CREATE TABLE IF NOT EXISTS public.brand_report_links (
  brand_id uuid PRIMARY KEY REFERENCES public.brands(id) ON DELETE CASCADE,
  token text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  rotated_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brand_report_links_token_format CHECK (token ~ '^[a-f0-9]{32}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS brand_report_links_token_uidx
  ON public.brand_report_links (token);

CREATE TABLE IF NOT EXISTS public.meta_ad_insights_daily (
  brand_id uuid NOT NULL REFERENCES public.brands(id) ON DELETE CASCADE,
  ad_id text NOT NULL,
  day date NOT NULL,
  ad_name text,
  spend numeric(14, 4) NOT NULL DEFAULT 0 CHECK (spend >= 0),
  impressions bigint NOT NULL DEFAULT 0 CHECK (impressions >= 0),
  outbound_clicks bigint NOT NULL DEFAULT 0 CHECK (outbound_clicks >= 0),
  purchases numeric(14, 4) NOT NULL DEFAULT 0 CHECK (purchases >= 0),
  purchase_value numeric(14, 4) NOT NULL DEFAULT 0 CHECK (purchase_value >= 0),
  cpm numeric(14, 4),
  currency text CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  synced_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (brand_id, ad_id, day)
);

CREATE INDEX IF NOT EXISTS meta_ad_insights_daily_brand_day_idx
  ON public.meta_ad_insights_daily (brand_id, day);

CREATE TABLE IF NOT EXISTS public.meta_ad_insights_sync (
  brand_id uuid PRIMARY KEY REFERENCES public.brands(id) ON DELETE CASCADE,
  account_id text,
  backfill_cursor date,
  backfill_complete boolean NOT NULL DEFAULT false,
  last_success_at timestamptz,
  last_error text,
  last_error_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.brand_report_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meta_ad_insights_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meta_ad_insights_sync ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.brand_report_links FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.meta_ad_insights_daily FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.meta_ad_insights_sync FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.brand_report_links TO service_role;
GRANT ALL ON TABLE public.meta_ad_insights_daily TO service_role;
GRANT ALL ON TABLE public.meta_ad_insights_sync TO service_role;
