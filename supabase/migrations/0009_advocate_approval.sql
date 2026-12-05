-- New accounts wait for the administrator to check their Bar Council enrolment before they can use the app.
alter table advocates add column enrolment_year integer;
alter table advocates add column approved_at timestamptz;

-- Everyone who already has an account was let in before this existed.
update advocates set approved_at = now() where approved_at is null;

-- One approved account per enrolment: approving a second account with the same number is refused.
create unique index advocates_enrolment_unique on advocates (lower(bar_council), lower(enrolment_number))
  where approved_at is not null and bar_council is not null and enrolment_number is not null;
