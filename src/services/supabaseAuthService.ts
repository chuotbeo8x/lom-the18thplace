import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { requireSupabase } from '../lib/supabase';

export interface SupabaseAuthState {
  session: Session | null;
  user: User | null;
}

export async function getSupabaseAuthState(): Promise<SupabaseAuthState> {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;

  return {
    session: data.session,
    user: data.session?.user ?? null,
  };
}

export function subscribeSupabaseAuth(
  onChange: (event: AuthChangeEvent, state: SupabaseAuthState) => void
): () => void {
  const client = requireSupabase();
  const { data } = client.auth.onAuthStateChange((event, session) => {
    onChange(event, {
      session,
      user: session?.user ?? null,
    });
  });

  return () => data.subscription.unsubscribe();
}

export async function signInWithPassword(email: string, password: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signOutSupabase(): Promise<void> {
  const client = requireSupabase();
  try {
    const { error } = await client.auth.signOut();
    if (error) {
      await client.auth.signOut({ scope: 'local' });
    }
  } catch {
    // Offline or revoked sessions must still clear local credentials on shared devices.
    await client.auth.signOut({ scope: 'local' });
  }
}

/**
 * Returns true when an Auth error looks like a transient connectivity/5xx issue
 * rather than a revoked, expired, or invalid session.
 */
export function isTransientAuthNetworkError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { name?: unknown; status?: unknown; code?: unknown; message?: unknown };
  const name = typeof err.name === 'string' ? err.name : '';
  const code = typeof err.code === 'string' ? err.code.toLowerCase() : '';
  const status = typeof err.status === 'number' ? err.status : undefined;
  const message = typeof err.message === 'string' ? err.message : '';

  // Explicit auth/revocation codes must never be treated as transient.
  if (
    name === 'AuthSessionMissingError' ||
    status === 401 ||
    status === 403 ||
    [
      'session_not_found',
      'session_expired',
      'user_not_found',
      'user_banned',
      'bad_jwt',
      'invalid_jwt',
      'refresh_token_not_found',
      'refresh_token_already_used',
    ].includes(code)
  ) {
    return false;
  }

  if (name === 'AuthRetryableFetchError') return true;
  if (status === 0 || status === 429 || (typeof status === 'number' && status >= 500)) return true;
  if (error instanceof TypeError) return true;
  return /failed to fetch|networkerror|network request failed|load failed|timed? ?out|aborted|econnrefused|enotfound|offline|fetch failed/i.test(
    message
  );
}
