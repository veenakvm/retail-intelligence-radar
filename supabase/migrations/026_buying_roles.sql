-- Buying committee role per contact (Budget Holder, Decision-Maker, Champion, Influencer, Operational User,
-- End-User, Gatekeeper, Blocker). Empty = worked out from the job title in the app.
alter table contacts add column if not exists buying_role text not null default '';
