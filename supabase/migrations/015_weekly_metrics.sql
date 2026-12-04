-- 015: Weekly report repository: one row per week (Monday, India time) with every report number,
-- computed from the live data, plus the typed-in numbers of the reports.

create or replace view weekly_metrics with (security_invoker = true) as
with
  s as (select (date_trunc('week', fetched_at at time zone 'Asia/Kolkata'))::date as wk,
               count(*) as received, count(*) filter (where relevant) as relevant
        from signals group by 1),
  o as (select (date_trunc('week', created_at at time zone 'Asia/Kolkata'))::date as wk, count(*) as added
        from opportunities group by 1),
  x as (select (date_trunc('week', agency_sent_at at time zone 'Asia/Kolkata'))::date as wk, count(*) as extracted
        from contacts where agency_sent_at is not null group by 1),
  e as (select (date_trunc('week', created_at at time zone 'Asia/Kolkata'))::date as wk,
               count(*) filter (where event = 'sent') as emails_sent, count(*) filter (where event = 'replied') as replied
        from campaign_events group by 1),
  u as (select week_start as wk, count(*) as reports_submitted,
               sum(positive_responses) as positive_responses, sum(meetings_booked) as meetings_booked, sum(conversions) as conversions
        from weekly_user_inputs group by 1),
  t as (select week_start as wk, positive_responses, meetings_booked, conversions, generated_at,
               (coalesce(highlights, '') <> '' or coalesce(lowlights, '') <> '' or coalesce(next_week_plan, '') <> '') as has_notes
        from weekly_inputs),
  weeks as (select wk from s union select wk from o union select wk from x union select wk from e union select wk from u union select wk from t)
select w.wk as week_start,
       coalesce(s.received, 0) as signals_received,
       coalesce(s.relevant, 0) as relevant_signals,
       coalesce(o.added, 0) as added_to_pipeline,
       coalesce(x.extracted, 0) as contacts_extracted,
       coalesce(t.positive_responses, u.positive_responses) as positive_responses,
       coalesce(t.meetings_booked, u.meetings_booked) as meetings_booked,
       coalesce(t.conversions, u.conversions) as conversions,
       coalesce(e.emails_sent, 0) as emails_sent,
       coalesce(e.replied, 0) as emails_replied,
       coalesce(u.reports_submitted, 0) as reports_submitted,
       t.generated_at as consolidated_at,
       coalesce(t.has_notes, false) as has_notes
from weeks w
left join s on s.wk = w.wk left join o on o.wk = w.wk left join x on x.wk = w.wk
left join e on e.wk = w.wk left join u on u.wk = w.wk left join t on t.wk = w.wk;
