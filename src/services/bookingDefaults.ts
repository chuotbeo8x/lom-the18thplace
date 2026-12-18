import { toDateTimeLocalValue } from './operationalPresentation';

const pad = (n: number) => String(n).padStart(2, '0');
const validTime = (value: string | undefined, fallback: string) =>
  value && /^\d{2}:\d{2}/.test(value) ? value.slice(0, 5) : fallback;

export const DEFAULT_CHECK_IN_TIME = '14:00';
export const DEFAULT_CHECK_OUT_TIME = '12:00';

/**
 * A Location's check-out time may not be later than its check-in time: otherwise the
 * guest leaving and the guest arriving on the same day overlap. Same rule as the database.
 */
export function stayTimesInOrder(checkInTime: string | undefined, checkOutTime: string | undefined): boolean {
  return validTime(checkOutTime, DEFAULT_CHECK_OUT_TIME) <= validTime(checkInTime, DEFAULT_CHECK_IN_TIME);
}

/**
 * Default stay for a new booking, as `datetime-local` values in the Location's time zone:
 * today at the Location's check-in time (or now, if that time has already passed) until
 * the next day at its check-out time.
 */
export function defaultStayWindow(
  location: { timezone?: string; defaultCheckInTime?: string; defaultCheckOutTime?: string } | undefined,
  now: Date = new Date(),
): { startDateTime: string; endDateTime: string } {
  const nowLocal = toDateTimeLocalValue(now, location?.timezone);
  const today = nowLocal.slice(0, 10);
  const checkIn = `${today}T${validTime(location?.defaultCheckInTime, DEFAULT_CHECK_IN_TIME)}`;
  const start = checkIn > nowLocal ? checkIn : nowLocal;

  const [y, m, d] = start.slice(0, 10).split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  const nextDay = `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
  return { startDateTime: start, endDateTime: `${nextDay}T${validTime(location?.defaultCheckOutTime, DEFAULT_CHECK_OUT_TIME)}` };
}
