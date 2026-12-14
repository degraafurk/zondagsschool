drop policy if exists "Staff read assigned or self-added children" on public.children;

create policy "Staff read assigned or self-added children" on public.children
for select to authenticated using (
  app_private.is_admin()
  or created_by = (select auth.uid())
  or exists (
    select 1
    from public.enrollments e
    where e.child_id = public.children.id
      and app_private.can_manage_class(e.class_id)
  )
);
