-- 017: Forex charges on the bill and the live market exchange rate.
-- forex_pct: the bank's markup on overseas card payments plus GST on it (3.5% + 18% of 3.5% = 4.13%).
-- extras_pct now means only the GST on the Anthropic invoice (was tax + card charges together).
alter table billing_settings add column if not exists forex_pct numeric(5,2) not null default 4.13;
alter table billing_settings add column if not exists rate_auto boolean not null default true;
alter table billing_settings add column if not exists rate_source text not null default '';
alter table billing_settings add column if not exists rate_date date;
update billing_settings set extras_pct = 18 where extras_pct = 23;
