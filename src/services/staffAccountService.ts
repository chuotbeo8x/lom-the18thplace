import { requireSupabase } from '../lib/supabase';
import { vi } from '../locales/vi';
import type { Person } from '../types';

const messages = vi.staffErrors;

async function extractStaffErrorCode(error: any): Promise<string> {
  try {
    return (await error.context?.json())?.error ?? '';
  } catch {
    return '';
  }
}

export async function staffAccount(
  action: 'provision' | 'reset',
  person: Omit<Person, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  password: string
): Promise<string> {
  const { data, error } = await requireSupabase().functions.invoke('staff-accounts', {
    body: {
      action,
      organizationId: person.organizationId,
      personId: person.id ?? null,
      email: person.email,
      password,
      roles: person.roles,
      locationIds: person.assignedLocationIds,
      profile: {
        name: person.name,
        phone: person.phone,
        avatar: person.avatar ?? '',
        availabilityNote: person.availabilityNote ?? '',
      },
    },
  });
  if (error) {
    const code = await extractStaffErrorCode(error);
    throw new Error(messages[code] ?? vi.staffErrors.fallback);
  }
  return data.personId;
}

export async function deactivateStaffAccount(organizationId: string, personId: string): Promise<string> {
  const { data, error } = await requireSupabase().functions.invoke('staff-accounts', {
    body: { action: 'deactivate', organizationId, personId },
  });
  if (error) {
    const code = await extractStaffErrorCode(error);
    throw new Error(messages[code] ?? vi.staffErrors.deactivateFailed);
  }
  return data.personId;
}

/**
 * Replace the signed-in user's own password (required after a temporary password).
 * The server clears the forced-change flag; the server-side change also signs out
 * every session (including this one), so sign in again with the new password.
 */
export async function changeOwnPassword(password: string, currentPassword?: string): Promise<void> {
  const client = requireSupabase();
  const { data: sessionData } = await client.auth.getSession();
  const email = sessionData.session?.user.email;
  const { error } = await client.functions.invoke('staff-accounts', {
    body: {
      action: 'self_password',
      password,
      ...(currentPassword !== undefined ? { currentPassword } : {}),
    },
  });
  if (error) {
    const code = await extractStaffErrorCode(error);
    throw new Error(messages[code] ?? vi.staffErrors.passwordChangeFailed);
  }
  const signIn = email ? await client.auth.signInWithPassword({ email, password }) : { error: new Error('no email') };
  if (signIn.error) {
    // The old session is revoked: drop it locally so the login screen is shown.
    await client.auth.signOut({ scope: 'local' });
    throw new Error(vi.staffErrors.passwordChangedSignInAgain);
  }
}
