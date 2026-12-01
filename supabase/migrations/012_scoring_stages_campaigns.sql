/*
  1. Scoring parameters with weights: every score is the weighted average of per-parameter ratings (0-10).
  2. Contact stages (like the pipeline).
  3. Email campaigns: contacts marked for a 5-email sequence (first email + 4 follow-ups).
  Run once in the Supabase SQL editor (after 011_account_profile.sql).
*/
create table if not exists scoring_parameters (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  weight integer not null default 0 check (weight between 0 and 100),
  sort_order integer not null default 0,
  active boolean not null default true,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table scoring_parameters enable row level security;
drop policy if exists "Team can read scoring parameters" on scoring_parameters;
drop policy if exists "Team can change scoring parameters" on scoring_parameters;
create policy "Team can read scoring parameters" on scoring_parameters for select to authenticated using (is_team_member());
create policy "Team can change scoring parameters" on scoring_parameters for all to authenticated using (is_team_member()) with check (is_team_member());

-- The parameters the scoring has used so far, with starting weights (total 100).
insert into scoring_parameters (name, description, weight, sort_order)
select * from (values
  ('Technology change', 'An explicit new app, website, e-commerce platform, ERP, POS or AI programme', 20, 1),
  ('Specific named event', 'A named, specific event at the company (not a vague plan or market commentary)', 10, 2),
  ('Scale of the change', 'Number of stores, markets or users affected; size of the funding round or deal', 10, 3),
  ('Builds its own software', 'In-house engineering that builds and releases its own apps, website or store systems', 15, 4),
  ('Company size', 'Inside the ICP size band (about 200+ employees; larger for enterprise retailers)', 10, 5),
  ('Retail division fit', 'A focus retail division (fashion, jewellery, beauty, electronics, quick commerce and others)', 10, 6),
  ('India or USA presence', 'Operates or has a technology team in India or the USA', 5, 7),
  ('Hiring for QA', 'Open roles for QA, SDET, test automation or quality engineering', 10, 8),
  ('Recency', 'How recent the news or change is', 10, 9)
) as v(name, description, weight, sort_order)
where not exists (select 1 from scoring_parameters);

alter table signals add column if not exists param_ratings jsonb;
alter table opportunities add column if not exists param_ratings jsonb;

-- Recalculates every stored score from its ratings with the current weights (no AI needed).
create or replace function radar_recompute_scores() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer := 0;
begin
  if not is_team_member() then raise exception 'Not a team member'; end if;
  with w as (select name, weight from scoring_parameters where active and weight > 0),
  s as (
    select sg.id, round(100.0 * sum(w.weight * least(greatest((r.value)::numeric, 0), 10) / 10.0) / nullif(sum(w.weight), 0))::int as score
    from signals sg cross join lateral jsonb_each_text(sg.param_ratings) r join w on w.name = r.key
    where sg.param_ratings is not null and sg.relevant and r.value ~ '^[0-9]+(\.[0-9]+)?$'
    group by sg.id)
  update signals set fit_score = s.score from s where signals.id = s.id and s.score is not null;
  get diagnostics n = row_count;
  with w as (select name, weight from scoring_parameters where active and weight > 0),
  o as (
    select op.id, round(100.0 * sum(w.weight * least(greatest((r.value)::numeric, 0), 10) / 10.0) / nullif(sum(w.weight), 0))::int as score
    from opportunities op cross join lateral jsonb_each_text(op.param_ratings) r join w on w.name = r.key
    where op.param_ratings is not null and r.value ~ '^[0-9]+(\.[0-9]+)?$'
    group by op.id)
  update opportunities set fit_score = o.score from o where opportunities.id = o.id and o.score is not null;
  -- Priority follows the score: 51+ High, 30-50 Medium, 29 and below Low.
  update opportunities op set priority = case when sc >= 51 then 'High' when sc >= 30 then 'Medium' else 'Low' end
  from (select o2.id, coalesce(sg.fit_score, o2.fit_score) as sc from opportunities o2 left join signals sg on sg.id = o2.signal_id) x
  where op.id = x.id and x.sc is not null and op.stage <> 'Closed';
  return n;
end;
$$;
revoke execute on function radar_recompute_scores() from public, anon;
grant execute on function radar_recompute_scores() to authenticated;

-- Contact stages, like the pipeline.
alter table contacts add column if not exists stage text not null default 'New';
update contacts set stage = 'Ready to contact' where stage = 'New' and (email <> '' or phone <> '');

-- Email campaign: first email + up to 4 follow-ups.
alter table contacts add column if not exists campaign_status text not null default '';   -- '' | active | replied | stopped | completed
alter table contacts add column if not exists campaign_step integer not null default 0;   -- emails sent so far (0-5)
alter table contacts add column if not exists campaign_next_due date;
alter table contacts add column if not exists campaign_last_sent_at timestamptz;
alter table contacts add column if not exists campaign_added_at timestamptz;
alter table contacts add column if not exists campaign_draft jsonb;                      -- the drafted next email {subject, body, step}
