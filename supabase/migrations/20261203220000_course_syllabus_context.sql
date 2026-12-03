-- Additive only. Gives Ask UniMate the syllabus text a student uploaded so it
-- can answer about policies, grading weights, exam coverage, and the schedule.
-- Existing RLS on public.courses (owner-only select/insert/update/delete)
-- already covers the new column. Older app builds ignore it.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table public.courses
  add column if not exists syllabus_context text
    check (syllabus_context is null or char_length(syllabus_context) <= 60000);

commit;
