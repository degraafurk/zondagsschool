create or replace function app_private.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
  )
$$;

revoke all on function app_private.is_active_staff() from public;
grant execute on function app_private.is_active_staff() to authenticated;

drop policy if exists "Staff add children" on public.children;
create policy "Active staff add children" on public.children
  for insert to authenticated
  with check (
    (created_by = (select auth.uid()) and app_private.is_active_staff())
    or app_private.is_admin()
  );

create or replace function app_private.create_staff_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, role, is_active)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, 'Leerkracht'), '@', 1)),
    'teacher',
    false
  );
  return new;
end;
$$;

revoke all on function app_private.create_staff_profile() from public;

-- Let active staff search the shared child directory only while enrolling a child
-- in a class they manage. Return the fields needed for matching, never the phone number.
create or replace function public.search_children_for_enrollment(
  p_class_id uuid,
  p_season_id uuid,
  p_mode text default 'expected',
  p_query text default null,
  p_limit integer default 100
)
returns table (
  child_id uuid,
  first_name text,
  last_name text,
  street_address text,
  postal_code text,
  city text,
  birth_date date,
  expected_school_id uuid,
  expected_school_name text,
  recommended_grade smallint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target_grade smallint;
  target_school_id uuid;
  cutoff_date date;
begin
  if (select auth.uid()) is null or not app_private.is_active_staff() then
    raise exception 'Active staff account required' using errcode = '42501';
  end if;

  if p_mode is null or p_mode not in ('expected', 'search') then
    raise exception 'Invalid search mode' using errcode = '22023';
  end if;

  if not app_private.can_manage_class(p_class_id) then
    raise exception 'You cannot manage this class' using errcode = '42501';
  end if;

  select c.grade,
         c.school_id,
         (make_date(extract(year from s.start_date)::integer, 10, 1) - 1)
    into target_grade, target_school_id, cutoff_date
    from public.classes c
    join public.seasons s on s.id = p_season_id and s.is_active
   where c.id = p_class_id and c.is_active;

  if target_grade is null or target_school_id is null or cutoff_date is null then
    raise exception 'Active class and season required' using errcode = '22023';
  end if;

  return query
  select c.id,
         c.first_name,
         c.last_name,
         c.street_address,
         c.postal_code,
         c.city,
         c.birth_date,
         st.school_id,
         sch.name,
         case when age_years.years_old between 6 and 11
              then (age_years.years_old - 3)::smallint
              else null::smallint end
    from public.children c
    left join public.streets st on st.id = c.street_id
    left join public.schools sch on sch.id = st.school_id
    cross join lateral (
      select extract(year from age(cutoff_date, c.birth_date))::integer as years_old
    ) age_years
   where c.is_active
     and not exists (
       select 1 from public.enrollments e
        where e.season_id = p_season_id and e.child_id = c.id
     )
     and (
       (p_mode = 'expected' and st.school_id = target_school_id
        and age_years.years_old between 6 and 11
        and age_years.years_old - 3 = target_grade)
       or
       (p_mode = 'search' and nullif(trim(p_query), '') is not null
        and concat_ws(' ', c.first_name, c.last_name) ilike '%' || trim(p_query) || '%')
     )
   order by c.last_name, c.first_name
   limit greatest(1, least(coalesce(p_limit, 100), 100));
end;
$$;

revoke all on function public.search_children_for_enrollment(uuid, uuid, text, text, integer) from public, anon;
grant execute on function public.search_children_for_enrollment(uuid, uuid, text, text, integer) to authenticated;
