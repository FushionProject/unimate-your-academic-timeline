-- Rollback for 20261203220000_course_syllabus_context.sql. Drops stored
-- syllabus text only; courses and deadlines are untouched.
begin;
set local lock_timeout = '5s';
alter table public.courses drop column if exists syllabus_context;
commit;
