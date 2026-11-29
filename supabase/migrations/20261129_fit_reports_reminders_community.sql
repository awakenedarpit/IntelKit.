-- IntelKit: Fit Reports, Reminders, User Applications 2.0 & Community Submissions Schema
-- Migration: 20261129_fit_reports_reminders_community.sql
-- Production-ready, idempotent Supabase migration.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 0. Generic updated_at trigger helper
-- ---------------------------------------------------------------------------
create or replace function public.handle_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- ---------------------------------------------------------------------------
-- 1. Extend opportunities table
-- ---------------------------------------------------------------------------
alter table public.opportunities add column if not exists visibility_status text not null default 'approved';
alter table public.opportunities add column if not exists submitted_by text;
alter table public.opportunities add column if not exists is_community boolean not null default false;

create index if not exists idx_opportunities_visibility on public.opportunities(visibility_status);
create index if not exists idx_opportunities_is_community on public.opportunities(is_community);
create index if not exists idx_opportunities_submitted_by on public.opportunities(submitted_by);

-- Update RLS for opportunities
alter table public.opportunities enable row level security;
drop policy if exists "Public can read opportunities" on public.opportunities;
drop policy if exists "Public can read approved opportunities" on public.opportunities;
create policy "Public can read approved opportunities" on public.opportunities
  for select using (
    coalesce(visibility_status, 'approved') = 'approved'
    or (auth.uid() is not null and submitted_by = auth.uid()::text)
  );

drop policy if exists "Authenticated users can submit opportunities" on public.opportunities;
create policy "Authenticated users can submit opportunities" on public.opportunities
  for insert with check (
    auth.uid() is not null
    and (submitted_by is null or submitted_by = auth.uid()::text)
  );

drop policy if exists "Users can update own submitted opportunities" on public.opportunities;
create policy "Users can update own submitted opportunities" on public.opportunities
  for update using (
    auth.uid() is not null and submitted_by = auth.uid()::text
  ) with check (
    auth.uid() is not null and submitted_by = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- 2. opportunity_fit_reports
-- ---------------------------------------------------------------------------
create table if not exists public.opportunity_fit_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  opportunity_id text not null,
  overall_score integer not null check (overall_score between 0 and 100),
  eligibility_status text not null check (eligibility_status in ('Eligible', 'Potentially Eligible', 'Not Eligible', 'Insufficient Info')),
  recommendation text not null check (recommendation in ('Apply Now', 'Apply After Preparation', 'Consider Alternatives', 'Not Eligible')),
  report_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint opportunity_fit_reports_user_opp_key unique (user_id, opportunity_id)
);

create index if not exists idx_opportunity_fit_reports_user on public.opportunity_fit_reports(user_id, created_at desc);
create index if not exists idx_opportunity_fit_reports_opp on public.opportunity_fit_reports(opportunity_id);

drop trigger if exists set_opportunity_fit_reports_updated_at on public.opportunity_fit_reports;
create trigger set_opportunity_fit_reports_updated_at
  before update on public.opportunity_fit_reports
  for each row execute function public.handle_updated_at();

alter table public.opportunity_fit_reports enable row level security;

drop policy if exists "Users manage own fit reports" on public.opportunity_fit_reports;
create policy "Users manage own fit reports" on public.opportunity_fit_reports
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 3. user_applications (Application Tracker 2.0)
-- ---------------------------------------------------------------------------
create table if not exists public.user_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  opportunity_id text not null,
  application_status text not null default 'Saved' check (
    application_status in (
      'Interested',
      'Saved',
      'Preparing',
      'Ready',
      'Applied',
      'Under Review',
      'Shortlisted',
      'Interview Round',
      'Selected',
      'Rejected',
      'Withdrawn'
    )
  ),
  applied_at timestamptz,
  personal_notes text not null default '',
  activity_history jsonb not null default '[]'::jsonb,
  opportunity jsonb default null,
  deadline timestamptz default null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_applications_user_opp_key unique (user_id, opportunity_id)
);

create index if not exists idx_user_applications_user_status on public.user_applications(user_id, application_status);
create index if not exists idx_user_applications_user_updated on public.user_applications(user_id, updated_at desc);
create index if not exists idx_user_applications_opp on public.user_applications(opportunity_id);

drop trigger if exists set_user_applications_updated_at on public.user_applications;
create trigger set_user_applications_updated_at
  before update on public.user_applications
  for each row execute function public.handle_updated_at();

alter table public.user_applications enable row level security;

drop policy if exists "Users manage own applications" on public.user_applications;
create policy "Users manage own applications" on public.user_applications
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 4. opportunity_reminders
-- ---------------------------------------------------------------------------
create table if not exists public.opportunity_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  opportunity_id text not null,
  reminder_datetime timestamptz not null,
  reminder_type text not null default 'deadline_day' check (
    reminder_type in ('7_days', '3_days', '1_day', 'deadline_day', 'custom')
  ),
  is_enabled boolean not null default true,
  delivery_status text not null default 'pending' check (
    delivery_status in ('pending', 'scheduled', 'sent', 'failed', 'dismissed')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_opportunity_reminders_user on public.opportunity_reminders(user_id, reminder_datetime);
create index if not exists idx_opportunity_reminders_opp on public.opportunity_reminders(opportunity_id);
create index if not exists idx_opportunity_reminders_worker on public.opportunity_reminders(is_enabled, delivery_status, reminder_datetime);

drop trigger if exists set_opportunity_reminders_updated_at on public.opportunity_reminders;
create trigger set_opportunity_reminders_updated_at
  before update on public.opportunity_reminders
  for each row execute function public.handle_updated_at();

alter table public.opportunity_reminders enable row level security;

drop policy if exists "Users manage own reminders" on public.opportunity_reminders;
create policy "Users manage own reminders" on public.opportunity_reminders
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 5. notification_history
-- ---------------------------------------------------------------------------
create table if not exists public.notification_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  opportunity_id text,
  reminder_id uuid references public.opportunity_reminders(id) on delete set null,
  notification_channel text not null default 'in_app' check (
    notification_channel in ('in_app', 'email', 'telegram', 'push')
  ),
  title text not null,
  message text not null,
  delivery_status text not null default 'unread' check (
    delivery_status in ('unread', 'read', 'sent', 'delivered', 'failed')
  ),
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_notification_history_user on public.notification_history(user_id, delivery_status, sent_at desc);
create index if not exists idx_notification_history_reminder on public.notification_history(reminder_id);

alter table public.notification_history enable row level security;

drop policy if exists "Users manage own notifications" on public.notification_history;
create policy "Users manage own notifications" on public.notification_history
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 6. opportunity_submissions (Community Submissions Pool)
-- ---------------------------------------------------------------------------
create table if not exists public.opportunity_submissions (
  id uuid primary key default gen_random_uuid(),
  submitted_by uuid references auth.users(id) on delete set null,
  submitted_url text not null,
  opportunity_id text,
  category text not null default 'Opportunity',
  submission_status text not null default 'Pending' check (
    submission_status in ('Pending', 'Processing', 'Approved', 'Rejected', 'Duplicate')
  ),
  moderation_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_opportunity_submissions_url on public.opportunity_submissions(submitted_url);
create index if not exists idx_opportunity_submissions_status on public.opportunity_submissions(submission_status, created_at desc);
create index if not exists idx_opportunity_submissions_user on public.opportunity_submissions(submitted_by);

drop trigger if exists set_opportunity_submissions_updated_at on public.opportunity_submissions;
create trigger set_opportunity_submissions_updated_at
  before update on public.opportunity_submissions
  for each row execute function public.handle_updated_at();

alter table public.opportunity_submissions enable row level security;

drop policy if exists "Users view own or approved submissions" on public.opportunity_submissions;
create policy "Users view own or approved submissions" on public.opportunity_submissions
  for select using (
    (auth.uid() is not null and submitted_by = auth.uid())
    or submission_status = 'Approved'
  );

drop policy if exists "Authenticated users can create submissions" on public.opportunity_submissions;
create policy "Authenticated users can create submissions" on public.opportunity_submissions
  for insert with check (
    auth.uid() is not null
    and (submitted_by is null or submitted_by = auth.uid())
  );

drop policy if exists "Users can update own pending submissions" on public.opportunity_submissions;
create policy "Users can update own pending submissions" on public.opportunity_submissions
  for update using (
    auth.uid() is not null and submitted_by = auth.uid() and submission_status = 'Pending'
  ) with check (
    auth.uid() is not null and submitted_by = auth.uid() and submission_status = 'Pending'
  );

drop policy if exists "Users can delete own pending submissions" on public.opportunity_submissions;
create policy "Users can delete own pending submissions" on public.opportunity_submissions
  for delete using (
    auth.uid() is not null and submitted_by = auth.uid() and submission_status = 'Pending'
  );

-- ---------------------------------------------------------------------------
-- 7. Permissions & Grants
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.opportunity_fit_reports to authenticated;
grant select, insert, update, delete on public.user_applications to authenticated;
grant select, insert, update, delete on public.opportunity_reminders to authenticated;
grant select, insert, update, delete on public.notification_history to authenticated;
grant select, insert, update, delete on public.opportunity_submissions to authenticated;
grant select on public.opportunity_submissions to anon;
grant select on public.opportunities to anon, authenticated;
grant insert, update on public.opportunities to authenticated;

grant all on public.opportunity_fit_reports to service_role;
grant all on public.user_applications to service_role;
grant all on public.opportunity_reminders to service_role;
grant all on public.notification_history to service_role;
grant all on public.opportunity_submissions to service_role;
grant all on public.opportunities to service_role;
