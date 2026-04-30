-- Run after 003_runs_and_nl.sql

-- ── ATS discovery tracking ────────────────────────────────────────────────────
-- Logs every company Claude suggested so we never repeat the same company
-- twice in one day and can deprioritize companies that never had jobs.
create table if not exists suggested_companies (
  id             uuid        primary key default gen_random_uuid(),
  company_name   text        not null,
  slug_guess     text,                      -- Claude's ATS slug suggestion
  suggested_date date        not null default current_date,
  had_greenhouse boolean     not null default false,
  had_lever      boolean     not null default false,
  had_ashby      boolean     not null default false,
  jobs_found     integer     not null default 0,
  last_suggested timestamptz not null default now()
);

create index suggested_companies_date on suggested_companies (suggested_date desc);
create index suggested_companies_name on suggested_companies (lower(company_name));

-- ── Resume text in preferences ────────────────────────────────────────────────
-- User can paste their resume in Settings; used by Claude scorer and ATS discovery.
alter table preferences
  add column if not exists resume_text text not null default '';
