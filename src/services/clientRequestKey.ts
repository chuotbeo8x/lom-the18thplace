import { isMissingRpc } from '../repositories/supabase/missingRpc';

// One shared way to stop a resent save from writing twice.
//
// A form keeps one seed while it is open. The key sent with a save is the seed plus
// a hash of what the form is saving, so:
// - pressing Save again after a network error resends the same key, and the server
//   returns the row it already saved instead of writing a second one;
// - changing the form gives a new key, so a corrected save is a new save;
// - after a save succeeds the seed is renewed, so saving the same content again on
//   purpose (two equal deposits) is still possible.

export interface ClientRequestOptions {
  clientRequestId?: string;
}

export function newClientRequestSeed(): string {
  const cryptoApi = globalThis.crypto as Crypto | undefined;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

// JSON with object keys sorted, so the same content always gives the same text.
export function stableStringify(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`).join(',')}}`;
}

// Small non-cryptographic 53-bit hash (cyrb53). It only has to tell two form
// contents apart for the same person within the same open form.
export function hashText(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function buildClientRequestId(seed: string, payload: unknown): string {
  return `${seed}.${hashText(stableStringify(payload))}`;
}

type RpcResult = { data: unknown; error: { message: string; code?: string } | null };
type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<RpcResult> };

// Sends p_client_request_id when there is one. If the database has not received the
// migration with the key parameter yet, the call is sent once more without it, so
// the app keeps working while the migration is applied.
export async function rpcWithClientRequestId(
  client: RpcClient,
  fn: string,
  args: Record<string, unknown>,
  options?: ClientRequestOptions
): Promise<RpcResult> {
  const clientRequestId = options?.clientRequestId;
  if (!clientRequestId) return client.rpc(fn, args);
  const result = await client.rpc(fn, { ...args, p_client_request_id: clientRequestId });
  if (result.error && isMissingRpc(result.error)) return client.rpc(fn, args);
  return result;
}
