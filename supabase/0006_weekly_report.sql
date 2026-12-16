-- Job-opening monitor — weekly company report. Run once in the Supabase SQL
-- editor (same project as 0002–0005).
--
--   monitor_weekly_report — one row per America/New_York week (keyed on its
--     Monday) whose report went out. This is the once-a-week guard: the weekly
--     workflow declares two Monday cron lines because GitHub cron has no DST and
--     fires hours late, so the job asks this table "has this week's report gone
--     out?" instead of trusting the clock. The first run of the week sends and
--     inserts; every later run finds the row and stops.
--
-- Counts only, on purpose. The report itself is company-level, and nothing from
-- the local networking overlay (people, profile links) is ever written here.
--
-- Same access model as the other monitor tables: RLS on with no policies, and an
-- explicit grant to service_role (the only role that touches it).

create table if not exists public.monitor_weekly_report (
  week_start date primary key,               -- Monday of the America/New_York week
  companies  int  not null default 0,        -- viable employers in the report
  roles      int  not null default 0,        -- matching NYC SWE/DE roles counted
  unviable   int  not null default 0,        -- NYC employers skipped: no H-1B record
  sent_at    timestamptz not null default now()
);

alter table public.monitor_weekly_report enable row level security;

grant usage on schema public to service_role;
grant all on public.monitor_weekly_report to service_role;
