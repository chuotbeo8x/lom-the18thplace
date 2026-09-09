-- PostgreSQL numeric NaN satisfies ordinary >= 0 / > 0 checks. Reject it
-- at the canonical tables, including writes through trusted RPCs. Existing
-- nonnegative checks and numeric precision limits remain in force.
-- Validation intentionally fails if existing data needs explicit remediation.
alter table public.bookings add constraint bookings_finite_amounts check (
  base_amount < 'Infinity'::numeric and cleaning_fee < 'Infinity'::numeric
  and tax_amount < 'Infinity'::numeric and discount_amount < 'Infinity'::numeric
  and total_amount < 'Infinity'::numeric and deposit_amount < 'Infinity'::numeric
);
alter table public.stock_balances add constraint stock_balances_finite_quantity
  check (quantity < 'Infinity'::numeric);
alter table public.stock_movements add constraint stock_movements_finite_quantity
  check (quantity < 'Infinity'::numeric);
alter table public.inventory_items add constraint inventory_items_finite_minimum
  check (minimum_stock < 'Infinity'::numeric);
alter table public.location_inventory_settings add constraint location_inventory_settings_finite_minimum
  check (minimum_stock < 'Infinity'::numeric);
alter table public.assets add constraint assets_finite_purchase_price
  check (purchase_price is null or purchase_price < 'Infinity'::numeric);
alter table public.maintenance_issues add constraint maintenance_issues_finite_cost
  check (cost is null or cost < 'Infinity'::numeric);
