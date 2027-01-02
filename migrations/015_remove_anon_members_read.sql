-- 015_remove_anon_members_read.sql
-- Stop signed-out visitors reading the members table.
--
-- Problem: two SELECT policies gave the anon role every row and column of
-- members (names, emails, roles, super admin flag, auth user ids). The anon key
-- ships in the site's JavaScript, so anyone could read the list.
--
-- IMPORTANT: deploy the matching app change first. Older versions of the app
-- look up the email in members before sending a sign-in code, and load members
-- before restoring a saved session. Both fail once these policies are gone.

BEGIN;

DROP POLICY IF EXISTS "Allow public to see member names" ON public.members;
DROP POLICY IF EXISTS "punlic_access_policy" ON public.members;

-- Signed-in users still need the full list. Recreated so this migration cannot
-- leave an environment without it.
DROP POLICY IF EXISTS "authenticated users can read members" ON public.members;
CREATE POLICY "authenticated users can read members"
  ON public.members
  FOR SELECT
  TO authenticated
  USING (true);

-- Policies have no effect unless RLS is on.
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;

COMMIT;

-- Check afterwards. This should return 0:
--   BEGIN; SET LOCAL ROLE anon; SELECT count(*) FROM public.members; ROLLBACK;
