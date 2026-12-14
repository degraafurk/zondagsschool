alter table public.classes drop constraint if exists classes_school_id_grade_key;
alter table public.classes add constraint classes_school_id_display_name_key unique (school_id, display_name);
