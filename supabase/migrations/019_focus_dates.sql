-- Sales focus (Must win / Hot lead / Must close / Must add to pipeline), three source categories,
-- and dates the team enters. Run once in the Supabase SQL editor.
alter table opportunities add column if not exists focus text not null default '';
alter table opportunities add column if not exists next_followup_date date;
alter table opportunities add column if not exists expected_close_date date;
alter table opportunities add column if not exists last_contacted_date date;

-- Carry over the earlier tick boxes.
update opportunities set focus = 'Must close' where focus = '' and must_close;
update opportunities set focus = 'Must add to pipeline' where focus = '' and must_add;

-- Three source categories.
update opportunities set source = case
  when signal_id is not null or auto_created then 'Sourced from public domain'
  when source <> '' then 'Uploaded from CRM'
  else 'Manually added' end
where source not in ('Manually added', 'Uploaded from CRM', 'Sourced from public domain');
