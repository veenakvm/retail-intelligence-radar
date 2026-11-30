/*
  Weekly report per person: each team member fills in their own week; anyone can then
  generate the consolidated team report (stored in weekly_inputs).
  Run once in the Supabase SQL editor (after 009_weekly_inputs.sql).
*/
create table if not exists weekly_user_inputs (
  week_start date not null,
  user_id uuid not null default auth.uid() references team_members(user_id) on delete cascade,
  meetings_booked integer,
  conversions integer,
  highlights text not null default '',
  lowlights text not null default '',
  next_week_plan text not null default '',
  updated_at timestamptz not null default now(),
  primary key (week_start, user_id)
);
alter table weekly_user_inputs enable row level security;
drop policy if exists "Team can read personal weekly reports" on weekly_user_inputs;
drop policy if exists "People add their own weekly report" on weekly_user_inputs;
drop policy if exists "People edit their own weekly report" on weekly_user_inputs;
create policy "Team can read personal weekly reports" on weekly_user_inputs for select to authenticated using (is_team_member());
create policy "People add their own weekly report" on weekly_user_inputs for insert to authenticated with check (is_team_member() and user_id = auth.uid());
create policy "People edit their own weekly report" on weekly_user_inputs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table weekly_inputs add column if not exists generated_by uuid;
alter table weekly_inputs add column if not exists generated_at timestamptz;
