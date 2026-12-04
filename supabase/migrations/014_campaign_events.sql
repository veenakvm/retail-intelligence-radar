-- 014: Log of campaign emails marked as sent and contacts marked as replied (for the weekly report).

create table if not exists campaign_events (
  id bigserial primary key,
  contact_id uuid references contacts(id) on delete cascade,
  event text not null check (event in ('sent', 'replied')),
  step int,
  user_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists campaign_events_created_idx on campaign_events (created_at);
alter table campaign_events enable row level security;
drop policy if exists "Team can read campaign events" on campaign_events;
create policy "Team can read campaign events" on campaign_events for select to authenticated using (is_team_member());
drop policy if exists "Team can add campaign events" on campaign_events;
create policy "Team can add campaign events" on campaign_events for insert to authenticated with check (is_team_member());

-- Emails already marked as sent before this log existed (dated at the last send).
insert into campaign_events (contact_id, event, step, user_id, created_at)
select c.id, 'sent', s.step, null, coalesce(c.campaign_last_sent_at, c.campaign_added_at, now())
from contacts c cross join lateral generate_series(1, coalesce(c.campaign_step, 0)) as s(step)
where not exists (select 1 from campaign_events);
insert into campaign_events (contact_id, event, step, user_id, created_at)
select c.id, 'replied', c.campaign_step, null, coalesce(c.campaign_last_sent_at, now())
from contacts c
where c.campaign_status = 'replied' and not exists (select 1 from campaign_events where event = 'replied');
