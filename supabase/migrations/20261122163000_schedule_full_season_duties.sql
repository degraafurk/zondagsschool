alter table public.teacher_duties
  alter column teacher_id drop not null,
  add column teacher_contact_id uuid references public.teacher_contacts(id) on delete set null,
  add column assigned_teacher_name text;

update public.teacher_duties d
set teacher_contact_id = tc.id,
    assigned_teacher_name = tc.full_name
from public.teacher_contacts tc
where tc.profile_id = d.teacher_id;

update public.teacher_duties d
set assigned_teacher_name = p.full_name
from public.profiles p
where p.id = d.teacher_id and d.assigned_teacher_name is null;

alter table public.teacher_duties
  add constraint teacher_duties_has_assignee
  check (teacher_id is not null or teacher_contact_id is not null or assigned_teacher_name is not null);

create or replace function app_private.schedule_teacher_duties(p_season_id uuid)
returns table(inserted_count integer, skipped_classes text[])
language plpgsql
security definer
set search_path = ''
as $$
declare
  school_row record;
  sunday_row record;
  class_ids uuid[];
  contact_ids uuid[];
  teacher_ids uuid[];
  teacher_names text[];
  teacher_count integer;
  class_count integer;
  class_index integer;
  v_rotation_index smallint;
  existing_class_id uuid;
  existing_rotation smallint;
  target_class_id uuid;
  playground_index integer;
  consistory_index integer;
  v_affected integer;
  total_inserted integer := 0;
  classes_missing text[] := array[]::text[];
begin
  select coalesce(array_agg(s.name || ' · ' || c.display_name order by s.name, c.grade, c.display_name), array[]::text[])
  into classes_missing
  from public.classes c
  join public.schools s on s.id = c.school_id
  where c.is_active
    and (select count(*) from public.class_teacher_contacts ctc where ctc.class_id = c.id) < 2;

  for school_row in
    select s.id from public.schools s order by s.name
  loop
    select coalesce(array_agg(c.id order by c.grade, c.display_name), array[]::uuid[])
    into class_ids
    from public.classes c
    where c.school_id = school_row.id and c.is_active
      and (select count(*) from public.class_teacher_contacts ctc where ctc.class_id = c.id) >= 2;

    class_count := coalesce(array_length(class_ids, 1), 0);
    if class_count = 0 then
      continue;
    end if;
    class_index := 1;
    v_rotation_index := 0;

    for sunday_row in
      select ss.id from public.season_sundays ss
      where ss.season_id = p_season_id
        and ss.sunday_type = 'sunday_school'
        and ss.sunday_date >= current_date
      order by ss.sunday_date
    loop
      existing_class_id := null;
      existing_rotation := null;
      select d.class_id, d.rotation_index
      into existing_class_id, existing_rotation
      from public.teacher_duties d
      where d.season_id = p_season_id and d.sunday_id = sunday_row.id and d.school_id = school_row.id
      order by case when d.duty = 'playground' then 0 else 1 end
      limit 1;

      if existing_class_id is not null then
        class_index := coalesce(array_position(class_ids, existing_class_id), class_index);
        v_rotation_index := coalesce(existing_rotation, v_rotation_index);
      end if;

      target_class_id := class_ids[class_index];
      select
        array_agg(tc.id order by ctc.created_at, ctc.teacher_contact_id),
        array_agg(case when p.is_active and p.role = 'teacher' then p.id else null end order by ctc.created_at, ctc.teacher_contact_id),
        array_agg(tc.full_name order by ctc.created_at, ctc.teacher_contact_id)
      into contact_ids, teacher_ids, teacher_names
      from public.class_teacher_contacts ctc
      join public.teacher_contacts tc on tc.id = ctc.teacher_contact_id
      left join public.profiles p on p.id = tc.profile_id
      where ctc.class_id = target_class_id;

      teacher_count := coalesce(array_length(contact_ids, 1), 0);
      if teacher_count < 2 then
        class_index := (class_index % class_count) + 1;
        v_rotation_index := 0;
        continue;
      end if;

      playground_index := (v_rotation_index % teacher_count) + 1;
      consistory_index := ((v_rotation_index + 1) % teacher_count) + 1;

      insert into public.teacher_duties as existing_duty
        (season_id, sunday_id, school_id, class_id, teacher_id, teacher_contact_id, assigned_teacher_name, duty, rotation_index)
      values
        (p_season_id, sunday_row.id, school_row.id, target_class_id, teacher_ids[playground_index], contact_ids[playground_index], teacher_names[playground_index], 'playground', v_rotation_index),
        (p_season_id, sunday_row.id, school_row.id, target_class_id, teacher_ids[consistory_index], contact_ids[consistory_index], teacher_names[consistory_index], 'consistory', v_rotation_index)
      on conflict (sunday_id, school_id, duty) do update
        set class_id = excluded.class_id,
            teacher_id = excluded.teacher_id,
            teacher_contact_id = excluded.teacher_contact_id,
            assigned_teacher_name = excluded.assigned_teacher_name,
            rotation_index = excluded.rotation_index
        where not existing_duty.is_completed;
      get diagnostics v_affected = row_count;
      total_inserted := total_inserted + v_affected;

      if v_rotation_index + 1 < teacher_count then
        v_rotation_index := v_rotation_index + 1;
      else
        v_rotation_index := 0;
        class_index := (class_index % class_count) + 1;
      end if;
    end loop;
  end loop;

  return query select total_inserted, classes_missing;
end;
$$;

revoke all on function app_private.schedule_teacher_duties(uuid) from public;

create or replace function public.schedule_teacher_duties_for_season(p_season_id uuid)
returns table(inserted_count integer, skipped_classes text[])
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app_private.is_admin() then
    raise exception 'Alleen de beheerder kan de seizoensplanning maken.' using errcode = '42501';
  end if;
  return query select * from app_private.schedule_teacher_duties(p_season_id);
end;
$$;

revoke all on function public.schedule_teacher_duties_for_season(uuid) from public;
grant execute on function public.schedule_teacher_duties_for_season(uuid) to authenticated;

do $$
declare
  active_season_id uuid;
begin
  select id into active_season_id from public.seasons where is_active order by start_date desc limit 1;
  if active_season_id is not null then
    perform * from app_private.schedule_teacher_duties(active_season_id);
  end if;
end;
$$;
