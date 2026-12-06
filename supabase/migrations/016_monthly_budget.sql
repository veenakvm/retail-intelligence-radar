-- 016: Monthly AI budget. The collector stops the web searches at search_stop_pct of the cap
-- and all AI work at the cap. Costs are counted with tax and overseas card charges (extras_pct).
alter table billing_settings add column if not exists monthly_cap_inr numeric(10,2) not null default 3500;
alter table billing_settings add column if not exists extras_pct numeric(5,2) not null default 23;
alter table billing_settings add column if not exists search_stop_pct numeric(5,2) not null default 80;
