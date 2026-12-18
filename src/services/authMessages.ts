import { vi } from '../locales/vi';
import { localizeAppError } from './errorLocalization';

/** Supabase Auth answers in English; staff see these on the sign-in screen. */
export function localizeAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return vi.authErrors.invalidCredentials;
  if (m.includes('email not confirmed')) return vi.authErrors.emailNotConfirmed;
  if (m.includes('too many') || m.includes('rate limit')) return vi.authErrors.tooManyAttempts;
  if (m.includes('failed to fetch') || m.includes('network')) return vi.authErrors.network;
  if (m.includes('should be different')) return vi.authErrors.samePassword;
  if (m.includes('weak') || m.includes('at least')) return vi.authErrors.weakPassword;
  return localizeAppError(message);
}
