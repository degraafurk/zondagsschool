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
    coalesce(
      (
        select tc.full_name
        from public.teacher_contacts tc
        where lower(tc.email) = lower(coalesce(new.email, ''))
          and tc.profile_id is null
        order by tc.created_at
        limit 1
      ),
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(coalesce(new.email, 'Leerkracht'), '@', 1)
    ),
    'teacher',
    false
  );

  update public.teacher_contacts
  set profile_id = new.id,
      updated_at = now()
  where lower(email) = lower(coalesce(new.email, ''))
    and profile_id is null;

  insert into public.class_teachers (class_id, teacher_id)
  select ctc.class_id, new.id
  from public.class_teacher_contacts ctc
  join public.teacher_contacts tc on tc.id = ctc.teacher_contact_id
  where tc.profile_id = new.id
  on conflict (class_id, teacher_id) do nothing;

  return new;
end;
$$;
