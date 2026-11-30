/*
  Weekly report: numbers and notes the team types in (meetings booked, conversions,
  highlights, lowlights, plan for next week), one row per week, editable by the team.
  Run once in the Supabase SQL editor.
*/
create table if not exists weekly_inputs (
  week_start date primary key,
  meetings_booked integer,
  conversions integer,
  highlights text not null default '',
  lowlights text not null default '',
  next_week_plan text not null default '',
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table weekly_inputs enable row level security;
drop policy if exists "Team can read weekly inputs" on weekly_inputs;
drop policy if exists "Team can add weekly inputs" on weekly_inputs;
drop policy if exists "Team can edit weekly inputs" on weekly_inputs;
create policy "Team can read weekly inputs" on weekly_inputs for select to authenticated using (is_team_member());
create policy "Team can add weekly inputs" on weekly_inputs for insert to authenticated with check (is_team_member());
create policy "Team can edit weekly inputs" on weekly_inputs for update to authenticated using (is_team_member()) with check (is_team_member());
