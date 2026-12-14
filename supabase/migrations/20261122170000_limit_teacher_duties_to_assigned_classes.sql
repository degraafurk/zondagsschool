drop policy if exists "Staff read teacher duties" on public.teacher_duties;

create policy "Staff read teacher duties for assigned classes"
on public.teacher_duties
for select
to authenticated
using (app_private.can_manage_class(class_id));
