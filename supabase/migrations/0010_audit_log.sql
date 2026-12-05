-- A record of security-relevant events (sign-ins, failed sign-ins, exports, password changes, account deletion),
-- so the administrator can investigate and each person can see their own recent sign-ins.
-- No foreign keys on purpose: the record of a deleted account must outlive it. It holds no names or client data.
create table if not exists audit_log (
  id          uuid primary key default gen_random_uuid(),
  at          timestamptz not null default now(),
  actor_id    uuid,          -- who did it (null for a failed sign-in)
  advocate_id uuid,          -- whose practice it touched
  action      text not null, -- sign_in, sign_in_failed, sign_up, password_changed, data_export, account_deleted
  detail      text,          -- e.g. a short hash of the username tried, never a password
  ip          text
);
create index if not exists audit_log_actor_idx on audit_log (actor_id, at desc);
create index if not exists audit_log_at_idx on audit_log (at desc);

alter table audit_log enable row level security; -- no policies: the public API sees nothing
do $$
begin
  if to_regclass('auth.users') is null then return; end if;   -- Supabase only
  execute 'revoke all on table public.audit_log from anon, authenticated';
end $$;
