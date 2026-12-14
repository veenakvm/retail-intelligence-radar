-- 023: where each contact is based (city, country), so the team can work only India-based people.
alter table contacts add column if not exists location text not null default '';
