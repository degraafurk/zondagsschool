-- Base schema for the De Graaf Sunday school portal.
create schema if not exists app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to authenticated;

create type public.account_role as enum ('admin', 'teacher');
create type public.sunday_type as enum ('sunday_school', 'no_sunday_school', 'joint_service', 'farewell_service');
create type public.attendance_status as enum ('present', 'absent');
create type public.duty_type as enum ('playground', 'consistory');
create type public.import_review_status as enum ('pending', 'matched', 'new_child', 'missing_from_file', 'resolved');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  mobile_phone text,
  role public.account_role not null default 'teacher',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.streets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  school_id uuid not null references public.schools(id) on delete restrict,
  unique (name)
);

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  grade smallint not null check (grade between 3 and 8),
  display_name text not null,
  is_active boolean not null default true,
  unique (school_id, grade),
  unique (id, school_id)
);

create table public.class_teachers (
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (class_id, teacher_id)
);

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  start_date date not null,
  end_date date not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table public.children (
  id uuid primary key default gen_random_uuid(),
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
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (birth_date <= current_date),
  check (length(trim(first_name)) > 0 and length(trim(last_name)) > 0),
  check (congregation_member or nullif(trim(source_note), '') is not null)
);

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete restrict,
  child_id uuid not null references public.children(id) on delete restrict,
  class_id uuid not null references public.classes(id) on delete restrict,
  school_id uuid not null references public.schools(id) on delete restrict,
  recommended_grade smallint not null check (recommended_grade between 3 and 8),
  actual_grade smallint not null check (actual_grade between 3 and 8),
  school_overridden boolean not null default false,
  grade_overridden boolean not null default false,
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (season_id, child_id)
);

create table public.season_sundays (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  sunday_date date not null,
  sunday_type public.sunday_type not null default 'sunday_school',
  title text,
  notes text,
  created_at timestamptz not null default now(),
  unique (season_id, sunday_date)
);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  sunday_id uuid not null references public.season_sundays(id) on delete cascade,
  enrollment_id uuid not null references public.enrollments(id) on delete cascade,
  status public.attendance_status not null,
  recorded_by uuid references public.profiles(id) on delete set null,
  recorded_at timestamptz not null default now(),
  unique (sunday_id, enrollment_id)
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  child_id uuid not null references public.children(id) on delete restrict,
  school_id uuid references public.schools(id) on delete set null,
  expected_grade smallint check (expected_grade between 3 and 8),
  included boolean not null default true,
  generated_at timestamptz not null default now(),
  unique (season_id, child_id)
);

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  season_id uuid references public.seasons(id) on delete set null,
  filename text not null,
  imported_by uuid references public.profiles(id) on delete set null,
  imported_at timestamptz not null default now(),
  total_rows integer not null default 0
);

create table public.import_rows (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.import_batches(id) on delete cascade,
  child_id uuid references public.children(id) on delete set null,
  first_name text,
  last_name text,
  street_address text,
  postal_code text,
  city text,
  birth_date date,
  phone_number text,
  review_status public.import_review_status not null default 'pending',
  admin_decision text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz
);

create table public.teacher_duties (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  sunday_id uuid not null references public.season_sundays(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete restrict,
  class_id uuid not null references public.classes(id) on delete restrict,
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  duty public.duty_type not null,
  is_completed boolean not null default false,
  completed_at timestamptz,
  unique (sunday_id, school_id, duty)
);

create table public.board_members (
  teacher_id uuid primary key references public.profiles(id) on delete cascade,
  position text,
  sort_order integer not null default 0
);

create table public.lesson_materials (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  sunday_id uuid not null references public.season_sundays(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  title text not null,
  drive_id text,
  item_id text,
  web_url text,
  created_at timestamptz not null default now(),
  unique (sunday_id, class_id)
);

create table public.external_links (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  url text not null,
  description text,
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (url ~* '^https?://')
);

create table public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- Role helpers live in a non-exposed schema. Each helper uses the verified auth.uid().
create or replace function app_private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin' and p.is_active)
$$;

create or replace function app_private.can_manage_class(target_class_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app_private.is_admin() or exists (
    select 1 from public.class_teachers ct join public.profiles p on p.id = ct.teacher_id
    where ct.class_id = target_class_id and ct.teacher_id = (select auth.uid()) and p.is_active
  )
$$;

revoke all on function app_private.is_admin() from public;
revoke all on function app_private.can_manage_class(uuid) from public;
grant execute on function app_private.is_admin() to authenticated;
grant execute on function app_private.can_manage_class(uuid) to authenticated;

grant usage on schema public to authenticated;
grant select on public.profiles, public.schools, public.streets, public.classes, public.class_teachers,
  public.seasons, public.children, public.enrollments, public.season_sundays, public.attendance,
  public.invitations, public.import_batches, public.import_rows, public.teacher_duties,
  public.board_members, public.lesson_materials, public.external_links, public.app_settings to authenticated;
grant insert, update, delete on public.schools, public.streets, public.classes, public.class_teachers,
  public.seasons, public.season_sundays, public.invitations, public.import_batches, public.import_rows,
  public.teacher_duties, public.board_members, public.lesson_materials, public.external_links,
  public.app_settings to authenticated;
grant insert on public.children, public.enrollments, public.attendance to authenticated;
grant update (first_name, last_name, street_address, postal_code, city, birth_date, phone_number, street_id, congregation_member, source_note, is_active) on public.children to authenticated;
grant update, delete on public.enrollments, public.attendance to authenticated;
grant update (full_name, email, mobile_phone) on public.profiles to authenticated;

alter table public.profiles enable row level security;
alter table public.schools enable row level security;
alter table public.streets enable row level security;
alter table public.classes enable row level security;
alter table public.class_teachers enable row level security;
alter table public.seasons enable row level security;
alter table public.children enable row level security;
alter table public.enrollments enable row level security;
alter table public.season_sundays enable row level security;
alter table public.attendance enable row level security;
alter table public.invitations enable row level security;
alter table public.import_batches enable row level security;
alter table public.import_rows enable row level security;
alter table public.teacher_duties enable row level security;
alter table public.board_members enable row level security;
alter table public.lesson_materials enable row level security;
alter table public.external_links enable row level security;
alter table public.app_settings enable row level security;

create policy "Authenticated staff can view staff directory" on public.profiles for select to authenticated using (is_active or app_private.is_admin());
create policy "Staff can edit own contact details" on public.profiles for update to authenticated using (id = (select auth.uid()) or app_private.is_admin()) with check (id = (select auth.uid()) or app_private.is_admin());
create policy "Admins manage profiles" on public.profiles for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());

create policy "Staff read schools" on public.schools for select to authenticated using (true);
create policy "Admins manage schools" on public.schools for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
create policy "Staff read streets" on public.streets for select to authenticated using (true);
create policy "Admins manage streets" on public.streets for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());

create policy "Staff read assigned classes" on public.classes for select to authenticated using (app_private.is_admin() or exists(select 1 from public.class_teachers ct where ct.class_id = id and ct.teacher_id = (select auth.uid())));
create policy "Admins manage classes" on public.classes for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
create policy "Staff read teacher assignments" on public.class_teachers for select to authenticated using (app_private.is_admin() or teacher_id = (select auth.uid()));
create policy "Admins manage teacher assignments" on public.class_teachers for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());

create policy "Staff read seasons" on public.seasons for select to authenticated using (true);
create policy "Admins manage seasons" on public.seasons for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
-- Teachers can see their own class children and children they personally add. The church-wide directory stays private to admins.
create policy "Staff read assigned or self-added children" on public.children for select to authenticated using (
  app_private.is_admin()
  or created_by = (select auth.uid())
  or exists (
    select 1 from public.enrollments e
    where e.child_id = id and app_private.can_manage_class(e.class_id)
  )
);
create policy "Staff add children" on public.children for insert to authenticated with check (created_by = (select auth.uid()) or app_private.is_admin());
create policy "Admins update children" on public.children for update to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
create policy "Admins delete children" on public.children for delete to authenticated using (app_private.is_admin());

create policy "Staff read class enrollments" on public.enrollments for select to authenticated using (app_private.is_admin() or app_private.can_manage_class(class_id));
create policy "Staff enroll in assigned class" on public.enrollments for insert to authenticated with check (app_private.can_manage_class(class_id) and (added_by = (select auth.uid()) or app_private.is_admin()));
create policy "Staff update assigned class enrollments" on public.enrollments for update to authenticated using (app_private.can_manage_class(class_id)) with check (app_private.can_manage_class(class_id));
create policy "Staff remove assigned class enrollment" on public.enrollments for delete to authenticated using (app_private.can_manage_class(class_id));

create policy "Staff read season Sundays" on public.season_sundays for select to authenticated using (true);
create policy "Admins manage season Sundays" on public.season_sundays for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
create policy "Staff read attendance in assigned classes" on public.attendance for select to authenticated using (app_private.is_admin() or exists(select 1 from public.enrollments e where e.id = enrollment_id and app_private.can_manage_class(e.class_id)));
create policy "Teachers record assigned attendance" on public.attendance for insert to authenticated with check (recorded_by = (select auth.uid()) and exists(select 1 from public.enrollments e where e.id = enrollment_id and app_private.can_manage_class(e.class_id)));
create policy "Teachers update assigned attendance" on public.attendance for update to authenticated using (exists(select 1 from public.enrollments e where e.id = enrollment_id and app_private.can_manage_class(e.class_id))) with check (exists(select 1 from public.enrollments e where e.id = enrollment_id and app_private.can_manage_class(e.class_id)));
create policy "Admins remove attendance" on public.attendance for delete to authenticated using (app_private.is_admin());

create policy "Staff read invitations" on public.invitations for select to authenticated using (true);
create policy "Admins manage invitations" on public.invitations for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
create policy "Admins manage imports" on public.import_batches for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
create policy "Admins manage import rows" on public.import_rows for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());

create policy "Staff read teacher duties" on public.teacher_duties for select to authenticated using (true);
create policy "Admins manage teacher duties" on public.teacher_duties for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
create policy "Staff read board" on public.board_members for select to authenticated using (true);
create policy "Admins manage board" on public.board_members for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
create policy "Staff read lesson materials" on public.lesson_materials for select to authenticated using (app_private.is_admin() or app_private.can_manage_class(class_id));
create policy "Admins manage lesson materials" on public.lesson_materials for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
create policy "Staff read external links" on public.external_links for select to authenticated using (true);
create policy "Admins manage external links" on public.external_links for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());
create policy "Staff read settings" on public.app_settings for select to authenticated using (true);
create policy "Admins manage settings" on public.app_settings for all to authenticated using (app_private.is_admin()) with check (app_private.is_admin());

create index children_name_idx on public.children (last_name, first_name);
create index children_birth_date_idx on public.children (birth_date);
create index enrollments_season_class_idx on public.enrollments (season_id, class_id);
create index attendance_sunday_idx on public.attendance (sunday_id);
create index duties_rotation_idx on public.teacher_duties (season_id, school_id, sunday_id);

