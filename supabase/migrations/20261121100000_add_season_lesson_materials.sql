create table public.season_lesson_materials (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  grade_from smallint not null check (grade_from between 3 and 8),
  grade_to smallint not null check (grade_to between 3 and 8),
  title text not null,
  web_url text not null check (web_url ~* '^https?://'),
  created_at timestamptz not null default now(),
  unique (season_id, grade_from, grade_to),
  check (grade_to >= grade_from)
);

grant select, insert, update, delete on public.season_lesson_materials to authenticated;
alter table public.season_lesson_materials enable row level security;

create policy "Teachers read lesson materials for assigned grade"
on public.season_lesson_materials for select to authenticated
using (
  app_private.is_admin()
  or exists (
    select 1 from public.classes c
    where c.is_active and c.grade between grade_from and grade_to
      and app_private.can_manage_class(c.id)
  )
);

create policy "Admins manage season lesson materials"
on public.season_lesson_materials for all to authenticated
using (app_private.is_admin()) with check (app_private.is_admin());
