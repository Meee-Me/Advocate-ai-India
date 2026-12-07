-- Allow saved "dates and events" chronologies in the analyses table.
alter table analyses drop constraint if exists analyses_kind_check;
alter table analyses add constraint analyses_kind_check
  check (kind in ('summary','contract','judgment','research','translation','dates'));
