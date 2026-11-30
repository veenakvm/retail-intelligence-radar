/*
  People named in the news: executives named in each article (name + title), so the team
  can find the right person at an account without a contact-data tool.
  Run once in the Supabase SQL editor (after 006_gtm_workflows.sql).
*/
alter table signals add column if not exists people jsonb;
create index if not exists signals_company_lower_idx on signals (lower(company));
