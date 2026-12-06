// Pure Web Crypto RFC 8291 (aes128gcm) + RFC 8292 (VAPID ES256) Web Push sender.
// Zero external dependencies; runs identically in Deno Edge Functions, Node, and Bun.

const encoder = new TextEncoder();

export interface WebPushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushSendParams {
  subscription: WebPushSubscriptionInput;
  payload: string;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  vapidSubject: string;
  priority?: 'normal' | 'high';
  ttlSeconds?: number;
  fetchImpl?: typeof fetch;
}

export interface WebPushSendResult {
  ok: boolean;
  status: number;
  gone: boolean;
  error?: string;
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(input: string): Uint8Array<ArrayBuffer> {
  const trimmed = input.trim();
  if (!trimmed || !/^[A-Za-z0-9\-_]+={0,2}$/.test(trimmed)) {
    throw new Error('Invalid base64url string');
  }
  const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function isAllowedPushEndpoint(endpoint: string): boolean {
  if (typeof endpoint !== 'string') return false;
  const trimmed = endpoint.trim();
  if (trimmed.length < 20 || trimmed.length > 2048 || /[\s\u0000-\u001f]/.test(trimmed)) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  // Reject IPv4/IPv6 literals or localhost
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':') || host === 'localhost') {
    return false;
  }
  return (
    host === 'fcm.googleapis.com' ||
    host.endsWith('.push.apple.com') ||
    host.endsWith('.notify.windows.com') ||
    host === 'updates.push.services.mozilla.com' ||
    host.endsWith('.push.services.mozilla.com') ||
    host === 'push.api.opera.com'
  );
}

export function isValidPushKeys(p256dh: string, auth: string): boolean {
  try {
    const pub = base64UrlDecode(p256dh);
    const secret = base64UrlDecode(auth);
    return pub.length === 65 && pub[0] === 0x04 && secret.length === 16;
  } catch {
    return false;
  }
}

async function hmacSha256(keyBytes: Uint8Array<ArrayBuffer>, message: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, message);
  const out = new Uint8Array(new ArrayBuffer(sig.byteLength));
  out.set(new Uint8Array(sig));
  return out;
}

async function hkdfExpandSingleBlock(
  prk: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  length: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const full = await hmacSha256(prk, concatBytes(info, new Uint8Array([0x01])));
  const out = new Uint8Array(new ArrayBuffer(length));
  out.set(full.subarray(0, length));
  return out;
}

export async function generateVapidAuthHeader(
  endpoint: string,
  subject: string,
  publicKeyB64Url: string,
  privateKeyB64Url: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<string> {
  const url = new URL(endpoint);
  const pubBytes = base64UrlDecode(publicKeyB64Url);
  const privBytes = base64UrlDecode(privateKeyB64Url);
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04 || privBytes.length !== 32) {
    throw new Error('Invalid VAPID keypair dimensions');
  }

  const x = base64UrlEncode(pubBytes.subarray(1, 33));
  const y = base64UrlEncode(pubBytes.subarray(33, 65));
  const d = base64UrlEncode(privBytes);

  const signingKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x, y, d, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );

  const headerSegment = base64UrlEncode(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payloadSegment = base64UrlEncode(
    encoder.encode(
      JSON.stringify({
        aud: url.origin,
        exp: nowSec + 43200,
        sub: subject,
      }),
    ),
  );
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const rawSig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey,
    encoder.encode(signingInput),
  );
  const sigBytes = new Uint8Array(new ArrayBuffer(rawSig.byteLength));
  sigBytes.set(new Uint8Array(rawSig));
  return `vapid t=${signingInput}.${base64UrlEncode(sigBytes)}, k=${publicKeyB64Url.trim()}`;
}

export async function encryptWebPushPayload(
  plaintext: string,
  p256dhB64Url: string,
  authB64Url: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPubBytes = base64UrlDecode(p256dhB64Url);
  const authSecret = base64UrlDecode(authB64Url);
  if (uaPubBytes.length !== 65 || uaPubBytes[0] !== 0x04 || authSecret.length !== 16) {
    throw new Error('Invalid subscription keys');
  }

  const ephemeral = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const asPubRaw = await crypto.subtle.exportKey('raw', ephemeral.publicKey);
  const asPubBytes = new Uint8Array(new ArrayBuffer(asPubRaw.byteLength));
  asPubBytes.set(new Uint8Array(asPubRaw));

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPubBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: uaPublicKey },
    ephemeral.privateKey,
    256,
  );
  const ecdhSecret = new Uint8Array(new ArrayBuffer(sharedBits.byteLength));
  ecdhSecret.set(new Uint8Array(sharedBits));

  const salt = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(salt);

  // RFC 8291 Section 3.4 key derivation
  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concatBytes(encoder.encode('WebPush: info\0'), uaPubBytes, asPubBytes);
  const ikm = await hkdfExpandSingleBlock(prkKey, keyInfo, 32);

  const prk = await hmacSha256(salt, ikm);
  const cekBytes = await hkdfExpandSingleBlock(prk, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonceBytes = await hkdfExpandSingleBlock(prk, encoder.encode('Content-Encoding: nonce\0'), 12);

  const aesKey = await crypto.subtle.importKey('raw', cekBytes, { name: 'AES-GCM' }, false, ['encrypt']);
  const paddedPlaintext = concatBytes(encoder.encode(plaintext), new Uint8Array([0x02]));
  const ciphertextRaw = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonceBytes },
    aesKey,
    paddedPlaintext,
  );
  const ciphertext = new Uint8Array(new ArrayBuffer(ciphertextRaw.byteLength));
  ciphertext.set(new Uint8Array(ciphertextRaw));

  // RFC 8188 header: salt(16) || rs(4096 uint32be) || idlen(65) || asPub(65)
  const recordHeader = new Uint8Array(new ArrayBuffer(21));
  recordHeader.set(salt, 0);
  new DataView(recordHeader.buffer).setUint32(16, 4096, false);
  recordHeader[20] = asPubBytes.length;

  return concatBytes(recordHeader, asPubBytes, ciphertext);
}

export async function sendWebPush(params: WebPushSendParams): Promise<WebPushSendResult> {
  const { subscription, payload, vapidPublicKey, vapidPrivateKey, vapidSubject } = params;
  if (!isAllowedPushEndpoint(subscription.endpoint) || !isValidPushKeys(subscription.p256dh, subscription.auth)) {
    return { ok: false, status: 400, gone: false, error: 'invalid_subscription' };
  }

  const fetchImpl = params.fetchImpl ?? fetch;
  const encryptedBody = await encryptWebPushPayload(payload, subscription.p256dh, subscription.auth);
  const authHeader = await generateVapidAuthHeader(
    subscription.endpoint,
    vapidSubject,
    vapidPublicKey,
    vapidPrivateKey,
  );

  const response = await fetchImpl(subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      TTL: String(params.ttlSeconds ?? 3600),
      Urgency: params.priority === 'high' ? 'high' : 'normal',
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
    },
    body: encryptedBody as BodyInit,
    signal: AbortSignal.timeout(10000),
  });

  const gone = response.status === 404 || response.status === 410;
  return {
    ok: response.status >= 200 && response.status < 300,
    status: response.status,
    gone,
    ...(response.ok ? {} : { error: `push_http_${response.status}` }),
  };
}
