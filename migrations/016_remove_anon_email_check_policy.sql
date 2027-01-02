-- 016_remove_anon_email_check_policy.sql
-- Finish what 015 started: stop signed-out visitors reading members.
--
-- Production had a third SELECT policy for the anon role that was not in
-- schema.sql, so 015 missed it. It was meant for checking whether an email is
-- registered, but it exposed every row and column. Login no longer needs it.

DROP POLICY IF EXISTS "Allow anon to check email existence" ON public.members;

-- Check afterwards. This should return 0:
--   BEGIN; SET LOCAL ROLE anon; SELECT count(*) FROM public.members; ROLLBACK;
