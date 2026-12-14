-- Publish a minimal staff directory (name and mobile only); teacher contact
-- addresses and email remain restricted to administrators.
create table public.teacher_directory (
  id uuid primary key references public.teacher_contacts(id) on delete cascade,
  full_name text not null,
  mobile_phone text not null
);

grant select, insert, update, delete on public.teacher_directory to authenticated;
alter table public.teacher_directory enable row level security;
create policy "Staff read teacher directory" on public.teacher_directory
  for select to authenticated using (true);
create policy "Admins manage teacher directory" on public.teacher_directory
  for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());

insert into public.teacher_directory (id, full_name, mobile_phone)
select id, full_name, phone_number from public.teacher_contacts
on conflict (id) do update set full_name = excluded.full_name, mobile_phone = excluded.mobile_phone;

create or replace function app_private.sync_teacher_directory()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.teacher_directory (id, full_name, mobile_phone)
  values (new.id, new.full_name, new.phone_number)
  on conflict (id) do update
  set full_name = excluded.full_name, mobile_phone = excluded.mobile_phone;
  return new;
end;
$$;
revoke all on function app_private.sync_teacher_directory() from public;
create trigger sync_teacher_directory
after insert or update of full_name, phone_number on public.teacher_contacts
for each row execute function app_private.sync_teacher_directory();

-- A board member can refer to a teacher contact even before the teacher has a
-- login account. Keep a safe name/mobile snapshot for the staff facing view.
alter table public.board_members drop constraint board_members_pkey;
alter table public.board_members add column id uuid primary key default gen_random_uuid();
alter table public.board_members alter column teacher_id drop not null;
alter table public.board_members add column teacher_contact_id uuid references public.teacher_contacts(id) on delete cascade;
alter table public.board_members add column full_name text;
alter table public.board_members add column mobile_phone text;
update public.board_members b set full_name = p.full_name, mobile_phone = p.mobile_phone
from public.profiles p where p.id = b.teacher_id and b.full_name is null;
create unique index board_members_teacher_profile_key on public.board_members (teacher_id) where teacher_id is not null;
create unique index board_members_teacher_contact_key on public.board_members (teacher_contact_id) where teacher_contact_id is not null;
alter table public.board_members add constraint board_members_has_person check (teacher_id is not null or teacher_contact_id is not null);
