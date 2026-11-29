-- Resume Profile Extension Migration
-- Adds structured profile fields and JSONB sections extracted from resumes
-- Non-breaking: preserves existing full_name, education, skills, interests

alter table public.profiles
  add column if not exists headline text not null default '',
  add column if not exists phone text not null default '',
  add column if not exists location text not null default '',
  add column if not exists linkedin_url text not null default '',
  add column if not exists github_url text not null default '',
  add column if not exists portfolio_url text not null default '',
  add column if not exists education_details jsonb not null default '[]'::jsonb,
  add column if not exists skills_breakdown jsonb not null default '{}'::jsonb,
  add column if not exists projects jsonb not null default '[]'::jsonb,
  add column if not exists experience jsonb not null default '[]'::jsonb,
  add column if not exists certifications jsonb not null default '[]'::jsonb,
  add column if not exists achievements jsonb not null default '[]'::jsonb;

-- Helpful GIN index for querying skills or structured details if needed
create index if not exists profiles_skills_breakdown_gin on public.profiles using gin (skills_breakdown);
create index if not exists profiles_projects_gin on public.profiles using gin (projects);
create index if not exists profiles_experience_gin on public.profiles using gin (experience);
