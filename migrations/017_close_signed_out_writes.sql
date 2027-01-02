-- 017_close_signed_out_writes.sql
-- Stop signed-out visitors changing or deleting callings and votes.
--
-- 1. The old unprefixed callings and calling_hc_votes tables (replaced by the
--    prod_ and train_ tables in 003) still had policies open to everyone.
-- 2. The delete and archive functions are SECURITY DEFINER, so they bypass
--    table policies, and the anon role was allowed to run them.
--
-- The app uses only the _v2 functions, and only when signed in.

BEGIN;

DROP POLICY IF EXISTS "Allow all" ON public.callings;
DROP POLICY IF EXISTS "hc votes select all" ON public.calling_hc_votes;
DROP POLICY IF EXISTS "hc votes insert all" ON public.calling_hc_votes;
DROP POLICY IF EXISTS "hc votes update all" ON public.calling_hc_votes;
DROP POLICY IF EXISTS "hc votes delete all" ON public.calling_hc_votes;

-- Without RLS, dropping the policies would open the tables, not close them.
ALTER TABLE public.callings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calling_hc_votes ENABLE ROW LEVEL SECURITY;

-- Functions the app uses: signed-in users only. PUBLIC has to be revoked too,
-- because Postgres lets everyone run new functions by default.
REVOKE EXECUTE ON FUNCTION public.delete_calling_permanently_v2(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.move_calling_to_archive_v2(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_calling_permanently_v2(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.move_calling_to_archive_v2(uuid, text) TO authenticated, service_role;

-- Old functions for the unprefixed tables: no longer used by the app.
REVOKE EXECUTE ON FUNCTION public.delete_calling_permanently(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_callings_permanently(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.move_calling_to_archive(uuid) FROM PUBLIC, anon, authenticated;

COMMIT;

-- Check afterwards. Every value should be false except signed_in on the two
-- _v2 functions:
--   SELECT p.proname,
--          has_function_privilege('anon', p.oid, 'EXECUTE') AS signed_out,
--          has_function_privilege('authenticated', p.oid, 'EXECUTE') AS signed_in
--   FROM pg_proc p
--   WHERE p.pronamespace = 'public'::regnamespace
--     AND p.proname IN ('delete_calling_permanently', 'delete_callings_permanently',
--                       'move_calling_to_archive', 'delete_calling_permanently_v2',
--                       'move_calling_to_archive_v2');
