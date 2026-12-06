import { NotificationError, type NotificationActionInput } from './handler.ts';
import { formatTelegramMessage, sendTelegramMessage } from './telegram.ts';
import { sendWebPush } from './webPush.ts';

export interface NotificationServerConfig {
  vapidPublicKey: string;
  vapidPrivateKey: string;
  vapidSubject: string;
  telegramBotToken: string;
  appUrl: string;
  fetchImpl?: typeof fetch;
}

interface EventRow {
  id: string;
  organization_id: string;
  location_id: string | null;
  event_type:
    | 'public_booking_created'
    | 'booking_checkout_turnover'
    | 'task_assigned'
    | 'maintenance_reported'
    | 'maintenance_assigned';
  entity_type: string;
  entity_id: string;
  target_person_id: string | null;
  target_roles: string[];
  title: string;
  body: string;
  url_path: string;
  priority: 'normal' | 'high';
  attempts: number;
}

interface ChannelRow {
  id: string | null;
  location_id: string | null;
  telegram_enabled: boolean;
  telegram_chat_id: string | null;
  telegram_thread_id: number | null;
  web_push_enabled: boolean;
  notify_public_booking: boolean;
  notify_checkout_turnover: boolean;
  notify_task_assigned: boolean;
  notify_maintenance_reported: boolean;
  notify_maintenance_assigned: boolean;
}

const DEFAULT_CHANNEL: ChannelRow = {
  id: null,
  location_id: null,
  telegram_enabled: false,
  telegram_chat_id: null,
  telegram_thread_id: null,
  web_push_enabled: true,
  notify_public_booking: true,
  notify_checkout_turnover: true,
  notify_task_assigned: true,
  notify_maintenance_reported: true,
  notify_maintenance_assigned: true,
};

function isEventEnabled(channel: ChannelRow, eventType: EventRow['event_type']): boolean {
  switch (eventType) {
    case 'public_booking_created':
      return channel.notify_public_booking;
    case 'booking_checkout_turnover':
      return channel.notify_checkout_turnover;
    case 'task_assigned':
      return channel.notify_task_assigned;
    case 'maintenance_reported':
      return channel.notify_maintenance_reported;
    case 'maintenance_assigned':
      return channel.notify_maintenance_assigned;
  }
}

export async function consumeNotificationRateLimit(
  sql: any,
  actor: string,
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  try {
    const [row] = await sql`
      select private.consume_rate_limit(
        ${actor}::uuid,
        ${bucket},
        ${limit}::integer,
        ${windowSeconds}::integer
      ) as allowed
    `;
    return row?.allowed === true;
  } catch {
    throw new NotificationError('notifications_operation_failed', 503);
  }
}

async function requireActiveMembership(sql: any, actor: string, organizationId: string) {
  const [membership] = await sql`
    select id, person_id, roles, status
    from public.organization_memberships
    where organization_id = ${organizationId}::uuid
      and user_id = ${actor}::uuid
      and status = 'active'
  `;
  if (!membership) {
    throw new NotificationError('notifications_not_authorized', 403);
  }
  const roles: string[] = Array.isArray(membership.roles) ? membership.roles : [];
  const isAdmin = roles.some((role) => role === 'owner' || role === 'admin');
  const isLocationManager = roles.includes('location_manager');
  let managedLocationIds: string[] = [];
  if (!isAdmin && isLocationManager) {
    const locRows = await sql`
      select location_id
      from public.membership_locations
      where membership_id = ${membership.id}::uuid
    `;
    managedLocationIds = locRows.map((row: any) => String(row.location_id));
  }
  return {
    id: String(membership.id),
    personId: membership.person_id ? String(membership.person_id) : null,
    roles,
    isAdmin,
    isLocationManager,
    managedLocationIds,
    canManageChannels: isAdmin || (isLocationManager && managedLocationIds.length > 0),
  };
}

function canManageChannelScope(
  membership: Awaited<ReturnType<typeof requireActiveMembership>>,
  locationId: string | null,
): boolean {
  if (membership.isAdmin) return true;
  if (!locationId) return false;
  return membership.isLocationManager && membership.managedLocationIds.includes(locationId);
}

function formatChannelResponse(channel: ChannelRow, canManageChannels: boolean) {
  return {
    id: channel.id,
    locationId: channel.location_id,
    telegramEnabled: channel.telegram_enabled,
    telegramChatId: canManageChannels ? (channel.telegram_chat_id ?? '') : null,
    telegramThreadId: canManageChannels ? (channel.telegram_thread_id ?? null) : null,
    webPushEnabled: channel.web_push_enabled,
    notifyPublicBooking: channel.notify_public_booking,
    notifyCheckoutTurnover: channel.notify_checkout_turnover,
    notifyTaskAssigned: channel.notify_task_assigned,
    notifyMaintenanceReported: channel.notify_maintenance_reported,
    notifyMaintenanceAssigned: channel.notify_maintenance_assigned,
  };
}

export async function executeNotifications(
  sql: any,
  config: NotificationServerConfig,
  actor: string,
  input: NotificationActionInput,
): Promise<Record<string, unknown>> {
  const membership = await requireActiveMembership(sql, actor, input.organizationId);
  const webPushConfigured = Boolean(config.vapidPublicKey && config.vapidPrivateKey);
  const telegramConfigured = Boolean(config.telegramBotToken);

  switch (input.action) {
    case 'status': {
      const [orgChannel] = await sql`
        select
          id,
          location_id,
          telegram_enabled,
          telegram_chat_id,
          telegram_thread_id,
          web_push_enabled,
          notify_public_booking,
          notify_checkout_turnover,
          notify_task_assigned,
          notify_maintenance_reported,
          notify_maintenance_assigned
        from private.notification_channels
        where organization_id = ${input.organizationId}::uuid
          and location_id is null
        limit 1
      `;
      const locationRows = membership.isAdmin
        ? await sql`
            select
              id,
              location_id,
              telegram_enabled,
              telegram_chat_id,
              telegram_thread_id,
              web_push_enabled,
              notify_public_booking,
              notify_checkout_turnover,
              notify_task_assigned,
              notify_maintenance_reported,
              notify_maintenance_assigned
            from private.notification_channels
            where organization_id = ${input.organizationId}::uuid
              and location_id is not null
            order by created_at asc
          `
        : membership.managedLocationIds.length > 0
          ? await sql`
              select
                id,
                location_id,
                telegram_enabled,
                telegram_chat_id,
                telegram_thread_id,
                web_push_enabled,
                notify_public_booking,
                notify_checkout_turnover,
                notify_task_assigned,
                notify_maintenance_reported,
                notify_maintenance_assigned
              from private.notification_channels
              where organization_id = ${input.organizationId}::uuid
                and location_id = any(${membership.managedLocationIds}::uuid[])
              order by created_at asc
            `
          : [];
      const subs = await sql`
        select id, endpoint, active, last_success_at, updated_at
        from private.push_subscriptions
        where organization_id = ${input.organizationId}::uuid
          and user_id = ${actor}::uuid
          and active = true
        order by updated_at desc
      `;
      return {
        canManageChannels: membership.canManageChannels,
        canManageOrgDefault: membership.isAdmin,
        capabilities: {
          webPushConfigured,
          vapidPublicKey: webPushConfigured ? config.vapidPublicKey : null,
          telegramConfigured,
        },
        subscriptions: subs.map((row: any) => ({
          id: row.id,
          endpoint: row.endpoint,
          active: row.active,
          lastSuccessAt: row.last_success_at,
          updatedAt: row.updated_at,
        })),
        channel: formatChannelResponse((orgChannel as ChannelRow) ?? DEFAULT_CHANNEL, membership.isAdmin),
        locationChannels: locationRows.map((row: any) => formatChannelResponse(row as ChannelRow, true)),
      };
    }

    case 'subscribe': {
      const [row] = await sql`
        insert into private.push_subscriptions (
          organization_id,
          user_id,
          person_id,
          endpoint,
          p256dh,
          auth_secret,
          user_agent,
          active,
          failure_count,
          updated_at
        ) values (
          ${input.organizationId}::uuid,
          ${actor}::uuid,
          ${membership.personId}::uuid,
          ${input.endpoint},
          ${input.p256dh},
          ${input.auth},
          ${input.userAgent || null},
          true,
          0,
          now()
        )
        on conflict (endpoint) do update set
          organization_id = excluded.organization_id,
          user_id = excluded.user_id,
          person_id = excluded.person_id,
          p256dh = excluded.p256dh,
          auth_secret = excluded.auth_secret,
          user_agent = excluded.user_agent,
          active = true,
          failure_count = 0,
          updated_at = now()
        returning id, endpoint, active
      `;
      return { ok: true, subscription: row };
    }

    case 'unsubscribe': {
      await sql`
        delete from private.push_subscriptions
        where endpoint = ${input.endpoint}
          and organization_id = ${input.organizationId}::uuid
          and user_id = ${actor}::uuid
      `;
      return { ok: true };
    }

    case 'test_push': {
      if (!webPushConfigured) {
        throw new NotificationError('notifications_web_push_not_configured', 503);
      }
      const subs = input.endpoint
        ? await sql`
            select id, endpoint, p256dh, auth_secret
            from private.push_subscriptions
            where organization_id = ${input.organizationId}::uuid
              and user_id = ${actor}::uuid
              and endpoint = ${input.endpoint}
              and active = true
          `
        : await sql`
            select id, endpoint, p256dh, auth_secret
            from private.push_subscriptions
            where organization_id = ${input.organizationId}::uuid
              and user_id = ${actor}::uuid
              and active = true
            order by updated_at desc
            limit 5
          `;
      if (!subs.length) {
        throw new NotificationError('notifications_no_active_subscription', 404);
      }

      const payload = JSON.stringify({
        title: 'Thử thông báo The 18th Place',
        body: 'Thiết bị của bạn đã sẵn sàng nhận thông báo công việc & đặt phòng.',
        url: '/',
        priority: 'normal',
        tag: 'lom-test-push',
      });

      let sent = 0;
      let failed = 0;
      for (const sub of subs) {
        const res = await sendWebPush({
          subscription: {
            endpoint: sub.endpoint,
            p256dh: sub.p256dh,
            auth: sub.auth_secret,
          },
          payload,
          vapidPublicKey: config.vapidPublicKey,
          vapidPrivateKey: config.vapidPrivateKey,
          vapidSubject: config.vapidSubject,
          priority: 'normal',
          fetchImpl: config.fetchImpl,
        });
        if (res.ok) {
          sent += 1;
          await sql`
            update private.push_subscriptions
            set failure_count = 0, last_success_at = now(), updated_at = now()
            where id = ${sub.id}::uuid
          `;
        } else {
          failed += 1;
          await sql`
            update private.push_subscriptions
            set
              active = ${res.gone ? false : true},
              failure_count = failure_count + 1,
              last_failure_at = now(),
              updated_at = now()
            where id = ${sub.id}::uuid
          `;
        }
      }
      if (sent === 0) {
        throw new NotificationError('notifications_push_delivery_failed', 502);
      }
      return { ok: true, sent, failed };
    }

    case 'save_channel': {
      if (!canManageChannelScope(membership, input.locationId)) {
        throw new NotificationError('notifications_not_authorized', 403);
      }
      if (input.locationId) {
        const [loc] = await sql`
          select id from public.locations
          where id = ${input.locationId}::uuid and organization_id = ${input.organizationId}::uuid
        `;
        if (!loc) throw new NotificationError('notifications_location_not_found', 404);
      }

      const rows = input.locationId === null
        ? await sql`
            insert into private.notification_channels (
              organization_id,
              location_id,
              telegram_enabled,
              telegram_chat_id,
              telegram_thread_id,
              web_push_enabled,
              notify_public_booking,
              notify_checkout_turnover,
              notify_task_assigned,
              notify_maintenance_reported,
              notify_maintenance_assigned,
              updated_by_user_id,
              updated_at
            ) values (
              ${input.organizationId}::uuid,
              null,
              ${input.telegramEnabled},
              ${input.telegramChatId},
              ${input.telegramThreadId},
              ${input.webPushEnabled},
              ${input.notifyPublicBooking},
              ${input.notifyCheckoutTurnover},
              ${input.notifyTaskAssigned},
              ${input.notifyMaintenanceReported},
              ${input.notifyMaintenanceAssigned},
              ${actor}::uuid,
              now()
            )
            on conflict (organization_id) where location_id is null do update set
              telegram_enabled = excluded.telegram_enabled,
              telegram_chat_id = excluded.telegram_chat_id,
              telegram_thread_id = excluded.telegram_thread_id,
              web_push_enabled = excluded.web_push_enabled,
              notify_public_booking = excluded.notify_public_booking,
              notify_checkout_turnover = excluded.notify_checkout_turnover,
              notify_task_assigned = excluded.notify_task_assigned,
              notify_maintenance_reported = excluded.notify_maintenance_reported,
              notify_maintenance_assigned = excluded.notify_maintenance_assigned,
              updated_by_user_id = excluded.updated_by_user_id,
              updated_at = now()
            returning
              id,
              location_id,
              telegram_enabled,
              telegram_chat_id,
              telegram_thread_id,
              web_push_enabled,
              notify_public_booking,
              notify_checkout_turnover,
              notify_task_assigned,
              notify_maintenance_reported,
              notify_maintenance_assigned
          `
        : await sql`
            insert into private.notification_channels (
              organization_id,
              location_id,
              telegram_enabled,
              telegram_chat_id,
              telegram_thread_id,
              web_push_enabled,
              notify_public_booking,
              notify_checkout_turnover,
              notify_task_assigned,
              notify_maintenance_reported,
              notify_maintenance_assigned,
              updated_by_user_id,
              updated_at
            ) values (
              ${input.organizationId}::uuid,
              ${input.locationId}::uuid,
              ${input.telegramEnabled},
              ${input.telegramChatId},
              ${input.telegramThreadId},
              ${input.webPushEnabled},
              ${input.notifyPublicBooking},
              ${input.notifyCheckoutTurnover},
              ${input.notifyTaskAssigned},
              ${input.notifyMaintenanceReported},
              ${input.notifyMaintenanceAssigned},
              ${actor}::uuid,
              now()
            )
            on conflict (organization_id, location_id) where location_id is not null do update set
              telegram_enabled = excluded.telegram_enabled,
              telegram_chat_id = excluded.telegram_chat_id,
              telegram_thread_id = excluded.telegram_thread_id,
              web_push_enabled = excluded.web_push_enabled,
              notify_public_booking = excluded.notify_public_booking,
              notify_checkout_turnover = excluded.notify_checkout_turnover,
              notify_task_assigned = excluded.notify_task_assigned,
              notify_maintenance_reported = excluded.notify_maintenance_reported,
              notify_maintenance_assigned = excluded.notify_maintenance_assigned,
              updated_by_user_id = excluded.updated_by_user_id,
              updated_at = now()
            returning
              id,
              location_id,
              telegram_enabled,
              telegram_chat_id,
              telegram_thread_id,
              web_push_enabled,
              notify_public_booking,
              notify_checkout_turnover,
              notify_task_assigned,
              notify_maintenance_reported,
              notify_maintenance_assigned
          `;
      return {
        ok: true,
        channel: formatChannelResponse(rows[0] as ChannelRow, true),
      };
    }

    case 'test_telegram': {
      if (!canManageChannelScope(membership, input.locationId)) {
        throw new NotificationError('notifications_not_authorized', 403);
      }
      if (!telegramConfigured) {
        throw new NotificationError('notifications_telegram_not_configured', 503);
      }
      let locationName: string | null = null;
      if (input.locationId) {
        const [loc] = await sql`
          select id, name from public.locations
          where id = ${input.locationId}::uuid and organization_id = ${input.organizationId}::uuid
        `;
        if (!loc) throw new NotificationError('notifications_location_not_found', 404);
        locationName = String(loc.name);
      }

      let chatId = input.telegramChatId ?? null;
      let threadId = input.telegramThreadId ?? null;
      if (!chatId) {
        const [saved] = input.locationId
          ? await sql`
              select telegram_chat_id, telegram_thread_id
              from private.notification_channels
              where organization_id = ${input.organizationId}::uuid
                and location_id = ${input.locationId}::uuid
              limit 1
            `
          : await sql`
              select telegram_chat_id, telegram_thread_id
              from private.notification_channels
              where organization_id = ${input.organizationId}::uuid
                and location_id is null
              limit 1
            `;
        chatId = saved?.telegram_chat_id ?? null;
        if (threadId === null || threadId === undefined) {
          threadId = saved?.telegram_thread_id ?? null;
        }
      }
      if (!chatId) {
        throw new NotificationError('notifications_telegram_chat_id_required', 400);
      }

      const text = formatTelegramMessage({
        title: locationName
          ? `Kiểm tra kết nối Telegram — ${locationName}`
          : 'Kiểm tra kết nối Telegram — Mặc định toàn tổ chức',
        body: locationName
          ? `Bot thông báo vận hành đã kết nối thành công với nhóm riêng của cơ sở ${locationName}.`
          : 'Bot thông báo vận hành đã kết nối thành công với nhóm dự phòng toàn tổ chức.',
        appUrl: config.appUrl,
        urlPath: '/',
        priority: 'normal',
      });
      const res = await sendTelegramMessage(config.telegramBotToken, chatId, text, {
        threadId,
        fetchImpl: config.fetchImpl,
      });
      if (!res.ok) {
        throw new NotificationError('notifications_telegram_delivery_failed', 502);
      }
      return { ok: true };
    }

    case 'drain':
      return drainPendingEvents(sql, config, { organizationId: input.organizationId });
  }
}

export async function drainPendingEvents(
  sql: any,
  config: NotificationServerConfig,
  options: { organizationId?: string | null; limit?: number } = {},
): Promise<{ claimed: number; sent: number; skipped: number; failed: number }> {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);
  const organizationId = options.organizationId ?? null;

  const claimedEvents: EventRow[] = await sql.begin(async (tx: any) => {
    if (organizationId) {
      await tx`
        update private.notification_events
        set status = 'pending', last_error = 'requeued_after_timeout'
        where organization_id = ${organizationId}::uuid
          and status = 'processing'
          and attempts < 3
          and created_at < now() - interval '5 minutes'
      `;
      return await tx`
        with next_batch as (
          select id
          from private.notification_events
          where organization_id = ${organizationId}::uuid
            and status = 'pending'
          order by created_at asc
          limit ${limit}
          for update skip locked
        )
        update private.notification_events e
        set status = 'processing', attempts = e.attempts + 1
        from next_batch
        where e.id = next_batch.id
        returning e.*
      `;
    }

    await tx`
      update private.notification_events
      set status = 'pending', last_error = 'requeued_after_timeout'
      where status = 'processing'
        and attempts < 3
        and created_at < now() - interval '5 minutes'
    `;
    return await tx`
      with next_batch as (
        select id
        from private.notification_events
        where status = 'pending'
        order by created_at asc
        limit ${limit}
        for update skip locked
      )
      update private.notification_events e
      set status = 'processing', attempts = e.attempts + 1
      from next_batch
      where e.id = next_batch.id
      returning e.*
    `;
  });

  let sentCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  const webPushConfigured = Boolean(config.vapidPublicKey && config.vapidPrivateKey);
  const telegramConfigured = Boolean(config.telegramBotToken);

  for (const ev of claimedEvents) {
    try {
      const [channelRow] = await sql`
        select
          id,
          location_id,
          telegram_enabled,
          telegram_chat_id,
          telegram_thread_id,
          web_push_enabled,
          notify_public_booking,
          notify_checkout_turnover,
          notify_task_assigned,
          notify_maintenance_reported,
          notify_maintenance_assigned
        from private.notification_channels
        where organization_id = ${ev.organization_id}::uuid
          and (location_id = ${ev.location_id}::uuid or location_id is null)
        order by (location_id is not null) desc
        limit 1
      `;
      const channel = (channelRow as ChannelRow | undefined) ?? DEFAULT_CHANNEL;
      if (!isEventEnabled(channel, ev.event_type)) {
        await sql`
          update private.notification_events
          set status = 'skipped', processed_at = now(), last_error = 'disabled_by_channel_policy'
          where id = ${ev.id}::uuid
        `;
        skippedCount += 1;
        continue;
      }

      const wantTelegram = telegramConfigured && channel.telegram_enabled && Boolean(channel.telegram_chat_id);
      const wantPush = webPushConfigured && channel.web_push_enabled;

      if (!wantTelegram && !wantPush) {
        await sql`
          update private.notification_events
          set status = 'skipped', processed_at = now(), last_error = 'no_active_delivery_channel'
          where id = ${ev.id}::uuid
        `;
        skippedCount += 1;
        continue;
      }

      const errors: string[] = [];
      let telegramOk = false;
      if (wantTelegram && channel.telegram_chat_id) {
        const text = formatTelegramMessage({
          title: ev.title,
          body: ev.body,
          appUrl: config.appUrl,
          urlPath: ev.url_path,
          priority: ev.priority,
        });
        const tgRes = await sendTelegramMessage(config.telegramBotToken, channel.telegram_chat_id, text, {
          threadId: channel.telegram_thread_id,
          fetchImpl: config.fetchImpl,
        });
        telegramOk = tgRes.ok;
        if (!tgRes.ok) errors.push(`telegram_http_${tgRes.status}`);
      }

      let pushSent = 0;
      let pushAttempted = 0;
      if (wantPush) {
        const rolesArr = Array.isArray(ev.target_roles) ? ev.target_roles : [];
        const subs = await sql`
          select distinct
            s.id,
            s.endpoint,
            s.p256dh,
            s.auth_secret
          from private.push_subscriptions s
          join public.organization_memberships m
            on m.organization_id = s.organization_id
           and m.user_id = s.user_id
           and m.status = 'active'
          where s.organization_id = ${ev.organization_id}::uuid
            and s.active = true
            and (
              ${ev.location_id}::uuid is null
              or m.roles && array['owner','admin']::text[]
              or exists (
                select 1 from public.membership_locations ml
                where ml.membership_id = m.id
                  and ml.location_id = ${ev.location_id}::uuid
              )
            )
            and (
              (${ev.target_person_id}::uuid is not null and (s.person_id = ${ev.target_person_id}::uuid or m.person_id = ${ev.target_person_id}::uuid))
              or (cardinality(${rolesArr}::text[]) > 0 and m.roles && ${rolesArr}::text[])
            )
        `;

        const payload = JSON.stringify({
          title: ev.title,
          body: ev.body,
          url: ev.url_path || '/',
          priority: ev.priority,
          tag: `${ev.entity_type}:${ev.entity_id}`,
        });

        for (const sub of subs) {
          pushAttempted += 1;
          const res = await sendWebPush({
            subscription: {
              endpoint: sub.endpoint,
              p256dh: sub.p256dh,
              auth: sub.auth_secret,
            },
            payload,
            vapidPublicKey: config.vapidPublicKey,
            vapidPrivateKey: config.vapidPrivateKey,
            vapidSubject: config.vapidSubject,
            priority: ev.priority,
            fetchImpl: config.fetchImpl,
          });
          if (res.ok) {
            pushSent += 1;
            await sql`
              update private.push_subscriptions
              set failure_count = 0, last_success_at = now(), updated_at = now()
              where id = ${sub.id}::uuid
            `;
          } else {
            await sql`
              update private.push_subscriptions
              set
                active = ${res.gone ? false : true},
                failure_count = failure_count + 1,
                last_failure_at = now(),
                updated_at = now()
              where id = ${sub.id}::uuid
            `;
          }
        }
        if (pushAttempted > 0 && pushSent === 0) {
          errors.push('web_push_all_failed');
        }
      }

      const deliveredSomething = telegramOk || pushSent > 0;
      const pushOnlyNoRecipients = !wantTelegram && pushAttempted === 0;
      if (pushOnlyNoRecipients) {
        await sql`
          update private.notification_events
          set status = 'skipped', processed_at = now(), last_error = 'no_matching_subscribers'
          where id = ${ev.id}::uuid
        `;
        skippedCount += 1;
      } else if (deliveredSomething && errors.length === 0) {
        await sql`
          update private.notification_events
          set status = 'sent', processed_at = now(), last_error = null
          where id = ${ev.id}::uuid
        `;
        sentCount += 1;
      } else if (deliveredSomething) {
        await sql`
          update private.notification_events
          set status = 'sent', processed_at = now(), last_error = ${errors.join(';')}
          where id = ${ev.id}::uuid
        `;
        sentCount += 1;
      } else {
        const nextStatus = ev.attempts >= 3 ? 'failed' : 'pending';
        await sql`
          update private.notification_events
          set
            status = ${nextStatus},
            processed_at = ${nextStatus === 'failed' ? new Date().toISOString() : null}::timestamptz,
            last_error = ${errors.join(';') || 'delivery_failed'}
          where id = ${ev.id}::uuid
        `;
        failedCount += 1;
      }
    } catch {
      const nextStatus = ev.attempts >= 3 ? 'failed' : 'pending';
      await sql`
        update private.notification_events
        set status = ${nextStatus}, last_error = 'unexpected_dispatch_error'
        where id = ${ev.id}::uuid
      `;
      failedCount += 1;
    }
  }

  return {
    claimed: claimedEvents.length,
    sent: sentCount,
    skipped: skippedCount,
    failed: failedCount,
  };
}
