-- Where each pipeline account came from (e.g. "Personal contacts"), and two flags the team sets:
-- Must close and Must add to pipeline. Run once in the Supabase SQL editor.
alter table opportunities add column if not exists source text not null default '';
alter table opportunities add column if not exists must_close boolean not null default false;
alter table opportunities add column if not exists must_add boolean not null default false;

-- Accounts uploaded before this change: label them "Uploaded" (relabel your personal ones from the pipeline).
update opportunities set source = 'Uploaded'
where source = '' and signal_id is null
  and next_action = 'Review the account profile and key people, then plan outreach';
