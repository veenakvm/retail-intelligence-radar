-- Scoring tab: the team's editable ICP playbook (criteria, priority lines, personas, verticals, messaging),
-- plus the extra public-source research on each account (QA hiring detail, app quality, who tests today).
create table if not exists playbook_settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table playbook_settings enable row level security;
drop policy if exists "Team can read the playbook" on playbook_settings;
drop policy if exists "Team can change the playbook" on playbook_settings;
create policy "Team can read the playbook" on playbook_settings for select to authenticated using (is_team_member());
create policy "Team can change the playbook" on playbook_settings for all to authenticated using (is_team_member()) with check (is_team_member());
insert into playbook_settings (id) values (1) on conflict (id) do nothing;

alter table opportunities add column if not exists segment text;   -- USA, India or India GCC
alter table opportunities add column if not exists intel jsonb;    -- {qa_hiring, app_quality, test_setup}
