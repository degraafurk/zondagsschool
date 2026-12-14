create table public.teacher_contacts (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  street_address text not null,
  postal_code text not null,
  city text not null,
  phone_number text not null,
  email text not null,
  profile_id uuid unique references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(trim(full_name)) > 0),
  check (length(trim(street_address)) > 0),
  check (length(trim(postal_code)) > 0),
  check (length(trim(city)) > 0),
  check (length(trim(phone_number)) > 0),
  check (email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);

create unique index teacher_contacts_email_lower_key on public.teacher_contacts (lower(email));

grant select, insert, update, delete on public.teacher_contacts to authenticated;
alter table public.teacher_contacts enable row level security;
create policy "Admins manage teacher contacts" on public.teacher_contacts
  for all to authenticated
  using (app_private.is_admin())
  with check (app_private.is_admin());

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

  return new;
end;
$$;

revoke all on function app_private.create_staff_profile() from public;
