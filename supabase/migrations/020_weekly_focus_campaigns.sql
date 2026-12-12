-- 020: Weekly report repository gains email campaigns started, and accounts and contacts added
-- by source (Manually added / Uploaded from CRM / Sourced from public domain). Run once in Supabase.

create or replace view weekly_metrics with (security_invoker = true) as
with
  s as (select (date_trunc('week', fetched_at at time zone 'Asia/Kolkata'))::date as wk,
               count(*) as received, count(*) filter (where relevant) as relevant
        from signals group by 1),
  o as (select (date_trunc('week', created_at at time zone 'Asia/Kolkata'))::date as wk, count(*) as added,
               count(*) filter (where src = 'Uploaded from CRM') as crm,
               count(*) filter (where src = 'Manually added') as manual,
               count(*) filter (where src = 'Sourced from public domain') as public
        from (select created_at, case
                when source in ('Manually added', 'Uploaded from CRM', 'Sourced from public domain') then source
                when signal_id is not null or auto_created then 'Sourced from public domain'
                when source <> '' then 'Uploaded from CRM' else 'Manually added' end as src
              from opportunities) oo group by 1),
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
  cs as (select (date_trunc('week', campaign_added_at at time zone 'Asia/Kolkata'))::date as wk, count(*) as started
         from contacts where campaign_added_at is not null group by 1),
  ca as (select (date_trunc('week', created_at at time zone 'Asia/Kolkata'))::date as wk, count(*) as added,
                count(*) filter (where src = 'Uploaded from CRM') as crm,
                count(*) filter (where src = 'Manually added') as manual,
                count(*) filter (where src = 'Sourced from public domain') as public
         from (select created_at, case
                 when source in ('Manually added', 'Uploaded from CRM', 'Sourced from public domain') then source
                 when source ~* '(web search|news|linkedin|public)' then 'Sourced from public domain'
                 when source ~* '(upload|crm|import|agency)' then 'Uploaded from CRM'
                 else 'Manually added' end as src
               from contacts) cc group by 1),
  weeks as (select wk from s union select wk from o union select wk from x union select wk from e union select wk from u
            union select wk from t union select wk from cs union select wk from ca)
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
       coalesce(t.has_notes, false) as has_notes,
       coalesce(cs.started, 0) as campaigns_started,
       coalesce(o.crm, 0) as accounts_from_crm,
       coalesce(o.manual, 0) as accounts_manual,
       coalesce(o.public, 0) as accounts_public,
       coalesce(ca.added, 0) as contacts_added,
       coalesce(ca.crm, 0) as contacts_from_crm,
       coalesce(ca.manual, 0) as contacts_manual,
       coalesce(ca.public, 0) as contacts_public
from weeks w
left join s on s.wk = w.wk left join o on o.wk = w.wk left join x on x.wk = w.wk
left join e on e.wk = w.wk left join u on u.wk = w.wk left join t on t.wk = w.wk
left join cs on cs.wk = w.wk left join ca on ca.wk = w.wk;
