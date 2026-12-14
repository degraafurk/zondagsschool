alter table public.seasons
  add column invitation_start_date date;

update public.seasons
set invitation_start_date = start_date
where invitation_start_date is null;

alter table public.seasons
  alter column invitation_start_date set not null;
