/*
  Account profile on pipeline opportunities (revenue, size, HQ, GCC, retail division, QA hiring),
  existing-client uploads with the same scoring as news signals, positive responses in the weekly
  report, and a button that asks for account details to be looked up now.
  Run once in the Supabase SQL editor (after 010_weekly_user_inputs.sql).
*/
alter table opportunities add column if not exists account_type text not null default 'Prospect';      -- Prospect | Existing client
alter table opportunities add column if not exists company_website text not null default '';
alter table opportunities add column if not exists retail_division text not null default '';
alter table opportunities add column if not exists annual_revenue text not null default '';
alter table opportunities add column if not exists employee_size text not null default '';
alter table opportunities add column if not exists headquarters text not null default '';
alter table opportunities add column if not exists locations text not null default '';
alter table opportunities add column if not exists gcc_status text not null default '';                -- GCC | Non-GCC | ''
alter table opportunities add column if not exists hiring_qa text not null default '';                 -- Yes | No | ''
alter table opportunities add column if not exists fit_score integer;
alter table opportunities add column if not exists score_reason text not null default '';
alter table opportunities add column if not exists score_improvement text not null default '';
alter table opportunities add column if not exists profile_sources text not null default '';
alter table opportunities add column if not exists enriched_at timestamptz;

alter table weekly_user_inputs add column if not exists positive_responses integer;
alter table weekly_inputs add column if not exists positive_responses integer;

-- Team members can ask for account details to be looked up now (starts the GitHub job).
create or replace function radar_request_enrichment() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_team_member() then raise exception 'Not a team member'; end if;
  perform radar_run_workflow('enrich-accounts.yml');
end;
$$;
revoke execute on function radar_request_enrichment() from public, anon;
grant execute on function radar_request_enrichment() to authenticated;
