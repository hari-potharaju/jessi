-- Run in Supabase SQL Editor after 001_initial.sql
-- Audit table for jobs that failed the pre-filter

create table if not exists rejected_jobs (
  id            uuid primary key default gen_random_uuid(),
  source        text,
  title         text,
  company       text,
  location      text,
  url           text,
  reject_reason text,
  rejected_at   timestamptz default now()
);

create index if not exists rejected_jobs_reason on rejected_jobs (reject_reason);
create index if not exists rejected_jobs_at     on rejected_jobs (rejected_at desc);
