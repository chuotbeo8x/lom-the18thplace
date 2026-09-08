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
  const { error } = await client.auth.signOut();
  if (error) throw error;
}
