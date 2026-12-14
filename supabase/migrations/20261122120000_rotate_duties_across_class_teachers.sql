alter table public.teacher_duties
  add column rotation_index smallint not null default 0
  check (rotation_index >= 0);

create or replace function app_private.advance_teacher_duty_rotation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_sunday_date date;
  current_grade smallint;
  current_display_name text;
  next_sunday_id uuid;
  next_class_id uuid;
  next_rotation_index smallint;
  next_teacher_count integer;
  playground_teacher_id uuid;
  consistory_teacher_id uuid;
begin
  if not new.is_completed or old.is_completed or new.duty <> 'consistory' then
    return new;
  end if;

  if not (
    coalesce((select auth.uid()) = new.teacher_id, false)
    or app_private.is_admin()
  ) or not exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_active
  ) then
    return new;
  end if;

  if not exists (
    select 1 from public.teacher_duties d
    where d.sunday_id = new.sunday_id and d.school_id = new.school_id
      and d.class_id = new.class_id and d.duty = 'playground' and d.is_completed
  ) then
    return new;
  end if;

  select ss.sunday_date into current_sunday_date
  from public.season_sundays ss where ss.id = new.sunday_id;

  select c.grade, c.display_name into current_grade, current_display_name
  from public.classes c where c.id = new.class_id;

  select count(*) into next_teacher_count
  from public.class_teachers ct
  join public.profiles p on p.id = ct.teacher_id and p.is_active
  where ct.class_id = new.class_id;

  if next_teacher_count < 2 then
    return new;
  end if;

  if new.rotation_index + 1 < next_teacher_count then
    next_class_id := new.class_id;
    next_rotation_index := new.rotation_index + 1;
  else
    select c.id into next_class_id
    from public.classes c
    where c.school_id = new.school_id and c.is_active
    order by case when (c.grade, c.display_name) > (current_grade, current_display_name) then 0 else 1 end,
      c.grade, c.display_name
    limit 1;
    next_rotation_index := 0;
  end if;

  select ss.id into next_sunday_id
  from public.season_sundays ss
  where ss.season_id = new.season_id
    and ss.sunday_type = 'sunday_school'
    and ss.sunday_date > current_sunday_date
  order by ss.sunday_date
  limit 1;
  if next_sunday_id is null or next_class_id is null then return new; end if;

  select count(*) into next_teacher_count
  from public.class_teachers ct
  join public.profiles p on p.id = ct.teacher_id and p.is_active
  where ct.class_id = next_class_id;
  if next_teacher_count < 2 then return new; end if;

  select ct.teacher_id into playground_teacher_id
  from public.class_teachers ct
  join public.profiles p on p.id = ct.teacher_id and p.is_active
  where ct.class_id = next_class_id
  order by ct.created_at, ct.teacher_id
  offset next_rotation_index limit 1;

  select ct.teacher_id into consistory_teacher_id
  from public.class_teachers ct
  join public.profiles p on p.id = ct.teacher_id and p.is_active
  where ct.class_id = next_class_id
  order by ct.created_at, ct.teacher_id
  offset ((next_rotation_index + 1) % next_teacher_count) limit 1;

  if playground_teacher_id is null or consistory_teacher_id is null then return new; end if;

  insert into public.teacher_duties (season_id, sunday_id, school_id, class_id, teacher_id, duty, rotation_index)
  values
    (new.season_id, next_sunday_id, new.school_id, next_class_id, playground_teacher_id, 'playground', next_rotation_index),
    (new.season_id, next_sunday_id, new.school_id, next_class_id, consistory_teacher_id, 'consistory', next_rotation_index)
  on conflict (sunday_id, school_id, duty) do nothing;

  return new;
end;
$$;

revoke all on function app_private.advance_teacher_duty_rotation() from public;
