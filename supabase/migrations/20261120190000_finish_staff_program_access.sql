-- Keep the mobile numbers entered in the teacher directory available to staff
-- through the limited staff profile directory.
update public.profiles p
set mobile_phone = tc.phone_number
from public.teacher_contacts tc
where tc.profile_id = p.id
  and nullif(trim(tc.phone_number), '') is not null
  and p.mobile_phone is distinct from tc.phone_number;

create or replace function app_private.sync_teacher_mobile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.profile_id is distinct from new.profile_id and old.profile_id is not null then
    update public.profiles set mobile_phone = null where id = old.profile_id;
  end if;

  if new.profile_id is not null then
    update public.profiles set mobile_phone = new.phone_number where id = new.profile_id;
  end if;
  return new;
end;
$$;

revoke all on function app_private.sync_teacher_mobile() from public;
create trigger sync_teacher_mobile
after insert or update of profile_id, phone_number on public.teacher_contacts
for each row execute function app_private.sync_teacher_mobile();

-- Teachers may mark their own assigned tasks complete, while the database
-- enforces that consistory duty follows the playground duty for that class.
revoke update on public.teacher_duties from authenticated;
grant update (is_completed, completed_at) on public.teacher_duties to authenticated;

create policy "Teachers update own duties in order" on public.teacher_duties
for update to authenticated
using (
  teacher_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_active)
)
with check (
  teacher_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_active)
  and (
    duty = 'playground'
    or exists (
      select 1 from public.teacher_duties playground
      where playground.sunday_id = teacher_duties.sunday_id
        and playground.school_id = teacher_duties.school_id
        and playground.class_id = teacher_duties.class_id
        and playground.duty = 'playground'
        and playground.is_completed
    )
  )
);
