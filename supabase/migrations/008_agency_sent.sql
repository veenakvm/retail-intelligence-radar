/*
  Remember who has been sent to the research agency, so the next export leaves them out.
  Run once in the Supabase SQL editor (after 007_people_in_news.sql).
*/
alter table contacts add column if not exists agency_sent_at timestamptz;
