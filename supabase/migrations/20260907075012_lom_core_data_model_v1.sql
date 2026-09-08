create extension if not exists btree_gist with schema extensions;

create schema if not exists private;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  logo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.people (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  email text,
  phone text,
  avatar_url text,
  status text not null default 'active' check (status in ('active','inactive','on_leave')),
  availability_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, email)
);

create table public.organization_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  person_id uuid references public.people(id) on delete set null,
  roles text[] not null default '{}',
  capability_overrides text[] not null default '{}',
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id),
  check (roles <@ array['owner','admin','location_manager','reception','housekeeping','maintenance','security','accountant','collaborator']::text[])
);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  code text not null,
  type text not null default 'other',
  description text,
  address text,
  contact_phone text,
  contact_email text,
  cover_image_url text,
  timezone text not null default 'Asia/Bangkok',
  default_check_in_time time,
  default_check_out_time time,
  status text not null default 'active' check (status in ('active','inactive','maintenance')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table public.membership_locations (
  membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (membership_id, location_id)
);

create table public.spaces (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  name text not null,
  code text not null,
  type text not null check (type in ('bedroom','living_room','kitchen','garden','warehouse','parking','swimming_pool','meeting_room','event_area','bbq_area','other')),
  description text,
  capacity integer not null default 1 check (capacity >= 0),
  floor_zone text,
  images text[] not null default '{}',
  amenities text[] not null default '{}',
  operational_status text not null default 'active' check (operational_status in ('active','maintenance','unavailable')),
  occupancy_status text not null default 'vacant' check (occupancy_status in ('vacant','reserved','occupied')),
  housekeeping_status text not null default 'clean' check (housekeeping_status in ('clean','dirty','inspecting')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (location_id, code)
);

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  space_id uuid references public.spaces(id) on delete set null,
  code text not null,
  name text not null,
  category text not null,
  description text,
  condition text not null default 'good' check (condition in ('good','needs_attention','damaged','lost','disposed')),
  purchase_date date,
  purchase_price numeric(16,2) check (purchase_price is null or purchase_price >= 0),
  warranty_until date,
  supplier text,
  images text[] not null default '{}',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (location_id, code)
);

create table public.maintenance_issues (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  space_id uuid references public.spaces(id) on delete set null,
  asset_id uuid references public.assets(id) on delete set null,
  reported_by_person_id uuid references public.people(id) on delete set null,
  reported_by_label text,
  assigned_to_person_id uuid references public.people(id) on delete set null,
  severity text not null default 'normal' check (severity in ('low','normal','high','critical')),
  description text not null,
  images text[] not null default '{}',
  status text not null default 'reported' check (status in ('reported','triaged','assigned','in_progress','resolved','closed')),
  resolution text,
  cost numeric(16,2) check (cost is null or cost >= 0),
  reported_at timestamptz not null default now(),
  resolved_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete restrict,
  customer_name text not null,
  customer_email text,
  customer_phone text,
  customer_identification text,
  guest_count integer not null default 1 check (guest_count > 0),
  start_at timestamptz not null,
  end_at timestamptz not null,
  type text not null check (type in ('overnight','day_use','event','internal','maintenance_block')),
  source text,
  booking_status text not null default 'draft' check (booking_status in ('draft','inquiry','pending','confirmed','checked_in','checked_out','cancelled','no_show')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','partial','paid','refunded')),
  base_amount numeric(16,2) not null default 0 check (base_amount >= 0),
  cleaning_fee numeric(16,2) not null default 0 check (cleaning_fee >= 0),
  tax_amount numeric(16,2) not null default 0 check (tax_amount >= 0),
  discount_amount numeric(16,2) not null default 0 check (discount_amount >= 0),
  total_amount numeric(16,2) not null default 0 check (total_amount >= 0),
  currency char(3) not null default 'VND',
  deposit_amount numeric(16,2) not null default 0 check (deposit_amount >= 0),
  notes text,
  special_requests text,
  created_by_person_id uuid references public.people(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (start_at < end_at)
);

create table public.space_reservations (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  space_id uuid not null references public.spaces(id) on delete cascade,
  booking_id uuid references public.bookings(id) on delete cascade,
  maintenance_issue_id uuid references public.maintenance_issues(id) on delete cascade,
  reservation_kind text not null check (reservation_kind in ('booking','maintenance','internal_block')),
  during tstzrange not null,
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not isempty(during)),
  check (
    (reservation_kind = 'booking' and booking_id is not null and maintenance_issue_id is null)
    or (reservation_kind = 'maintenance' and booking_id is null and maintenance_issue_id is not null)
    or (reservation_kind = 'internal_block' and booking_id is null and maintenance_issue_id is null)
  ),
  exclude using gist (space_id with =, during with &&) where (active)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  space_id uuid references public.spaces(id) on delete set null,
  booking_id uuid references public.bookings(id) on delete set null,
  asset_id uuid references public.assets(id) on delete set null,
  maintenance_issue_id uuid references public.maintenance_issues(id) on delete set null,
  title text not null,
  description text,
  type text not null check (type in ('housekeeping','maintenance','inspection','guest_service','setup','other')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  assigned_to_person_id uuid references public.people(id) on delete set null,
  due_at timestamptz,
  status text not null default 'todo' check (status in ('todo','in_progress','blocked','completed','cancelled')),
  completion_note text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.task_checklist_items (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  text text not null,
  completed boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.inventory_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  category_id uuid not null references public.inventory_categories(id) on delete restrict,
  name text not null,
  code text not null,
  description text,
  base_unit text not null,
  minimum_stock numeric(16,3) not null default 0 check (minimum_stock >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code)
);

create table public.stock_locations (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  space_id uuid references public.spaces(id) on delete set null,
  name text not null,
  code text not null,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (location_id, code)
);

create table public.location_inventory_settings (
  location_id uuid not null references public.locations(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  minimum_stock numeric(16,3) not null default 0 check (minimum_stock >= 0),
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (location_id, inventory_item_id)
);

create table public.stock_balances (
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  stock_location_id uuid not null references public.stock_locations(id) on delete cascade,
  quantity numeric(16,3) not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  primary key (inventory_item_id, stock_location_id)
);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete restrict,
  inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  type text not null check (type in ('stock_in','stock_out','transfer','consumption','adjustment_in','adjustment_out','damaged','lost')),
  from_stock_location_id uuid references public.stock_locations(id) on delete restrict,
  to_stock_location_id uuid references public.stock_locations(id) on delete restrict,
  quantity numeric(16,3) not null check (quantity > 0),
  unit text not null,
  reason text,
  note text,
  booking_id uuid references public.bookings(id) on delete set null,
  task_id uuid references public.tasks(id) on delete set null,
  space_id uuid references public.spaces(id) on delete set null,
  maintenance_issue_id uuid references public.maintenance_issues(id) on delete set null,
  performed_by_person_id uuid references public.people(id) on delete set null,
  performed_by_label text,
  created_at timestamptz not null default now(),
  check (from_stock_location_id is null or to_stock_location_id is null or from_stock_location_id <> to_stock_location_id)
);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  location_id uuid references public.locations(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_person_id uuid references public.people(id) on delete set null,
  actor_name text,
  entity_type text not null,
  entity_id uuid,
  action text not null,
  description text,
  previous_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

create index organization_memberships_user_idx on public.organization_memberships(user_id, status);
create index membership_locations_location_idx on public.membership_locations(location_id, membership_id);
create index locations_org_idx on public.locations(organization_id, status);
create index spaces_location_idx on public.spaces(location_id, operational_status);
create index bookings_location_start_idx on public.bookings(location_id, start_at);
create index bookings_location_status_idx on public.bookings(location_id, booking_status);
create index reservations_location_idx on public.space_reservations(location_id, active);
create index reservations_booking_idx on public.space_reservations(booking_id) where booking_id is not null;
create index tasks_location_due_idx on public.tasks(location_id, status, due_at);
create index maintenance_location_status_idx on public.maintenance_issues(location_id, status, severity);
create index assets_location_idx on public.assets(location_id, condition);
create index inventory_items_org_idx on public.inventory_items(organization_id, active);
create index stock_locations_location_idx on public.stock_locations(location_id, active);
create index stock_movements_location_created_idx on public.stock_movements(location_id, created_at desc);
create index activity_logs_org_created_idx on public.activity_logs(organization_id, created_at desc);
create index activity_logs_location_created_idx on public.activity_logs(location_id, created_at desc) where location_id is not null;

create or replace function private.is_org_member(target_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = target_organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  );
$$;

create or replace function private.is_org_admin(target_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = target_organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.roles && array['owner','admin']::text[]
  );
$$;

create or replace function private.can_access_location(target_location_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1
    from public.locations l
    join public.organization_memberships m
      on m.organization_id = l.organization_id
     and m.user_id = (select auth.uid())
     and m.status = 'active'
    where l.id = target_location_id
      and (
        m.roles && array['owner','admin']::text[]
        or exists (
          select 1
          from public.membership_locations ml
          where ml.membership_id = m.id
            and ml.location_id = l.id
        )
      )
  );
$$;

revoke all on schema private from public;
grant usage on schema private to authenticated;
revoke all on function private.is_org_member(uuid) from public;
revoke all on function private.is_org_admin(uuid) from public;
revoke all on function private.can_access_location(uuid) from public;
grant execute on function private.is_org_member(uuid) to authenticated;
grant execute on function private.is_org_admin(uuid) to authenticated;
grant execute on function private.can_access_location(uuid) to authenticated;

alter table public.organizations enable row level security;
alter table public.people enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.locations enable row level security;
alter table public.membership_locations enable row level security;
alter table public.spaces enable row level security;
alter table public.assets enable row level security;
alter table public.maintenance_issues enable row level security;
alter table public.bookings enable row level security;
alter table public.space_reservations enable row level security;
alter table public.tasks enable row level security;
alter table public.task_checklist_items enable row level security;
alter table public.inventory_categories enable row level security;
alter table public.inventory_items enable row level security;
alter table public.stock_locations enable row level security;
alter table public.location_inventory_settings enable row level security;
alter table public.stock_balances enable row level security;
alter table public.stock_movements enable row level security;
alter table public.activity_logs enable row level security;

revoke all on all tables in schema public from anon;
revoke insert, update, delete on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;

create policy organizations_select on public.organizations for select to authenticated
using ((select private.is_org_member(id)));

create policy people_select on public.people for select to authenticated
using ((select private.is_org_member(organization_id)));

create policy memberships_select on public.organization_memberships for select to authenticated
using ((select private.is_org_member(organization_id)));

create policy locations_select on public.locations for select to authenticated
using ((select private.can_access_location(id)));

create policy membership_locations_select on public.membership_locations for select to authenticated
using (exists (
  select 1 from public.locations l
  where l.id = membership_locations.location_id
    and (select private.can_access_location(l.id))
));

create policy spaces_select on public.spaces for select to authenticated
using ((select private.can_access_location(location_id)));

create policy assets_select on public.assets for select to authenticated
using ((select private.can_access_location(location_id)));

create policy maintenance_select on public.maintenance_issues for select to authenticated
using ((select private.can_access_location(location_id)));

create policy bookings_select on public.bookings for select to authenticated
using ((select private.can_access_location(location_id)));

create policy reservations_select on public.space_reservations for select to authenticated
using ((select private.can_access_location(location_id)));

create policy tasks_select on public.tasks for select to authenticated
using ((select private.can_access_location(location_id)));

create policy task_checklist_select on public.task_checklist_items for select to authenticated
using (exists (
  select 1 from public.tasks t
  where t.id = task_checklist_items.task_id
    and (select private.can_access_location(t.location_id))
));

create policy inventory_categories_select on public.inventory_categories for select to authenticated
using ((select private.is_org_member(organization_id)));

create policy inventory_items_select on public.inventory_items for select to authenticated
using ((select private.is_org_member(organization_id)));

create policy stock_locations_select on public.stock_locations for select to authenticated
using ((select private.can_access_location(location_id)));

create policy location_inventory_settings_select on public.location_inventory_settings for select to authenticated
using ((select private.can_access_location(location_id)));

create policy stock_balances_select on public.stock_balances for select to authenticated
using (exists (
  select 1 from public.stock_locations sl
  where sl.id = stock_balances.stock_location_id
    and (select private.can_access_location(sl.location_id))
));

create policy stock_movements_select on public.stock_movements for select to authenticated
using ((select private.can_access_location(location_id)));

create policy activity_logs_select on public.activity_logs for select to authenticated
using (
  (location_id is not null and (select private.can_access_location(location_id)))
  or (location_id is null and (select private.is_org_member(organization_id)))
);
