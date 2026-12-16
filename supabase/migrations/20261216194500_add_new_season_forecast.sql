create or replace function public.can_view_new_season_forecast()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app_private.is_admin() or exists (
    select 1
    from public.board_members bm
    left join public.teacher_contacts tc on tc.id = bm.teacher_contact_id
    where bm.teacher_id = (select auth.uid())
       or tc.profile_id = (select auth.uid())
  );
$$;

revoke all on function public.can_view_new_season_forecast() from public, anon;
grant execute on function public.can_view_new_season_forecast() to authenticated;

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
    select
      sch.id as school_id,
      expected_grade.grade,
      count(*)::bigint as expected_children
    from public.children c
    join public.streets st on st.id = c.street_id
    join public.schools sch on sch.id = st.school_id
    cross join lateral (
      select (extract(year from age(v_cutoff_date, c.birth_date))::integer - 3)::smallint as grade
    ) expected_grade
    where c.is_active
      and sch.is_active
      and expected_grade.grade between 3 and 8
    group by sch.id, expected_grade.grade
  )
  select
    sch.id,
    sch.name,
    levels.grade,
    coalesce(expected.expected_children, 0)::bigint
  from public.schools sch
  cross join grade_levels levels
  left join expected on expected.school_id = sch.id and expected.grade = levels.grade
  where sch.is_active
  order by sch.name, levels.grade;
end;
$$;

revoke all on function public.forecast_new_season(date) from public, anon;
grant execute on function public.forecast_new_season(date) to authenticated;

