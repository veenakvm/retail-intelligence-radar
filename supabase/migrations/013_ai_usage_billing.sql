-- 013: Record AI token usage and cost for client billing (Admin → Usage & cost).

create table if not exists ai_usage (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  activity text not null,
  detail text,
  model text not null default '',
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cache_read_tokens bigint not null default 0,
  cache_write_tokens bigint not null default 0,
  web_searches int not null default 0,
  cost_usd numeric(12,6) not null default 0,
  source text not null default 'app',          -- collector | app | manual
  user_id uuid default auth.uid()
);
create index if not exists ai_usage_created_idx on ai_usage (created_at);
alter table ai_usage enable row level security;
drop policy if exists "Team can read AI usage" on ai_usage;
create policy "Team can read AI usage" on ai_usage for select to authenticated using (is_team_member());
drop policy if exists "Team can add AI usage" on ai_usage;
create policy "Team can add AI usage" on ai_usage for insert to authenticated with check (is_team_member());
drop policy if exists "Team can remove manual usage" on ai_usage;
create policy "Team can remove manual usage" on ai_usage for delete to authenticated using (is_team_member() and source = 'manual');

-- Usage summed per month and activity (the page reads this instead of every row).
create or replace view ai_usage_monthly with (security_invoker = true) as
select to_char(date_trunc('month', created_at at time zone 'Asia/Kolkata'), 'YYYY-MM') as month,
       activity, source,
       count(*) as calls,
       sum(input_tokens + cache_read_tokens + cache_write_tokens) as input_tokens,
       sum(output_tokens) as output_tokens,
       sum(web_searches) as web_searches,
       sum(cost_usd) as cost_usd
from ai_usage group by 1, 2, 3;

-- Billing settings (one row): exchange rate, margin, GST and the bill's header.
create table if not exists billing_settings (
  id int primary key default 1 check (id = 1),
  usd_inr numeric(10,4) not null default 88,
  markup_pct numeric(6,2) not null default 0,
  gst_pct numeric(5,2) not null default 18,
  bill_from text not null default '',
  bill_to text not null default '',
  gstin text not null default '',
  notes text not null default '',
  updated_at timestamptz not null default now()
);
insert into billing_settings (id) values (1) on conflict do nothing;
alter table billing_settings enable row level security;
drop policy if exists "Team can read billing settings" on billing_settings;
create policy "Team can read billing settings" on billing_settings for select to authenticated using (is_team_member());
drop policy if exists "Team can change billing settings" on billing_settings;
create policy "Team can change billing settings" on billing_settings for update to authenticated using (is_team_member()) with check (is_team_member());
