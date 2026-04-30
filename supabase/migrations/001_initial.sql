-- Jessi — initial schema
-- Run this in Supabase SQL Editor: https://supabase.com/dashboard/project/_/sql

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- ─────────────────────────────────────────────
-- JOBS
-- ─────────────────────────────────────────────
create table if not exists jobs (
  id          uuid primary key default gen_random_uuid(),
  source      text not null,           -- 'linkedin' | 'adzuna' | 'indeed'
  title       text not null,
  company     text not null,
  location    text,
  description text,
  url         text unique not null,
  salary      text,
  posted_at   timestamptz,
  fetched_at  timestamptz default now(),
  ai_score    integer,
  ai_reason   text,
  ai_tags     text[],
  status      text not null default 'new',   -- 'new' | 'approved' | 'skipped' | 'applied'
  skip_reason text
);

create index if not exists jobs_status_score on jobs (status, ai_score desc);
create index if not exists jobs_fetched_at   on jobs (fetched_at desc);

-- ─────────────────────────────────────────────
-- PREFERENCES  (single row per user)
-- ─────────────────────────────────────────────
create table if not exists preferences (
  id                 uuid primary key default gen_random_uuid(),
  job_categories     text[]   default '{}',
  target_companies   text[]   default '{}',
  negative_list      text[]   default '{}',
  cities             text[]   default '{}',
  score_threshold    integer  default 60,
  custom_keywords    text[]   default '{}',
  experience_levels  text[]   default '{}',
  job_types          text[]   default '{}',
  remote_preference  text     default 'Hybrid ok',
  updated_at         timestamptz default now()
);

-- ─────────────────────────────────────────────
-- LEARNED PREFERENCES  (single row)
-- ─────────────────────────────────────────────
create table if not exists learned_preferences (
  id                   uuid primary key default gen_random_uuid(),
  cover_letter_style   jsonb    default '{}',
  skip_reason_counts   jsonb    default '{}',
  avg_saved_score      numeric  default 0,
  avg_skipped_score    numeric  default 0,
  positive_signals     text[]   default '{}',
  negative_signals     text[]   default '{}',
  chat_derived_prefs   jsonb    default '{}',
  last_updated         timestamptz default now()
);

-- ─────────────────────────────────────────────
-- GENERATED ASSETS  (cover letters, resumes, etc.)
-- ─────────────────────────────────────────────
create table if not exists generated_assets (
  id           uuid primary key default gen_random_uuid(),
  job_id       uuid references jobs(id) on delete cascade,
  type         text not null,        -- 'cover_letter' | 'resume' | 'free_response'
  content      text,
  user_rating  integer,              -- 1–5
  user_edits   text,
  generated_at timestamptz default now()
);

-- ─────────────────────────────────────────────
-- CONTACTS  (networking engine)
-- ─────────────────────────────────────────────
create table if not exists contacts (
  id               uuid primary key default gen_random_uuid(),
  job_id           uuid references jobs(id) on delete set null,
  company          text,
  name             text,
  title            text,
  linkedin_url     text,
  email            text,
  contact_type     text,             -- 'recruiter' | 'hiring_manager' | 'alumni' | 'woc_in_tech'
  outreach_status  text default 'pending',
  connection_note  text,
  dm_message       text,
  sent_at          timestamptz,
  replied_at       timestamptz
);

-- ─────────────────────────────────────────────
-- CHAT HISTORY
-- ─────────────────────────────────────────────
create table if not exists chat_history (
  id         uuid primary key default gen_random_uuid(),
  role       text not null,          -- 'user' | 'assistant'
  content    text not null,
  created_at timestamptz default now()
);
