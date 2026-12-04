-- usage_notices is created in add_partnership_ads.sql.
-- Default privileges on public tables also grant INSERT, DELETE, and
-- TRUNCATE to authenticated. GRANT SELECT, UPDATE does not remove those.
-- The hourly cron writes notices with the service role. A signed-in user
-- may read notices and mark one read. They cannot insert, delete, or
-- truncate the table. Anon cannot either.
--
-- Apply after add_partnership_ads.sql. Deploy does not apply this file.

REVOKE INSERT, DELETE, TRUNCATE ON TABLE public.usage_notices FROM authenticated, anon;

-- ROLLBACK (do not run with the statement above)
-- GRANT INSERT, DELETE, TRUNCATE ON TABLE public.usage_notices TO authenticated;
