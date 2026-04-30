-- Run in Supabase SQL Editor after 002_rejected_jobs.sql

-- ── Natural language preference fields ──────────────────────────────────────
alter table preferences
  add column if not exists nl_want      text not null default '',
  add column if not exists nl_dont_want text not null default '';

-- ── Search / rescore run tracking ───────────────────────────────────────────
create table if not exists search_runs (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  type       text not null,   -- 'sweep' | 'rescore' | 'clear'
  stats      jsonb default '{}'
);

-- ── Job run columns ──────────────────────────────────────────────────────────
alter table jobs
  add column if not exists first_seen_run_id uuid,
  add column if not exists last_scored_run_id uuid,
  add column if not exists last_scored_at timestamptz;

-- Allow archiving jobs without deleting them
-- (status column already exists; just documents the new 'archived' value)
