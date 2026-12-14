create table public.child_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references public.profiles(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  first_name text not null,
  last_name text not null,
  street_address text not null,
  postal_code text not null,
  city text not null,
  birth_date date not null,
  phone_number text,
  street_id uuid references public.streets(id) on delete set null,
  congregation_member boolean not null default true,
  source_note text,
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  child_id uuid references public.children(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (length(trim(first_name)) > 0 and length(trim(last_name)) > 0),
  check (length(trim(street_address)) > 0 and length(trim(postal_code)) > 0 and length(trim(city)) > 0),
  check (birth_date <= current_date),
  check (congregation_member or nullif(trim(source_note), '') is not null)
);

create index child_requests_status_created_idx
  on public.child_requests (status, created_at desc);
create index child_requests_requester_idx
  on public.child_requests (requested_by, created_at desc);

grant select, insert, update on public.child_requests to authenticated;
alter table public.child_requests enable row level security;

create policy "Staff read own child requests" on public.child_requests
for select to authenticated using (
  app_private.is_admin() or requested_by = (select auth.uid())
);
create policy "Teachers request children for assigned class" on public.child_requests
for insert to authenticated with check (
  requested_by = (select auth.uid())
  and app_private.can_manage_class(class_id)
  and exists (select 1 from public.seasons s where s.id = season_id and s.is_active)
  and status = 'pending'
  and child_id is null
  and reviewed_by is null
);
create policy "Admins review child requests" on public.child_requests
for update to authenticated using (app_private.is_admin())
with check (app_private.is_admin());

create or replace function public.approve_child_request(p_request_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  request_row public.child_requests%rowtype;
  created_child_id uuid;
begin
  if not app_private.is_admin() then
    raise exception 'Alleen de beheerder kan kindaanvragen goedkeuren.' using errcode = '42501';
  end if;

  select * into request_row
  from public.child_requests r
  where r.id = p_request_id and r.status = 'pending'
  for update;

  if not found then
    raise exception 'Deze kindaanvraag is niet meer in behandeling.' using errcode = '22023';
  end if;

  insert into public.children (
    first_name, last_name, street_address, postal_code, city, birth_date,
    phone_number, street_id, congregation_member, source_note, created_by
  ) values (
    request_row.first_name, request_row.last_name, request_row.street_address,
    request_row.postal_code, request_row.city, request_row.birth_date,
    request_row.phone_number, request_row.street_id, request_row.congregation_member,
    request_row.source_note, (select auth.uid())
  ) returning id into created_child_id;

  update public.child_requests
  set status = 'approved',
      child_id = created_child_id,
      reviewed_by = (select auth.uid()),
      reviewed_at = now()
  where id = request_row.id;

  return created_child_id;
end;
$$;

revoke all on function public.approve_child_request(uuid) from public;
grant execute on function public.approve_child_request(uuid) to authenticated;
