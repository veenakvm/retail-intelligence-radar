-- 024: QA/QE-specific account intelligence (ICP deck), sales rating, QA angle on news, ₹5,000 monthly AI budget.
alter table signals add column if not exists qa_angle text;

alter table opportunities add column if not exists vertical text not null default '';
alter table opportunities add column if not exists subcategory text not null default '';
alter table opportunities add column if not exists icp_score integer;
alter table opportunities add column if not exists icp_breakdown jsonb;
alter table opportunities add column if not exists qa_reason text not null default '';
alter table opportunities add column if not exists tech_landscape text not null default '';
alter table opportunities add column if not exists qe_launches text not null default '';
alter table opportunities add column if not exists release_cadence text not null default '';
alter table opportunities add column if not exists funding text not null default '';
alter table opportunities add column if not exists sales_rating integer check (sales_rating between 1 and 5);
alter table opportunities add column if not exists sales_rating_note text not null default '';
alter table opportunities add column if not exists qa_checked_at timestamptz;

update billing_settings set monthly_cap_inr = 5000 where id = 1;
