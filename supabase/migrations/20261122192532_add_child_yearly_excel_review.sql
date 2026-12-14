alter table public.import_batches
  add column status text not null default 'reviewing'
    check (status in ('reviewing', 'completed', 'cancelled')),
  add column complete_roster boolean not null default false,
  add column applied_at timestamptz;

alter table public.import_rows
  add column source_row integer,
  add column original_data jsonb,
  add column street_id uuid references public.streets(id) on delete set null,
  add column congregation_member boolean,
  add column source_note text;

create index import_batches_status_idx on public.import_batches (status, imported_at desc);
create index import_rows_batch_status_idx on public.import_rows (batch_id, review_status, source_row);

create or replace function public.apply_child_import_batch(p_batch_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  batch_row public.import_batches%rowtype;
  import_row public.import_rows%rowtype;
  old_row public.children%rowtype;
  current_data jsonb;
  added_count integer := 0;
  updated_count integer := 0;
  kept_count integer := 0;
  skipped_count integer := 0;
  deactivated_count integer := 0;
begin
  if not app_private.is_admin() then
    raise exception 'Alleen de beheerder kan een kinderimport verwerken.' using errcode = '42501';
  end if;

  select * into batch_row
  from public.import_batches b
  where b.id = p_batch_id
  for update;

  if not found or batch_row.status <> 'reviewing' then
    raise exception 'Deze import staat niet meer ter beoordeling.' using errcode = '22023';
  end if;

  if not exists (select 1 from public.import_rows r where r.batch_id = batch_row.id) then
    raise exception 'De import bevat geen regels.' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.import_rows r
    where r.batch_id = batch_row.id
      and (r.review_status <> 'resolved' or r.admin_decision not in ('update', 'keep', 'add', 'skip', 'deactivate', 'keep_active'))
  ) then
    raise exception 'Beoordeel eerst alle regels van de import.' using errcode = '22023';
  end if;

  if not batch_row.complete_roster and exists (
    select 1 from public.import_rows r
    where r.batch_id = batch_row.id and r.admin_decision = 'deactivate'
  ) then
    raise exception 'Inactief maken kan alleen met bevestiging van de volledige kinderlijst.' using errcode = '42501';
  end if;

  for import_row in
    select * from public.import_rows r
    where r.batch_id = batch_row.id
    order by r.source_row nulls last, r.id
  loop
    if import_row.admin_decision in ('update', 'keep', 'deactivate', 'keep_active') then
      if import_row.child_id is null or import_row.original_data is null then
        raise exception 'Een beoordeelde regel mist de oorspronkelijke kindkoppeling.' using errcode = '22023';
      end if;

      select * into old_row
      from public.children c
      where c.id = import_row.child_id
      for update;

      if not found then
        raise exception 'Een kind uit de import is inmiddels verwijderd. Vernieuw de vergelijking.' using errcode = '22023';
      end if;

      current_data := jsonb_build_object(
        'first_name', old_row.first_name,
        'last_name', old_row.last_name,
        'street_address', old_row.street_address,
        'postal_code', old_row.postal_code,
        'city', old_row.city,
        'birth_date', old_row.birth_date,
        'phone_number', old_row.phone_number,
        'street_id', old_row.street_id,
        'congregation_member', old_row.congregation_member,
        'source_note', old_row.source_note,
        'is_active', old_row.is_active
      );

      if current_data is distinct from import_row.original_data then
        raise exception 'Een kindgegeven is sinds de vergelijking gewijzigd. Maak een nieuwe importvergelijking.' using errcode = '40001';
      end if;
    end if;

    if import_row.admin_decision = 'update' then
      update public.children c
      set first_name = coalesce(nullif(trim(import_row.first_name), ''), c.first_name),
          last_name = coalesce(nullif(trim(import_row.last_name), ''), c.last_name),
          street_address = coalesce(nullif(trim(import_row.street_address), ''), c.street_address),
          postal_code = coalesce(nullif(trim(import_row.postal_code), ''), c.postal_code),
          city = coalesce(nullif(trim(import_row.city), ''), c.city),
          birth_date = coalesce(import_row.birth_date, c.birth_date),
          phone_number = coalesce(nullif(trim(import_row.phone_number), ''), c.phone_number),
          street_id = case
            when import_row.street_id is not null then import_row.street_id
            when nullif(trim(import_row.street_address), '') is not null
              and import_row.street_address is distinct from c.street_address then null
            else c.street_id
          end,
          congregation_member = coalesce(import_row.congregation_member, c.congregation_member),
          source_note = case
            when import_row.congregation_member is true then null
            else coalesce(nullif(trim(import_row.source_note), ''), c.source_note)
          end,
          is_active = true,
          updated_at = now()
      where c.id = import_row.child_id;
      updated_count := updated_count + 1;
    elsif import_row.admin_decision = 'keep' then
      update public.children c
      set is_active = true, updated_at = now()
      where c.id = import_row.child_id and not c.is_active;
      kept_count := kept_count + 1;
    elsif import_row.admin_decision = 'deactivate' then
      if not batch_row.complete_roster then
        raise exception 'Onvolledige bestanden mogen geen kinderen inactief maken.' using errcode = '42501';
      end if;
      update public.children c set is_active = false, updated_at = now()
      where c.id = import_row.child_id;
      deactivated_count := deactivated_count + 1;
    elsif import_row.admin_decision = 'keep_active' then
      kept_count := kept_count + 1;
    elsif import_row.admin_decision = 'add' then
      if nullif(trim(import_row.first_name), '') is null
        or nullif(trim(import_row.last_name), '') is null
        or nullif(trim(import_row.street_address), '') is null
        or nullif(trim(import_row.postal_code), '') is null
        or nullif(trim(import_row.city), '') is null
        or import_row.birth_date is null then
        raise exception 'Een nieuw kind mist naam, geboortedatum of adresgegevens.' using errcode = '22023';
      end if;

      if exists (
        select 1 from public.children c
        where lower(trim(c.first_name)) = lower(trim(import_row.first_name))
          and lower(trim(c.last_name)) = lower(trim(import_row.last_name))
          and c.birth_date = import_row.birth_date
      ) then
        raise exception 'Dit kind lijkt inmiddels al in de database te staan. Vernieuw de vergelijking en koppel de bestaande regel.' using errcode = '23505';
      end if;

      if coalesce(import_row.congregation_member, true) = false
        and nullif(trim(import_row.source_note), '') is null then
        raise exception 'Vul de herkomstgemeente in voordat een nieuw kind wordt toegevoegd.' using errcode = '23514';
      end if;

      insert into public.children (
        first_name, last_name, street_address, postal_code, city, birth_date,
        phone_number, street_id, congregation_member, source_note, created_by
      ) values (
        trim(import_row.first_name), trim(import_row.last_name), trim(import_row.street_address),
        trim(import_row.postal_code), trim(import_row.city), import_row.birth_date,
        nullif(trim(import_row.phone_number), ''), import_row.street_id,
        coalesce(import_row.congregation_member, true),
        case when coalesce(import_row.congregation_member, true) then null else trim(import_row.source_note) end,
        (select auth.uid())
      );
      added_count := added_count + 1;
    elsif import_row.admin_decision = 'skip' then
      skipped_count := skipped_count + 1;
    end if;
  end loop;

  update public.import_batches
  set status = 'completed', applied_at = now()
  where id = batch_row.id;

  return jsonb_build_object(
    'added', added_count,
    'updated', updated_count,
    'kept', kept_count,
    'skipped', skipped_count,
    'deactivated', deactivated_count
  );
end;
$$;

revoke all on function public.apply_child_import_batch(uuid) from public;
grant execute on function public.apply_child_import_batch(uuid) to authenticated;
