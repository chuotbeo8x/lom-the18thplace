-- Migration #51: Dual Operational Notifications (PWA Web Push + Telegram Bot)
-- Pure PostgreSQL (compatible with PGlite & PostgreSQL 17):
--   1. private.notification_channels (org/location channel configuration + event toggles)
--   2. private.push_subscriptions (per-device VAPID Web Push subscriptions)
--   3. private.notification_events (transactional outbox populated by triggers, drained with SKIP LOCKED)
--   4. Trigger functions on public.bookings, public.tasks, public.maintenance_issues

create table if not exists private.notification_channels (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  location_id uuid references public.locations(id) on delete cascade,
  telegram_enabled boolean not null default false,
  telegram_chat_id text check (telegram_chat_id is null or telegram_chat_id ~ '^-?[0-9]{5,20}$'),
  telegram_thread_id integer check (telegram_thread_id is null or telegram_thread_id > 0),
  web_push_enabled boolean not null default true,
  notify_public_booking boolean not null default true,
  notify_checkout_turnover boolean not null default true,
  notify_task_assigned boolean not null default true,
  notify_maintenance_reported boolean not null default true,
  notify_maintenance_assigned boolean not null default true,
  updated_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists notification_channels_org_default_uidx
  on private.notification_channels (organization_id)
  where location_id is null;

create unique index if not exists notification_channels_org_location_uidx
  on private.notification_channels (organization_id, location_id)
  where location_id is not null;

create index if not exists notification_channels_org_idx
  on private.notification_channels (organization_id);

create index if not exists notification_channels_location_idx
  on private.notification_channels (location_id);

create index if not exists notification_channels_updated_by_idx
  on private.notification_channels (updated_by_user_id);

alter table private.notification_channels enable row level security;
revoke all on table private.notification_channels from public, anon, authenticated;

create table if not exists private.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  person_id uuid references public.people(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) between 20 and 2048 and endpoint like 'https://%'),
  p256dh text not null check (char_length(p256dh) between 60 and 200),
  auth_secret text not null check (char_length(auth_secret) between 16 and 100),
  user_agent text,
  active boolean not null default true,
  failure_count integer not null default 0 check (failure_count >= 0),
  last_success_at timestamptz,
  last_failure_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_org_idx
  on private.push_subscriptions (organization_id);

create index if not exists push_subscriptions_user_idx
  on private.push_subscriptions (user_id);

create index if not exists push_subscriptions_person_idx
  on private.push_subscriptions (person_id);

alter table private.push_subscriptions enable row level security;
revoke all on table private.push_subscriptions from public, anon, authenticated;

create table if not exists private.notification_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  location_id uuid references public.locations(id) on delete cascade,
  event_type text not null check (
    event_type in (
      'public_booking_created',
      'booking_checkout_turnover',
      'task_assigned',
      'maintenance_reported',
      'maintenance_assigned'
    )
  ),
  entity_type text not null check (entity_type in ('booking', 'task', 'maintenance_issue')),
  entity_id uuid not null,
  target_person_id uuid references public.people(id) on delete set null,
  target_roles text[] not null default '{}',
  title text not null,
  body text not null,
  url_path text not null default '/',
  priority text not null default 'normal' check (priority in ('normal', 'high')),
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists notification_events_pending_idx
  on private.notification_events (organization_id, created_at)
  where status = 'pending';

create index if not exists notification_events_org_idx
  on private.notification_events (organization_id);

create index if not exists notification_events_location_idx
  on private.notification_events (location_id);

create index if not exists notification_events_target_person_idx
  on private.notification_events (target_person_id);

alter table private.notification_events enable row level security;
revoke all on table private.notification_events from public, anon, authenticated;

create or replace function private.enqueue_notification_event(
  p_organization_id uuid,
  p_location_id uuid,
  p_event_type text,
  p_entity_type text,
  p_entity_id uuid,
  p_target_person_id uuid,
  p_target_roles text[],
  p_title text,
  p_body text,
  p_url_path text,
  p_priority text default 'normal'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
begin
  if p_organization_id is null or p_entity_id is null then
    return null;
  end if;

  insert into private.notification_events (
    organization_id,
    location_id,
    event_type,
    entity_type,
    entity_id,
    target_person_id,
    target_roles,
    title,
    body,
    url_path,
    priority
  ) values (
    p_organization_id,
    p_location_id,
    p_event_type,
    p_entity_type,
    p_entity_id,
    p_target_person_id,
    coalesce(p_target_roles, '{}'),
    left(coalesce(nullif(btrim(p_title), ''), 'Thông báo vận hành'), 200),
    left(coalesce(nullif(btrim(p_body), ''), ''), 1000),
    coalesce(nullif(btrim(p_url_path), ''), '/'),
    case when p_priority = 'high' then 'high' else 'normal' end
  )
  returning id into v_event_id;

  return v_event_id;
end;
$$;

create or replace function private.trg_notify_booking_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_loc_name text;
  v_loc_tz text;
  v_start_fmt text;
  v_end_fmt text;
begin
  select l.organization_id, l.name, coalesce(nullif(btrim(l.timezone), ''), 'Asia/Ho_Chi_Minh')
    into v_org_id, v_loc_name, v_loc_tz
  from public.locations l
  where l.id = new.location_id;

  if v_org_id is null then
    return null;
  end if;

  if TG_OP = 'INSERT' then
    if coalesce(new.source, '') in ('website', 'public', 'cms') then
      v_start_fmt := to_char(new.start_at at time zone v_loc_tz, 'DD/MM HH24:MI');
      v_end_fmt := to_char(new.end_at at time zone v_loc_tz, 'DD/MM HH24:MI');
      perform private.enqueue_notification_event(
        v_org_id,
        new.location_id,
        'public_booking_created',
        'booking',
        new.id,
        null,
        array['owner', 'admin', 'location_manager', 'reception']::text[],
        'Đặt chỗ mới từ website',
        concat(
          coalesce(v_loc_name, 'Cơ sở'),
          ' • Khách: ', coalesce(nullif(btrim(new.customer_name), ''), 'Khách hàng'),
          ' (', coalesce(new.guest_count, 1), ' khách)',
          ' • ', v_start_fmt, ' - ', v_end_fmt
        ),
        '/?tab=bookings',
        'high'
      );
    end if;
  elsif TG_OP = 'UPDATE' then
    if old.booking_status is distinct from 'checked_out' and new.booking_status = 'checked_out' then
      perform private.enqueue_notification_event(
        v_org_id,
        new.location_id,
        'booking_checkout_turnover',
        'booking',
        new.id,
        null,
        array['housekeeping', 'location_manager', 'owner', 'admin']::text[],
        'Phòng vừa trả — cần dọn dẹp',
        concat(
          coalesce(v_loc_name, 'Cơ sở'),
          ' • Khách trả phòng: ', coalesce(nullif(btrim(new.customer_name), ''), 'Khách hàng'),
          '. Vui lòng kiểm tra phiếu dọn phòng.'
        ),
        '/?tab=tasks',
        'high'
      );
    end if;
  end if;

  return null;
end;
$$;

create or replace function private.trg_notify_task_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_loc_name text;
  v_space_name text;
  v_assignee_name text;
  v_should_notify boolean := false;
begin
  if new.status not in ('todo', 'in_progress', 'blocked') or new.assigned_to_person_id is null then
    return null;
  end if;

  if TG_OP = 'INSERT' then
    v_should_notify := true;
  elsif TG_OP = 'UPDATE' then
    v_should_notify := (old.assigned_to_person_id is distinct from new.assigned_to_person_id);
  end if;

  if not v_should_notify then
    return null;
  end if;

  select l.organization_id, l.name
    into v_org_id, v_loc_name
  from public.locations l
  where l.id = new.location_id;

  if v_org_id is null then
    return null;
  end if;

  if new.space_id is not null then
    select s.name into v_space_name from public.spaces s where s.id = new.space_id;
  end if;

  select p.name into v_assignee_name from public.people p where p.id = new.assigned_to_person_id;

  perform private.enqueue_notification_event(
    v_org_id,
    new.location_id,
    'task_assigned',
    'task',
    new.id,
    new.assigned_to_person_id,
    '{}'::text[],
    'Bạn có công việc mới được giao',
    concat(
      coalesce(v_loc_name, 'Cơ sở'),
      case when v_space_name is not null then concat(' • ', v_space_name) else '' end,
      ': ', coalesce(new.title, 'Công việc'),
      case when v_assignee_name is not null then concat(' (Phụ trách: ', v_assignee_name, ')') else '' end
    ),
    '/?tab=tasks',
    case when new.priority in ('high', 'urgent') then 'high' else 'normal' end
  );

  return null;
end;
$$;

create or replace function private.trg_notify_maintenance_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_loc_name text;
  v_space_name text;
  v_assignee_name text;
begin
  select l.organization_id, l.name
    into v_org_id, v_loc_name
  from public.locations l
  where l.id = new.location_id;

  if v_org_id is null then
    return null;
  end if;

  if new.space_id is not null then
    select s.name into v_space_name from public.spaces s where s.id = new.space_id;
  end if;

  if new.assigned_to_person_id is not null then
    select p.name into v_assignee_name from public.people p where p.id = new.assigned_to_person_id;
  end if;

  if TG_OP = 'INSERT' then
    perform private.enqueue_notification_event(
      v_org_id,
      new.location_id,
      'maintenance_reported',
      'maintenance_issue',
      new.id,
      new.assigned_to_person_id,
      array['owner', 'admin', 'location_manager', 'maintenance']::text[],
      'Báo cáo sự cố bảo trì mới',
      concat(
        coalesce(v_loc_name, 'Cơ sở'),
        case when v_space_name is not null then concat(' • ', v_space_name) else '' end,
        ' [', upper(coalesce(new.severity, 'normal')), ']: ',
        left(coalesce(new.description, ''), 300),
        case when v_assignee_name is not null then concat(' • Giao cho: ', v_assignee_name) else '' end
      ),
      '/?tab=maintenance',
      case when new.severity in ('high', 'critical') then 'high' else 'normal' end
    );
  elsif TG_OP = 'UPDATE' then
    if new.status in ('reported', 'triaged', 'assigned', 'in_progress')
       and new.assigned_to_person_id is not null
       and old.assigned_to_person_id is distinct from new.assigned_to_person_id then
      perform private.enqueue_notification_event(
        v_org_id,
        new.location_id,
        'maintenance_assigned',
        'maintenance_issue',
        new.id,
        new.assigned_to_person_id,
        '{}'::text[],
        'Sự cố bảo trì được giao cho bạn',
        concat(
          coalesce(v_loc_name, 'Cơ sở'),
          case when v_space_name is not null then concat(' • ', v_space_name) else '' end,
          ': ', left(coalesce(new.description, ''), 300),
          case when v_assignee_name is not null then concat(' (KTV: ', v_assignee_name, ')') else '' end
        ),
        '/?tab=maintenance',
        case when new.severity in ('high', 'critical') then 'high' else 'normal' end
      );
    end if;
  end if;

  return null;
end;
$$;

revoke all on function private.enqueue_notification_event(uuid, uuid, text, text, uuid, uuid, text[], text, text, text, text) from public, anon, authenticated;
revoke all on function private.trg_notify_booking_events() from public, anon, authenticated;
revoke all on function private.trg_notify_task_events() from public, anon, authenticated;
revoke all on function private.trg_notify_maintenance_events() from public, anon, authenticated;

drop trigger if exists zz_notify_booking_events on public.bookings;
create trigger zz_notify_booking_events
  after insert or update of booking_status on public.bookings
  for each row execute function private.trg_notify_booking_events();

drop trigger if exists zz_notify_task_events on public.tasks;
create trigger zz_notify_task_events
  after insert or update of assigned_to_person_id on public.tasks
  for each row execute function private.trg_notify_task_events();

drop trigger if exists zz_notify_maintenance_events on public.maintenance_issues;
create trigger zz_notify_maintenance_events
  after insert or update of assigned_to_person_id on public.maintenance_issues
  for each row execute function private.trg_notify_maintenance_events();
