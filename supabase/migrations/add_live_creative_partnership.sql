-- Partnership flag on live_creatives. Additive and nullable.
-- Apply in the Supabase SQL editor. Deploy does not apply it.
-- Existing rows stay null until the sync or the partnership-ads backfill writes them.
--
-- is_partnership_ad is true when Meta's creative has an Instagram sponsor id
-- or a Facebook sponsor page id. creator_ig_user_id is the creator account on
-- object_story_spec. creator_handle_source is instagram when that id's username
-- was readable, or ad_name when the handle was taken from the ad name.

ALTER TABLE public.live_creatives
  ADD COLUMN IF NOT EXISTS is_partnership_ad boolean,
  ADD COLUMN IF NOT EXISTS creator_ig_user_id text,
  ADD COLUMN IF NOT EXISTS creator_handle text,
  ADD COLUMN IF NOT EXISTS creator_handle_source text;

ALTER TABLE public.live_creatives DROP CONSTRAINT IF EXISTS live_creatives_handle_source_check;
ALTER TABLE public.live_creatives ADD CONSTRAINT live_creatives_handle_source_check CHECK (
  creator_handle_source IS NULL OR creator_handle_source IN ('instagram', 'ad_name')
);

CREATE INDEX IF NOT EXISTS live_creatives_partnership_idx
  ON public.live_creatives (brand_id, creator_handle)
  WHERE is_partnership_ad IS TRUE;
