-- ============================================================
--  Migration 072 — Guided load calculations (the tablet app)
--  Run once in Supabase → SQL Editor on the Tool Belt project.
--  Safe to re-run.
--
--  Separate from load_calcs (the ARS worksheet) on purpose: the guided app
--  stores its whole interview as one JSON document, and Tool Belt's existing
--  Load page must keep reading load_calcs unchanged.
-- ============================================================

create table if not exists public.load_jobs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles on delete cascade,

  -- Pulled out of the document so the job list can search without opening it.
  customer_name  text,
  address        text,
  job_number     text,
  tons           numeric(6,2),

  data           jsonb not null default '{}'::jsonb,   -- the whole job: answers, rooms, windows
  result         jsonb not null default '{}'::jsonb,   -- snapshot of the numbers at last save

  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists load_jobs_user on public.load_jobs (user_id, created_at desc);
create index if not exists load_jobs_job_number on public.load_jobs (job_number);

drop trigger if exists load_jobs_touch on public.load_jobs;
create trigger load_jobs_touch before update on public.load_jobs
  for each row execute function public.touch_updated_at();

alter table public.load_jobs enable row level security;

-- A tech sees and edits only his own jobs.
drop policy if exists "own load jobs" on public.load_jobs;
create policy "own load jobs" on public.load_jobs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Managers and administrators see everyone's, and can fix a tech's job.
drop policy if exists "managers manage load jobs" on public.load_jobs;
create policy "managers manage load jobs" on public.load_jobs
  for all using (public.is_manager()) with check (public.is_manager());
