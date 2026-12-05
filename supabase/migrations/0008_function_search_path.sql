-- Supabase security advisor: set_updated_at had no fixed search_path. It only touches NEW, so an empty path is safe.
alter function public.set_updated_at() set search_path = '';
