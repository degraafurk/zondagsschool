create table public.class_teacher_contacts (
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_contact_id uuid not null references public.teacher_contacts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (class_id, teacher_contact_id)
);

grant select, insert, update, delete on public.class_teacher_contacts to authenticated;
alter table public.class_teacher_contacts enable row level security;
create policy "Admins manage contact class assignments" on public.class_teacher_contacts
  for all to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

insert into public.class_teacher_contacts (class_id, teacher_contact_id)
select ct.class_id, tc.id
from public.class_teachers ct
join public.teacher_contacts tc on tc.profile_id = ct.teacher_id
on conflict (class_id, teacher_contact_id) do nothing;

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

revoke all on function app_private.create_staff_profile() from public;
