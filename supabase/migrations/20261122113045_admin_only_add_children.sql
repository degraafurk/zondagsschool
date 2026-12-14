drop policy if exists "Staff add children" on public.children;
drop policy if exists "Active staff add children" on public.children;
drop policy if exists "Admins add children" on public.children;

create policy "Admins add children" on public.children
  for insert to authenticated
  with check (app_private.is_admin());
