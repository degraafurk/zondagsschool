create or replace function public.forecast_new_season(p_season_start_date date)
returns table (
  school_id uuid,
  school_name text,
  grade smallint,
  expected_children bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cutoff_date date;
begin
  if p_season_start_date is null then
    raise exception 'A season start date is required.' using errcode = '22004';
  end if;

  if not public.can_view_new_season_forecast() then
    raise exception 'Only administrators and board members can view this forecast.' using errcode = '42501';
  end if;

  v_cutoff_date := make_date(extract(year from p_season_start_date)::integer, 9, 30);

  return query
  with grade_levels(grade) as (
    values (3::smallint), (4::smallint), (5::smallint), (6::smallint), (7::smallint), (8::smallint)
  ), expected as (
    select sch.id as school_id, expected_grade.grade, count(*)::bigint as expected_children
    from public.children c
    join public.streets st on st.id = c.street_id
    join public.schools sch on sch.id = st.school_id
    cross join lateral (
      select (extract(year from age(v_cutoff_date, c.birth_date))::integer - 3)::smallint as grade
    ) expected_grade
    where c.is_active
      and sch.is_active
      and expected_grade.grade between 3 and 8
      and not exists (
        select 1
        from public.seasons current_season
        where current_season.is_active
          and current_season.end_date < p_season_start_date
          and extract(year from age(
            make_date(extract(year from current_season.start_date)::integer, 9, 30),
            c.birth_date
          )) = 11
      )
      and not exists (
        select 1
        from public.enrollments e
        join public.seasons current_season on current_season.id = e.season_id and current_season.is_active
        where e.child_id = c.id
          and e.actual_grade = 8
          and current_season.end_date < p_season_start_date
      )
    group by sch.id, expected_grade.grade
  )
  select sch.id, sch.name, levels.grade, coalesce(expected.expected_children, 0)::bigint
  from public.schools sch
  cross join grade_levels levels
  left join expected on expected.school_id = sch.id and expected.grade = levels.grade
  where sch.is_active
  order by sch.name, levels.grade;
end;
$$;

create or replace function app_private.deactivate_graduated_children()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_completed_season_id uuid;
  v_completed_season_start_year integer;
begin
  if new.is_active and (tg_op = 'INSERT' or old.is_active is distinct from true) then
    select s.id, extract(year from s.start_date)::integer
      into v_completed_season_id, v_completed_season_start_year
    from public.seasons s
    where s.is_active
      and s.id <> new.id
      and s.end_date < new.start_date
    order by s.end_date desc
    limit 1;

    if v_completed_season_id is not null then
      update public.children c
      set is_active = false, updated_at = now()
      where c.is_active
        and (
          exists (
            select 1 from public.enrollments e
            where e.child_id = c.id
              and e.season_id = v_completed_season_id
              and e.actual_grade = 8
          )
          or extract(year from age(make_date(v_completed_season_start_year, 9, 30), c.birth_date)) = 11
        );
    end if;
  end if;

  return new;
end;
$$;

