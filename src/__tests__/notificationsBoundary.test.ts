import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, beforeAll, describe, expect, it, vi as vitest } from 'vitest';
import { NotificationSettingsModal } from '../components/common/NotificationSettingsModal';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { AppContext, type AppContextType } from '../context/AppContext';
import type { NotificationStatusResponse } from '../services/notificationService';
import {
  drainPendingEvents,
  executeNotifications,
  type NotificationServerConfig,
} from '../../supabase/functions/notifications/execute';
import {
  constantTimeEqual,
  handler,
  type NotificationDependencies,
} from '../../supabase/functions/notifications/handler';
import {
  escapeTelegramHtml,
  formatTelegramMessage,
  sendTelegramMessage,
} from '../../supabase/functions/notifications/telegram';
import {
  base64UrlDecode,
  base64UrlEncode,
  encryptWebPushPayload,
  generateVapidAuthHeader,
  isAllowedPushEndpoint,
  isValidPushKeys,
} from '../../supabase/functions/notifications/webPush';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function concatUint8(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

async function hmacSha256(keyBytes: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, data);
  const out = new Uint8Array(new ArrayBuffer(sig.byteLength));
  out.set(new Uint8Array(sig));
  return out;
}

async function hkdfExpand(
  prk: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  len: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const full = await hmacSha256(prk, concatUint8(info, new Uint8Array([0x01])));
  const out = new Uint8Array(new ArrayBuffer(len));
  out.set(full.subarray(0, len));
  return out;
}

async function createVapidKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return {
    publicKeyB64: base64UrlEncode(pubRaw),
    privateKeyB64: jwk.d!,
    publicCryptoKey: kp.publicKey,
  };
}

async function createSubscriberKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const auth = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(auth);
  return {
    keyPair: kp,
    pubBytes: pubRaw,
    p256dh: base64UrlEncode(pubRaw),
    authBytes: auth,
    authB64: base64UrlEncode(auth),
  };
}

/**
 * Lightweight tagged-template adapter exposing postgres.js `sql\`...\`` and
 * `sql.begin(async (tx) => ...)` on top of PGlite so real SQL in `execute.ts`
 * runs unmodified inside unit/integration tests.
 */
function createPgliteSqlAdapter(db: PGlite) {
  const runTagged = async (strings: TemplateStringsArray, values: any[]) => {
    let text = '';
    const params: any[] = [];
    for (let i = 0; i < strings.length; i += 1) {
      text += strings[i];
      if (i < values.length) {
        params.push(values[i]);
        text += `$${params.length}`;
      }
    }
    const res = await db.query(text, params);
    return res.rows;
  };

  const tagFn: any = (strings: TemplateStringsArray, ...values: any[]) => runTagged(strings, values);
  tagFn.begin = async (callback: (tx: any) => Promise<any>) => {
    await db.exec('begin');
    try {
      const result = await callback(tagFn);
      await db.exec('commit');
      return result;
    } catch (err) {
      await db.exec('rollback');
      throw err;
    }
  };
  return tagFn;
}

describe('Web Crypto Web Push (RFC 8291 & RFC 8292) & Telegram boundaries', () => {
  it('encrypts aes128gcm Web Push payload decryptable with the subscriber P-256 private key', async () => {
    const sub = await createSubscriberKeys();
    const plaintextObj = {
      title: 'Khách đặt phòng mới',
      body: 'Villa Tây Hồ • Nguyễn Minh Anh (2 khách)',
      url: '/?tab=bookings',
      priority: 'high',
    };

    const encrypted = await encryptWebPushPayload(JSON.stringify(plaintextObj), sub.p256dh, sub.authB64);
    const salt = new Uint8Array(encrypted.subarray(0, 16));
    const rs = new DataView(encrypted.buffer, encrypted.byteOffset, encrypted.byteLength).getUint32(16, false);
    const idLen = encrypted[20];
    expect(rs).toBe(4096);
    expect(idLen).toBe(65);

    const asPubBytes = new Uint8Array(encrypted.subarray(21, 21 + idLen));
    const ciphertext = new Uint8Array(encrypted.subarray(21 + idLen));
    const asPubKey = await crypto.subtle.importKey('raw', asPubBytes, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const sharedBits = await crypto.subtle.deriveBits({ name: 'ECDH', public: asPubKey }, sub.keyPair.privateKey, 256);
    const ecdhSecret = new Uint8Array(sharedBits);

    const prkKey = await hmacSha256(sub.authBytes, ecdhSecret);
    const ikm = await hkdfExpand(
      prkKey,
      concatUint8(encoder.encode('WebPush: info\0'), new Uint8Array(sub.pubBytes), asPubBytes),
      32,
    );
    const prk = await hmacSha256(salt, ikm);
    const cek = await hkdfExpand(prk, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
    const nonce = await hkdfExpand(prk, encoder.encode('Content-Encoding: nonce\0'), 12);

    const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']);
    const decryptedPadded = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, aesKey, ciphertext));
    expect(decryptedPadded[decryptedPadded.length - 1]).toBe(0x02);
    const parsed = JSON.parse(decoder.decode(decryptedPadded.subarray(0, decryptedPadded.length - 1)));
    expect(parsed).toEqual(plaintextObj);
  });

  it('signs valid ES256 VAPID Authorization headers verifiable by Web Crypto', async () => {
    const vapid = await createVapidKeys();
    const header = await generateVapidAuthHeader(
      'https://fcm.googleapis.com/fcm/send/abc-123-def-456-7890',
      'mailto:ops@the18thplace.vn',
      vapid.publicKeyB64,
      vapid.privateKeyB64,
      1760000000,
    );

    const match = header.match(/^vapid t=([^,]+),\s*k=(.+)$/);
    expect(match).not.toBeNull();
    const jwt = match![1];
    const [hSeg, pSeg, sSeg] = jwt.split('.');
    expect(JSON.parse(decoder.decode(base64UrlDecode(hSeg)))).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(JSON.parse(decoder.decode(base64UrlDecode(pSeg)))).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: 1760043200,
      sub: 'mailto:ops@the18thplace.vn',
    });

    const verified = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      vapid.publicCryptoKey,
      base64UrlDecode(sSeg),
      encoder.encode(`${hSeg}.${pSeg}`),
    );
    expect(verified).toBe(true);
  });

  it('enforces push endpoint SSRF allowlist and key dimension checks', async () => {
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/token-1234567890')).toBe(true);
    expect(isAllowedPushEndpoint('https://web.push.apple.com/QABCD123456789012345')).toBe(true);
    expect(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/token-abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://wns2-sg2p.notify.windows.com/token-abc-123456')).toBe(true);

    expect(isAllowedPushEndpoint('http://fcm.googleapis.com/fcm/send/token-1234567890')).toBe(false);
    expect(isAllowedPushEndpoint('https://localhost/push/token-1234567890')).toBe(false);
    expect(isAllowedPushEndpoint('https://127.0.0.1/push/token-1234567890')).toBe(false);
    expect(isAllowedPushEndpoint('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com:8443/fcm/send/token-123')).toBe(false);
    expect(isAllowedPushEndpoint('https://user:pass@fcm.googleapis.com/fcm/send/token-123')).toBe(false);
    expect(isAllowedPushEndpoint('https://evil.example.com/push/token-1234567890')).toBe(false);

    const sub = await createSubscriberKeys();
    expect(isValidPushKeys(sub.p256dh, sub.authB64)).toBe(true);
    expect(isValidPushKeys('short', sub.authB64)).toBe(false);
    expect(isValidPushKeys(sub.p256dh, base64UrlEncode(new Uint8Array(8)))).toBe(false);
  });

  it('escapes HTML safely in Telegram formatter and validates sendMessage payload', async () => {
    expect(escapeTelegramHtml('<b>Khách & <script></b>')).toBe('&lt;b&gt;Khách &amp; &lt;script&gt;&lt;/b&gt;');

    const msg = formatTelegramMessage({
      title: 'Sự cố <Khẩn>',
      body: 'Bể nước & van xả',
      appUrl: 'https://lom.the18thplace.vn',
      urlPath: '/?tab=maintenance',
      priority: 'high',
    });
    expect(msg).toContain('🚨 <b>Sự cố &lt;Khẩn&gt;</b>');
    expect(msg).toContain('Bể nước &amp; van xả');
    expect(msg).toContain('<a href="https://lom.the18thplace.vn/?tab=maintenance">Mở ứng dụng LOM</a>');

    // Rejects javascript:/http: appUrl or scheme-relative //evil path
    const unsafe = formatTelegramMessage({
      title: 'Test',
      body: 'Body',
      appUrl: 'http://insecure.local',
      urlPath: '//evil.com',
    });
    expect(unsafe).not.toContain('<a href');

    const captured: any[] = [];
    const mockFetch = async (url: any, init: any) => {
      captured.push({ url: String(url), body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };
    const res = await sendTelegramMessage('123456:TEST_TOKEN', '-1001234567890', msg, {
      threadId: 42,
      fetchImpl: mockFetch as typeof fetch,
    });
    expect(res.ok).toBe(true);
    expect(captured[0].url).toBe('https://api.telegram.org/bot123456:TEST_TOKEN/sendMessage');
    expect(captured[0].body).toMatchObject({
      chat_id: '-1001234567890',
      parse_mode: 'HTML',
      message_thread_id: 42,
    });

    const badChat = await sendTelegramMessage('123456:TEST_TOKEN', 'invalid-chat', msg, {
      fetchImpl: mockFetch as typeof fetch,
    });
    expect(badChat).toEqual({ ok: false, status: 400, description: 'invalid_telegram_config' });
  });
});

describe('notifications Edge Function handler boundaries', () => {
  const ORG_ID = '00000000-0000-0000-0000-000000000011';

  const makeDeps = (overrides: Partial<NotificationDependencies> = {}): NotificationDependencies => ({
    authenticate: vitest.fn(async () => ({ userId: '00000000-0000-0000-0000-000000000001', mustChangePassword: false })),
    consumeRateLimit: vitest.fn(async () => true),
    execute: vitest.fn(async () => ({ ok: true })),
    internalDrain: vitest.fn(async () => ({ claimed: 1, sent: 1, skipped: 0, failed: 0 })),
    ...overrides,
  });

  it('enforces CORS allowlist, bearer auth, forced-password-change, rate limits, and internal drain secret', async () => {
    expect(constantTimeEqual('abc123', 'abc123')).toBe(true);
    expect(constantTimeEqual('abc123', 'abc124')).toBe(false);

    const internalDrain = vitest.fn(async () => ({ claimed: 2, sent: 2, skipped: 0, failed: 0 }));
    const fn = handler(makeDeps({ internalDrain }), {
      allowedOrigins: ['https://lom.the18thplace.vn'],
      requireAllowedOrigins: true,
      internalSecret: 'super-secret-drain-token',
    });

    // Disallowed origin fails closed 403
    const badOriginRes = await fn(
      new Request('https://edge.test/notifications', {
        method: 'POST',
        headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'status', organizationId: ORG_ID }),
      }),
    );
    expect(badOriginRes.status).toBe(403);

    // Preflight from allowed origin succeeds 204
    const preflight = await fn(
      new Request('https://edge.test/notifications', {
        method: 'OPTIONS',
        headers: { Origin: 'https://lom.the18thplace.vn' },
      }),
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('https://lom.the18thplace.vn');

    // Missing bearer returns 401
    const unauth = await fn(
      new Request('https://edge.test/notifications', {
        method: 'POST',
        headers: { Origin: 'https://lom.the18thplace.vn', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'status', organizationId: ORG_ID }),
      }),
    );
    expect(unauth.status).toBe(401);

    // Internal secret with Origin header (browser spoofing attempt) MUST fail 401
    const secretWithOrigin = await fn(
      new Request('https://edge.test/notifications', {
        method: 'POST',
        headers: {
          Origin: 'https://lom.the18thplace.vn',
          'x-notification-secret': 'super-secret-drain-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'drain' }),
      }),
    );
    expect(secretWithOrigin.status).toBe(401);

    // Wrong secret without Origin fails 401
    const wrongSecret = await fn(
      new Request('https://edge.test/notifications', {
        method: 'POST',
        headers: { 'x-notification-secret': 'wrong', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'drain' }),
      }),
    );
    expect(wrongSecret.status).toBe(401);

    // Valid internal drain without Origin executes internalDrain
    const okInternal = await fn(
      new Request('https://edge.test/notifications', {
        method: 'POST',
        headers: { 'x-notification-secret': 'super-secret-drain-token', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'drain', organizationId: ORG_ID }),
      }),
    );
    expect(okInternal.status).toBe(200);
    expect(internalDrain).toHaveBeenCalledWith(ORG_ID);

    // Forced password change returns 403
    const mustChangeFn = handler(
      makeDeps({ authenticate: async () => ({ userId: '00000000-0000-0000-0000-000000000001', mustChangePassword: true }) }),
    );
    const mustChangeRes = await mustChangeFn(
      new Request('https://edge.test/notifications', {
        method: 'POST',
        headers: { authorization: 'Bearer jwt.tok.ok' },
        body: JSON.stringify({ action: 'status', organizationId: ORG_ID }),
      }),
    );
    expect(mustChangeRes.status).toBe(403);
    expect(await mustChangeRes.json()).toEqual({ error: 'notifications_password_change_required' });

    // Rate limited returns 429
    const rateFn = handler(makeDeps({ consumeRateLimit: async () => false }));
    const rateRes = await rateFn(
      new Request('https://edge.test/notifications', {
        method: 'POST',
        headers: { authorization: 'Bearer jwt.tok.ok' },
        body: JSON.stringify({ action: 'test_push', organizationId: ORG_ID }),
      }),
    );
    expect(rateRes.status).toBe(429);
    expect(await rateRes.json()).toEqual({ error: 'notifications_rate_limited' });
  });
});

describe('End-to-end executeNotifications & drainPendingEvents on PGlite', () => {
  const MIGRATION_DIR = join(__dirname, '../../supabase/migrations');
  const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
  const q = (n: number) => `'${id(n)}'`;

  let db: PGlite;
  let sql: any;

  beforeAll(async () => {
    db = new PGlite({ extensions: { btree_gist } });
    await db.exec(`
      create schema extensions;
      create schema auth;
      create role anon;
      create role authenticated;
      create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to anon, authenticated;
      create publication supabase_realtime;
    `);
    const files = readdirSync(MIGRATION_DIR).filter((f) => f.endsWith('.sql')).sort();
    for (const f of files) await db.exec(readFileSync(join(MIGRATION_DIR, f), 'utf8'));

    await db.exec(`
      insert into auth.users (id, email, email_confirmed_at) values
        (${q(1)}, 'owner@18th.test', now()),
        (${q(2)}, 'hk-loc1@18th.test', now()),
        (${q(3)}, 'hk-loc2@18th.test', now()),
        (${q(4)}, 'inactive@18th.test', now()),
        (${q(5)}, 'mgr-loc1@18th.test', now());
      insert into public.organizations (id, name, code) values (${q(11)}, 'The 18th Place', '18th');
      insert into public.locations (id, organization_id, name, code, timezone) values
        (${q(21)}, ${q(11)}, 'Villa Tay Ho', 'TH', 'Asia/Ho_Chi_Minh'),
        (${q(22)}, ${q(11)}, 'Villa Ba Vi', 'BV', 'Asia/Ho_Chi_Minh');
      insert into public.people (id, organization_id, name, email) values
        (${q(61)}, ${q(11)}, 'Owner', 'owner@18th.test'),
        (${q(62)}, ${q(11)}, 'HK Loc1', 'hk-loc1@18th.test'),
        (${q(63)}, ${q(11)}, 'HK Loc2', 'hk-loc2@18th.test'),
        (${q(64)}, ${q(11)}, 'Inactive Staff', 'inactive@18th.test'),
        (${q(65)}, ${q(11)}, 'Manager Loc1', 'mgr-loc1@18th.test');
      insert into public.organization_memberships (id, organization_id, user_id, person_id, roles, status) values
        (${q(71)}, ${q(11)}, ${q(1)}, ${q(61)}, array['owner'], 'active'),
        (${q(72)}, ${q(11)}, ${q(2)}, ${q(62)}, array['housekeeping'], 'active'),
        (${q(73)}, ${q(11)}, ${q(3)}, ${q(63)}, array['housekeeping'], 'active'),
        (${q(74)}, ${q(11)}, ${q(4)}, ${q(64)}, array['housekeeping'], 'inactive'),
        (${q(75)}, ${q(11)}, ${q(5)}, ${q(65)}, array['location_manager'], 'active');
      insert into public.membership_locations (membership_id, location_id) values
        (${q(72)}, ${q(21)}),
        (${q(73)}, ${q(22)}),
        (${q(75)}, ${q(21)});
    `);
    sql = createPgliteSqlAdapter(db);
  });

  afterAll(async () => {
    await db.close();
  });

  it('subscribes, enforces channel role checks, sends Telegram + scoped Web Push, and deactivates 410 Gone endpoints', async () => {
    const vapid = await createVapidKeys();
    const subLoc1 = await createSubscriberKeys();
    const subLoc2 = await createSubscriberKeys();
    const subGone = await createSubscriberKeys();

    const pushedUrls: string[] = [];
    const telegramPayloads: any[] = [];

    const mockFetch = async (url: any, init: any) => {
      const target = String(url);
      if (target.startsWith('https://api.telegram.org/')) {
        telegramPayloads.push(JSON.parse(init.body));
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      pushedUrls.push(target);
      if (target.includes('gone-endpoint')) {
        return new Response('Gone', { status: 410 });
      }
      return new Response('', { status: 201 });
    };

    const config: NotificationServerConfig = {
      vapidPublicKey: vapid.publicKeyB64,
      vapidPrivateKey: vapid.privateKeyB64,
      vapidSubject: 'mailto:ops@the18thplace.vn',
      telegramBotToken: '123456:BOT_SECRET',
      appUrl: 'https://lom.the18thplace.vn',
      fetchImpl: mockFetch as typeof fetch,
    };

    // Staff cannot call save_channel
    await expect(
      executeNotifications(sql, config, id(2), {
        action: 'save_channel',
        organizationId: id(11),
        locationId: null,
        telegramEnabled: true,
        telegramChatId: '-1001234567890',
        telegramThreadId: null,
        webPushEnabled: true,
        notifyPublicBooking: true,
        notifyCheckoutTurnover: true,
        notifyTaskAssigned: true,
        notifyMaintenanceReported: true,
        notifyMaintenanceAssigned: true,
      }),
    ).rejects.toThrow('notifications_not_authorized');

    // Subscribe devices for loc1 housekeeping, loc2 housekeeping, and a gone endpoint on loc1 owner
    const endpointLoc1 = 'https://fcm.googleapis.com/fcm/send/loc1-device-token-12345';
    const endpointLoc2 = 'https://fcm.googleapis.com/fcm/send/loc2-device-token-12345';
    const endpointGone = 'https://fcm.googleapis.com/fcm/send/gone-endpoint-token-12345';

    await executeNotifications(sql, config, id(2), {
      action: 'subscribe',
      organizationId: id(11),
      endpoint: endpointLoc1,
      p256dh: subLoc1.p256dh,
      auth: subLoc1.authB64,
      userAgent: 'Android Chrome',
    });
    await executeNotifications(sql, config, id(3), {
      action: 'subscribe',
      organizationId: id(11),
      endpoint: endpointLoc2,
      p256dh: subLoc2.p256dh,
      auth: subLoc2.authB64,
      userAgent: 'iOS Safari',
    });
    await executeNotifications(sql, config, id(1), {
      action: 'subscribe',
      organizationId: id(11),
      endpoint: endpointGone,
      p256dh: subGone.p256dh,
      auth: subGone.authB64,
      userAgent: 'Stale Browser',
    });

    // Owner configures Telegram & disables maintenance_reported
    const saved = await executeNotifications(sql, config, id(1), {
      action: 'save_channel',
      organizationId: id(11),
      locationId: null,
      telegramEnabled: true,
      telegramChatId: '-1001234567890',
      telegramThreadId: 7,
      webPushEnabled: true,
      notifyPublicBooking: true,
      notifyCheckoutTurnover: true,
      notifyTaskAssigned: true,
      notifyMaintenanceReported: false,
      notifyMaintenanceAssigned: true,
    });
    expect(saved.ok).toBe(true);

    // Non-admin status hides telegramChatId/telegramThreadId
    const hkStatus = (await executeNotifications(sql, config, id(2), {
      action: 'status',
      organizationId: id(11),
    })) as any;
    expect(hkStatus.canManageChannels).toBe(false);
    expect(hkStatus.channel.telegramChatId).toBeNull();
    expect(hkStatus.subscriptions).toHaveLength(1);

    // Owner test_telegram sends HTML test message
    const tgTest = await executeNotifications(sql, config, id(1), {
      action: 'test_telegram',
      organizationId: id(11),
      locationId: null,
    });
    expect(tgTest).toEqual({ ok: true });
    expect(telegramPayloads).toHaveLength(1);
    expect(telegramPayloads[0].message_thread_id).toBe(7);

    // Enqueue checkout turnover for loc 21 (housekeeping + owner/admin at loc 21) AND a disabled maintenance_reported event
    await db.exec(`
      select private.enqueue_notification_event(${q(11)}, ${q(21)}, 'booking_checkout_turnover', 'booking', ${q(801)}, null, array['housekeeping','owner'], 'Phòng vừa trả', 'Villa Tay Ho • R101', '/?tab=tasks', 'high');
      select private.enqueue_notification_event(${q(11)}, ${q(21)}, 'maintenance_reported', 'maintenance_issue', ${q(802)}, null, array['owner'], 'Sự cố tắt thông báo', 'Should skip', '/?tab=maintenance', 'normal');
    `);

    const drainRes = await drainPendingEvents(sql, config, { organizationId: id(11) });
    expect(drainRes).toEqual({ claimed: 2, sent: 1, skipped: 1, failed: 0 });

    // Only loc1 housekeeping + owner received push; loc2 housekeeping MUST NOT receive loc1's push!
    expect(pushedUrls).toContain(endpointLoc1);
    expect(pushedUrls).toContain(endpointGone);
    expect(pushedUrls).not.toContain(endpointLoc2);

    // 410 Gone subscription must be auto-deactivated
    const subRows = await db.query<{ active: boolean; failure_count: number }>(
      `select active, failure_count from private.push_subscriptions where endpoint = $1`,
      [endpointGone],
    );
    expect(subRows.rows[0]).toEqual({ active: false, failure_count: 1 });

    // Test unsubscribe
    await executeNotifications(sql, config, id(2), {
      action: 'unsubscribe',
      organizationId: id(11),
      endpoint: endpointLoc1,
    });
    const afterUnsub = await db.query<{ cnt: number }>(
      `select count(*)::int as cnt from private.push_subscriptions where endpoint = $1`,
      [endpointLoc1],
    );
    expect(afterUnsub.rows[0].cnt).toBe(0);
  });

  it('isolates per-location Telegram groups, authorizes location_manager per assigned location, and blocks org-default leaks', async () => {
    await db.exec('truncate table private.notification_events, private.notification_channels');

    const sentTelegram: Array<{ chat_id: string; text: string }> = [];
    const mockFetch = async (url: any, init: any) => {
      if (String(url).startsWith('https://api.telegram.org/')) {
        const body = JSON.parse(init.body);
        sentTelegram.push({ chat_id: body.chat_id, text: body.text });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('', { status: 201 });
    };

    const config: NotificationServerConfig = {
      vapidPublicKey: '',
      vapidPrivateKey: '',
      vapidSubject: 'mailto:ops@the18thplace.vn',
      telegramBotToken: '123456:BOT_SECRET',
      appUrl: 'https://lom.the18thplace.vn',
      fetchImpl: mockFetch as typeof fetch,
    };

    // Owner saves disabled org-default backup channel
    await executeNotifications(sql, config, id(1), {
      action: 'save_channel',
      organizationId: id(11),
      locationId: null,
      telegramEnabled: false,
      telegramChatId: '-1009999999999',
      telegramThreadId: null,
      webPushEnabled: true,
      notifyPublicBooking: true,
      notifyCheckoutTurnover: true,
      notifyTaskAssigned: true,
      notifyMaintenanceReported: true,
      notifyMaintenanceAssigned: true,
    });

    // Owner testing Location 2 before it has a location chat ID must NOT silently fall back to org default
    await expect(
      executeNotifications(sql, config, id(1), {
        action: 'test_telegram',
        organizationId: id(11),
        locationId: id(22),
      }),
    ).rejects.toThrow('notifications_telegram_chat_id_required');

    // location_manager for Location 1 gets canManageChannels=true, canManageOrgDefault=false, masked org channel
    const mgrStatusBefore = (await executeNotifications(sql, config, id(5), {
      action: 'status',
      organizationId: id(11),
    })) as any;
    expect(mgrStatusBefore.canManageChannels).toBe(true);
    expect(mgrStatusBefore.canManageOrgDefault).toBe(false);
    expect(mgrStatusBefore.channel.telegramChatId).toBeNull();

    // location_manager cannot edit Location 2 or org default
    await expect(
      executeNotifications(sql, config, id(5), {
        action: 'save_channel',
        organizationId: id(11),
        locationId: id(22),
        telegramEnabled: true,
        telegramChatId: '-1002222222222',
        telegramThreadId: null,
        webPushEnabled: true,
        notifyPublicBooking: true,
        notifyCheckoutTurnover: true,
        notifyTaskAssigned: true,
        notifyMaintenanceReported: true,
        notifyMaintenanceAssigned: true,
      }),
    ).rejects.toThrow('notifications_not_authorized');

    await expect(
      executeNotifications(sql, config, id(5), {
        action: 'save_channel',
        organizationId: id(11),
        locationId: null,
        telegramEnabled: true,
        telegramChatId: '-1008888888888',
        telegramThreadId: null,
        webPushEnabled: true,
        notifyPublicBooking: true,
        notifyCheckoutTurnover: true,
        notifyTaskAssigned: true,
        notifyMaintenanceReported: true,
        notifyMaintenanceAssigned: true,
      }),
    ).rejects.toThrow('notifications_not_authorized');

    // location_manager saves Location 1 Telegram group & sends location-named test message
    await executeNotifications(sql, config, id(5), {
      action: 'save_channel',
      organizationId: id(11),
      locationId: id(21),
      telegramEnabled: true,
      telegramChatId: '-1001111111111',
      telegramThreadId: null,
      webPushEnabled: true,
      notifyPublicBooking: true,
      notifyCheckoutTurnover: true,
      notifyTaskAssigned: true,
      notifyMaintenanceReported: true,
      notifyMaintenanceAssigned: true,
    });

    await executeNotifications(sql, config, id(5), {
      action: 'test_telegram',
      organizationId: id(11),
      locationId: id(21),
    });
    expect(sentTelegram).toHaveLength(1);
    expect(sentTelegram[0].chat_id).toBe('-1001111111111');
    expect(sentTelegram[0].text).toContain('Villa Tay Ho');

    // status for location_manager returns ONLY Location 1 in locationChannels
    const mgrStatusAfter = (await executeNotifications(sql, config, id(5), {
      action: 'status',
      organizationId: id(11),
    })) as any;
    expect(mgrStatusAfter.locationChannels).toHaveLength(1);
    expect(mgrStatusAfter.locationChannels[0].locationId).toBe(id(21));
    expect(mgrStatusAfter.locationChannels[0].telegramChatId).toBe('-1001111111111');

    // Owner sets up Location 2's separate Telegram group
    await executeNotifications(sql, config, id(1), {
      action: 'save_channel',
      organizationId: id(11),
      locationId: id(22),
      telegramEnabled: true,
      telegramChatId: '-1002222222222',
      telegramThreadId: null,
      webPushEnabled: true,
      notifyPublicBooking: true,
      notifyCheckoutTurnover: true,
      notifyTaskAssigned: true,
      notifyMaintenanceReported: true,
      notifyMaintenanceAssigned: true,
    });

    sentTelegram.length = 0;
    await db.exec(`
      select private.enqueue_notification_event(${q(11)}, ${q(21)}, 'public_booking_created', 'booking', ${q(901)}, null, array['owner'], 'Booking TH', 'Chi Tay Ho', '/?tab=bookings', 'high');
      select private.enqueue_notification_event(${q(11)}, ${q(22)}, 'public_booking_created', 'booking', ${q(902)}, null, array['owner'], 'Booking BV', 'Chi Ba Vi', '/?tab=bookings', 'high');
    `);

    const drainBoth = await drainPendingEvents(sql, config, { organizationId: id(11) });
    expect(drainBoth).toEqual({ claimed: 2, sent: 2, skipped: 0, failed: 0 });
    expect(sentTelegram).toHaveLength(2);
    const thMsg = sentTelegram.find((m) => m.text.includes('Booking TH'));
    const bvMsg = sentTelegram.find((m) => m.text.includes('Booking BV'));
    expect(thMsg?.chat_id).toBe('-1001111111111');
    expect(bvMsg?.chat_id).toBe('-1002222222222');

    // Disabling Telegram on Location 2 must skip Location 2 events instead of leaking to Location 1 or org default
    await executeNotifications(sql, config, id(1), {
      action: 'save_channel',
      organizationId: id(11),
      locationId: id(22),
      telegramEnabled: false,
      telegramChatId: '-1002222222222',
      telegramThreadId: null,
      webPushEnabled: true,
      notifyPublicBooking: true,
      notifyCheckoutTurnover: true,
      notifyTaskAssigned: true,
      notifyMaintenanceReported: true,
      notifyMaintenanceAssigned: true,
    });

    sentTelegram.length = 0;
    await db.exec(`
      select private.enqueue_notification_event(${q(11)}, ${q(22)}, 'maintenance_reported', 'maintenance_issue', ${q(903)}, null, array['owner'], 'Su co BV', 'Khong gui nhom khac', '/?tab=maintenance', 'high');
    `);
    const drainDisabledLoc2 = await drainPendingEvents(sql, config, { organizationId: id(11) });
    expect(drainDisabledLoc2).toEqual({ claimed: 1, sent: 0, skipped: 1, failed: 0 });
    expect(sentTelegram).toHaveLength(0);
  });
});

describe('NotificationSettingsModal role visibility UI', () => {
  const originalWindow = (globalThis as any).window;
  const originalDocument = (globalThis as any).document;
  const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

  beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    (globalThis as any).window = { addEventListener() {}, removeEventListener() {} };
    (globalThis as any).document = { body: { style: { overflow: '' } } };
  });

  afterAll(() => {
    for (const [key, value] of [
      ['window', originalWindow],
      ['document', originalDocument],
      ['IS_REACT_ACT_ENVIRONMENT', originalAct],
    ] as const) {
      if (value === undefined) delete (globalThis as any)[key];
      else (globalThis as any)[key] = value;
    }
  });

  const LOC_1 = {
    id: 'loc-1',
    organizationId: '00000000-0000-0000-0000-000000000011',
    name: 'Villa Tay Ho',
    code: 'TH',
    type: 'villa',
    description: '',
    address: '',
    timezone: 'Asia/Ho_Chi_Minh',
    defaultCheckInTime: '14:00',
    defaultCheckOutTime: '12:00',
    status: 'active',
    managerIds: [],
    createdAt: '',
    updatedAt: '',
  };

  const LOC_2 = {
    ...LOC_1,
    id: 'loc-2',
    name: 'Villa Ba Vi',
    code: 'BV',
  };

  const makeStatus = (
    canManageChannels: boolean,
    isAdmin = false,
    telegramConfigured = true,
  ): NotificationStatusResponse => ({
    canManageChannels,
    canManageOrgDefault: isAdmin,
    capabilities: {
      webPushConfigured: true,
      vapidPublicKey: 'B' + 'A'.repeat(86),
      telegramConfigured,
    },
    subscriptions: [],
    channel: {
      id: isAdmin ? 'ch-org' : null,
      locationId: null,
      telegramEnabled: false,
      telegramChatId: isAdmin ? '-1001234567890' : null,
      telegramThreadId: isAdmin ? 12 : null,
      webPushEnabled: true,
      notifyPublicBooking: true,
      notifyCheckoutTurnover: true,
      notifyTaskAssigned: true,
      notifyMaintenanceReported: true,
      notifyMaintenanceAssigned: true,
    },
    locationChannels: canManageChannels
      ? [
          {
            id: 'ch-loc-1',
            locationId: 'loc-1',
            telegramEnabled: true,
            telegramChatId: '-1001111111111',
            telegramThreadId: null,
            webPushEnabled: true,
            notifyPublicBooking: true,
            notifyCheckoutTurnover: true,
            notifyTaskAssigned: true,
            notifyMaintenanceReported: true,
            notifyMaintenanceAssigned: true,
          },
          ...(isAdmin
            ? [
                {
                  id: 'ch-loc-2',
                  locationId: 'loc-2',
                  telegramEnabled: true,
                  telegramChatId: '-1002222222222',
                  telegramThreadId: null,
                  webPushEnabled: true,
                  notifyPublicBooking: true,
                  notifyCheckoutTurnover: true,
                  notifyTaskAssigned: true,
                  notifyMaintenanceReported: true,
                  notifyMaintenanceAssigned: true,
                },
              ]
            : []),
        ]
      : [],
  });

  const renderModal = async (
    role: 'owner' | 'location_manager' | 'housekeeping',
    canManageChannels: boolean,
    options: { locations?: any[]; currentLocationId?: string | null; isAdmin?: boolean; telegramConfigured?: boolean } = {},
  ) => {
    const ctx = {
      organization: { id: '00000000-0000-0000-0000-000000000011', name: 'The 18th Place', code: 'lom' },
      currentUser: { id: `u-${role}`, name: role, roles: [role], assignedLocationIds: ['loc-1'] },
      locations: options.locations ?? [],
      spaces: [],
      people: [],
      bookings: [],
      currentLocationId: options.currentLocationId ?? null,
      activeLocation: null,
      setCurrentLocationId() {},
    } as unknown as AppContextType;

    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        React.createElement(
          AppContext.Provider,
          { value: ctx },
          React.createElement(NotificationSettingsModal, {
            isOpen: true,
            onClose: () => {},
            initialStatus: makeStatus(
              canManageChannels,
              options.isAdmin ?? role === 'owner',
              options.telegramConfigured ?? true,
            ),
          }),
        ),
      );
    });
    return tree;
  };

  const textOf = (node: ReactTestInstance | string): string =>
    typeof node === 'string'
      ? node
      : node.children.map((child) => textOf(child as ReactTestInstance | string)).join(' ');

  it('shows Telegram Bot config form only to owner/admin/location_manager with scoped dropdown and keeps Web Push visible for housekeeping', async () => {
    // Owner with no locations falls back to org default option
    const ownerTree = await renderModal('owner', true, { locations: [], isAdmin: true });
    expect(ownerTree.root.findAllByType('form')).toHaveLength(1);
    expect(ownerTree.root.findAllByType('input').some((i) => i.props.value === '-1001234567890')).toBe(true);
    await act(async () => ownerTree.unmount());

    // Owner with 2 locations defaults to currentLocationId and switches chat ID on scope change
    const multiLocTree = await renderModal('owner', true, {
      locations: [LOC_1, LOC_2],
      currentLocationId: 'loc-2',
      isAdmin: true,
    });
    const scopeSelect = multiLocTree.root.findByType(SearchableSelect);
    expect(scopeSelect.props.value).toBe('loc-2');
    expect(scopeSelect.props.options).toHaveLength(3);
    expect(multiLocTree.root.findAllByType('input').some((i) => i.props.value === '-1002222222222')).toBe(true);
    await act(async () => {
      scopeSelect.props.onChange('loc-1');
    });
    expect(multiLocTree.root.findAllByType('input').some((i) => i.props.value === '-1001111111111')).toBe(true);
    await act(async () => multiLocTree.unmount());

    // location_manager sees only their assigned location (no loc-2 and no org-default option)
    const mgrTree = await renderModal('location_manager', true, {
      locations: [LOC_1, LOC_2],
      currentLocationId: null,
      isAdmin: false,
    });
    expect(mgrTree.root.findAllByType('form')).toHaveLength(1);
    const mgrOptions = mgrTree.root.findByType(SearchableSelect).props.options;
    expect(mgrOptions).toHaveLength(1);
    expect(mgrOptions[0].value).toBe('loc-1');
    expect(mgrTree.root.findAllByType('input').some((i) => i.props.value === '-1001111111111')).toBe(true);
    await act(async () => mgrTree.unmount());

    // housekeeping sees no Telegram config form
    const hkTree = await renderModal('housekeeping', false, { locations: [LOC_1, LOC_2], isAdmin: false });
    expect(hkTree.root.findAllByType('form')).toHaveLength(0);
    expect(hkTree.root.findAllByType('button').some((b) => textOf(b).includes('Bật thông báo trên máy này'))).toBe(true);
    await act(async () => hkTree.unmount());

    // Unconfigured Telegram notice renders in a wrapping banner (never a shrink-0 overflowing pill)
    const unconfiguredTree = await renderModal('owner', true, {
      locations: [LOC_1],
      currentLocationId: 'loc-1',
      isAdmin: true,
      telegramConfigured: false,
    });
    const noticeSpan = unconfiguredTree.root
      .findAllByType('span')
      .find((s) => textOf(s).includes('Chưa cấu hình TELEGRAM_BOT_TOKEN'));
    expect(noticeSpan).toBeTruthy();
    expect(noticeSpan!.props.className).toContain('break-words');
    expect(noticeSpan!.props.className).not.toContain('shrink-0');
    await act(async () => unconfiguredTree.unmount());
  });
});
