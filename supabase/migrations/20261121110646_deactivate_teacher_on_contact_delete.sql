create or replace function app_private.handle_teacher_contact_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app_private.is_admin() then
    raise exception 'Only administrators can remove teacher contacts';
  end if;

  if old.profile_id is not null then
    delete from public.class_teachers
    where teacher_id = old.profile_id;

    delete from public.board_members
    where teacher_id = old.profile_id;

    update public.profiles
    set is_active = false,
        mobile_phone = null
    where id = old.profile_id;
  end if;

  return old;
end;
$$;

revoke all on function app_private.handle_teacher_contact_delete() from public;
grant execute on function app_private.handle_teacher_contact_delete() to authenticated;

create trigger deactivate_teacher_profile_before_contact_delete
before delete on public.teacher_contacts
for each row
execute function app_private.handle_teacher_contact_delete();
