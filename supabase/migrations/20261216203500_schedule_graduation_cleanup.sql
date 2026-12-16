create extension if not exists pg_cron with schema pg_catalog;

create or replace function app_private.archive_graduated_children_from_ended_season()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_season_id uuid;
  v_start_year integer;
  v_archived integer := 0;
begin
  select s.id, extract(year from s.start_date)::integer
    into v_season_id, v_start_year
  from public.seasons s
  where s.end_date <= current_date
  order by s.end_date desc
  limit 1;

  if v_season_id is null then
    return 0;
  end if;

  update public.children c
  set is_active = false, updated_at = now()
  where c.is_active
    and not exists (
      select 1
      from public.enrollments later_enrollment
      join public.seasons later_season on later_season.id = later_enrollment.season_id
      join public.seasons completed_season on completed_season.id = v_season_id
      where later_enrollment.child_id = c.id
        and later_season.start_date > completed_season.start_date
    )
    and (
      exists (
        select 1
        from public.enrollments e
        where e.child_id = c.id
          and e.season_id = v_season_id
          and e.actual_grade = 8
      )
      or extract(year from age(make_date(v_start_year, 9, 30), c.birth_date)) = 11
    );

  get diagnostics v_archived = row_count;
  return v_archived;
end;
$$;

revoke all on function app_private.archive_graduated_children_from_ended_season() from public, anon, authenticated;

select cron.schedule(
  'archive-graduated-grade-eight-children',
  '0 2 * * *',
  'select app_private.archive_graduated_children_from_ended_season();'
);


