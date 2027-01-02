-- 018_user_sessions_email.sql
-- The app saves the user's email with each session (since 2026-06-05), but the
-- column was only ever added to production by hand. Without it the save fails,
-- so sign-ins cannot be restored from the cookie.

ALTER TABLE public.user_sessions ADD COLUMN IF NOT EXISTS email text;
