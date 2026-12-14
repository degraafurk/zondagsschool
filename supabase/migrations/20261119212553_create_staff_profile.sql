-- Create a staff profile when an administrator creates/invites an Auth account.
create or replace function app_private.create_staff_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, 'Leerkracht'), '@', 1)),
    'teacher'
  );
  return new;
end;
$$;

revoke all on function app_private.create_staff_profile() from public;

create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function app_private.create_staff_profile();
