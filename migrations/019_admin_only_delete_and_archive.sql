-- 019_admin_only_delete_and_archive.sql
-- Enforce in the database that only admins can delete or archive callings.
--
-- The app only offers these to admins, but the database accepted them from any
-- signed-in member, in two ways:
-- 1. The delete and archive functions did not check who was calling them.
-- 2. Table policies allowed deleting callings, and changing or deleting archive
--    records, without using the functions at all.
--
-- The app always uses the functions, so it needs no change.

BEGIN;

-- Same rule as isAdminRole() in the app. service_role is for server scripts.
CREATE OR REPLACE FUNCTION public.can_remove_callings()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT COALESCE(auth.jwt() ->> 'role', '') = 'service_role'
    OR EXISTS (
      SELECT 1
      FROM public.members
      WHERE lower(trim(email)) = lower(trim(auth.jwt() ->> 'email'))
        AND lower(trim(role)) = 'admin'
    );
$$;

-- Only called from inside the functions below.
REVOKE EXECUTE ON FUNCTION public.can_remove_callings() FROM PUBLIC, anon, authenticated;

-- Unchanged apart from the admin check at the start.
CREATE OR REPLACE FUNCTION public.delete_calling_permanently_v2(row_id uuid, table_prefix text DEFAULT 'prod')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $_$
DECLARE
  table_name text;
  deleted_count integer;
BEGIN
  IF NOT public.can_remove_callings() THEN
    RAISE EXCEPTION 'Only admins can delete or archive callings'
      USING ERRCODE = '42501';
  END IF;

  IF table_prefix NOT IN ('prod', 'train') THEN
    RAISE EXCEPTION 'Invalid table prefix: %. Must be prod or train', table_prefix;
  END IF;

  table_name := table_prefix || '_callings';

  EXECUTE format('DELETE FROM public.%I WHERE id = $1', table_name) USING row_id;

  GET DIAGNOSTICS deleted_count = ROW_COUNT;

  IF deleted_count = 0 THEN
    RAISE EXCEPTION 'No calling found for id % in table %', row_id, table_name;
  END IF;
END;
$_$;

CREATE OR REPLACE FUNCTION public.move_calling_to_archive_v2(row_id uuid, table_prefix text DEFAULT 'prod')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $_$
DECLARE
  callings_table text;
  archive_table text;
  shared_cols text;
  inserted_count integer;
BEGIN
  IF NOT public.can_remove_callings() THEN
    RAISE EXCEPTION 'Only admins can delete or archive callings'
      USING ERRCODE = '42501';
  END IF;

  -- Validate prefix
  IF table_prefix NOT IN ('prod', 'train') THEN
    RAISE EXCEPTION 'Invalid table prefix: %. Must be prod or train', table_prefix;
  END IF;

  callings_table := table_prefix || '_callings';
  archive_table := table_prefix || '_archive';

  -- Build shared columns list
  SELECT string_agg(format('%I', c.column_name), ', ' ORDER BY c.ordinal_position)
    INTO shared_cols
  FROM information_schema.columns c
  JOIN information_schema.columns a
    ON a.table_schema = 'public'
   AND a.table_name = archive_table
   AND a.column_name = c.column_name
  WHERE c.table_schema = 'public'
    AND c.table_name = callings_table;

  IF shared_cols IS NULL THEN
    RAISE EXCEPTION 'No shared columns found between % and %', callings_table, archive_table;
  END IF;

  -- Insert into archive
  EXECUTE format(
    'INSERT INTO public.%I (%s) SELECT %s FROM public.%I WHERE id = $1',
    archive_table, shared_cols, shared_cols, callings_table
  ) USING row_id;

  GET DIAGNOSTICS inserted_count = ROW_COUNT;

  IF inserted_count = 0 THEN
    RAISE EXCEPTION 'No calling found for id % in table %', row_id, callings_table;
  END IF;

  -- Delete from callings
  EXECUTE format('DELETE FROM public.%I WHERE id = $1', callings_table) USING row_id;
END;
$_$;

-- prod_callings: signed-in users keep read, add and edit, but not delete.
DROP POLICY IF EXISTS "Allow authenticated users full access to prod_callings" ON public.prod_callings;
DROP POLICY IF EXISTS "Signed-in users can read prod_callings" ON public.prod_callings;
DROP POLICY IF EXISTS "Signed-in users can add prod_callings" ON public.prod_callings;
DROP POLICY IF EXISTS "Signed-in users can edit prod_callings" ON public.prod_callings;
CREATE POLICY "Signed-in users can read prod_callings" ON public.prod_callings
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Signed-in users can add prod_callings" ON public.prod_callings
  FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Signed-in users can edit prod_callings" ON public.prod_callings
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- prod_archive: read only. Only the archive function writes to it.
DROP POLICY IF EXISTS "Allow authenticated users to insert into prod_archive" ON public.prod_archive;
DROP POLICY IF EXISTS "Allow authenticated users to update prod_archive" ON public.prod_archive;
DROP POLICY IF EXISTS "Allow authenticated users to delete from prod_archive" ON public.prod_archive;

-- train_callings: signed-in users keep read, add and edit, but not delete.
DROP POLICY IF EXISTS "Allow authenticated users full access to train_callings" ON public.train_callings;
DROP POLICY IF EXISTS "Signed-in users can read train_callings" ON public.train_callings;
DROP POLICY IF EXISTS "Signed-in users can add train_callings" ON public.train_callings;
DROP POLICY IF EXISTS "Signed-in users can edit train_callings" ON public.train_callings;
CREATE POLICY "Signed-in users can read train_callings" ON public.train_callings
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Signed-in users can add train_callings" ON public.train_callings
  FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Signed-in users can edit train_callings" ON public.train_callings
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- train_archive: read only. Only the archive function writes to it.
DROP POLICY IF EXISTS "Allow authenticated users to insert into train_archive" ON public.train_archive;
DROP POLICY IF EXISTS "Allow authenticated users to update train_archive" ON public.train_archive;
DROP POLICY IF EXISTS "Allow authenticated users to delete from train_archive" ON public.train_archive;

-- Stop, and undo everything above, if another policy would still allow this.
DO $$
DECLARE
  leftover text;
BEGIN
  SELECT string_agg(format('%s: "%s" (%s)', tablename, policyname, cmd), ', ')
    INTO leftover
  FROM pg_policies
  WHERE schemaname = 'public'
    AND permissive = 'PERMISSIVE'
    AND (
      (tablename IN ('prod_callings', 'train_callings') AND cmd IN ('ALL', 'DELETE'))
      OR (tablename IN ('prod_archive', 'train_archive') AND cmd <> 'SELECT')
    );

  IF leftover IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected policies, nothing was changed: %', leftover;
  END IF;
END;
$$;

COMMIT;
