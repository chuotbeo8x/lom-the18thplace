import type { Booking, MaintenanceIssue, Task } from '../types';

type DateInput = string | Date | null | undefined;

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

const TERMINAL_TASK_STATUSES = new Set<Task['status']>(['completed', 'cancelled']);
const ARRIVAL_STATUSES = new Set<Booking['bookingStatus']>(['pending', 'confirmed']);

const pad = (value: number) => String(value).padStart(2, '0');

function asDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function browserParts(date: Date): ZonedParts {
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
    second: date.getSeconds(),
  };
}

function zonedParts(value: DateInput, timeZone?: string): ZonedParts | null {
  const date = asDate(value);
  if (!date) return null;
  if (!timeZone) return browserParts(date);

  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
    return {
      year: get('year'),
      month: get('month'),
      day: get('day'),
      hour: get('hour'),
      minute: get('minute'),
      second: get('second'),
    };
  } catch {
    return browserParts(date);
  }
}

function dateKey(parts: ZonedParts): string {
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function getOperationalDateKey(value: DateInput, timeZone?: string): string | null {
  const parts = zonedParts(value, timeZone);
  return parts ? dateKey(parts) : null;
}

export function toCalendarDateKey(date: Date): string {
  return dateKey(browserParts(date));
}

export function getOperationalCalendarDate(value: DateInput, timeZone?: string): Date {
  const parts = zonedParts(value, timeZone);
  if (!parts) return new Date(Number.NaN);

  // Calendar columns are civil dates, not instants. Materialize the canonical
  // Location-local Y/M/D at browser-local noon so subsequent setDate/getDate
  // operations preserve that date key without a UTC round-trip.
  return new Date(parts.year, parts.month - 1, parts.day, 12, 0, 0, 0);
}

export function formatOperationalDate(value: DateInput, timeZone?: string): string {
  const parts = zonedParts(value, timeZone);
  return parts ? `${pad(parts.day)}/${pad(parts.month)}/${parts.year}` : String(value ?? '');
}

export function formatOperationalDateTime(value: DateInput, timeZone?: string): string {
  const parts = zonedParts(value, timeZone);
  return parts
    ? `${pad(parts.hour)}:${pad(parts.minute)} ${pad(parts.day)}/${pad(parts.month)}/${parts.year}`
    : String(value ?? '');
}

export function formatOperationalTime(value: DateInput, timeZone?: string): string {
  const parts = zonedParts(value, timeZone);
  return parts ? `${pad(parts.hour)}:${pad(parts.minute)}` : String(value ?? '');
}

export function toDateTimeLocalValue(value: DateInput, timeZone?: string): string {
  const parts = zonedParts(value, timeZone);
  return parts
    ? `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`
    : '';
}

function timeZoneOffsetMs(date: Date, timeZone: string): number {
  const parts = zonedParts(date, timeZone);
  if (!parts) return 0;
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - date.getTime();
}

export function dateTimeLocalToISOString(value: string, timeZone?: string): string {
  if (!timeZone) return new Date(value).toISOString();
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match) return new Date(value).toISOString();

  const [, year, month, day, hour, minute, second = '0'] = match;
  const localAsUtc = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
  let offset = timeZoneOffsetMs(new Date(localAsUtc), timeZone);
  let instant = localAsUtc - offset;
  const correctedOffset = timeZoneOffsetMs(new Date(instant), timeZone);
  if (correctedOffset !== offset) {
    offset = correctedOffset;
    instant = localAsUtc - offset;
  }
  return new Date(instant).toISOString();
}

export function isBookingArrivalForOperationalDay(
  booking: Booking,
  reference: DateInput,
  timeZone?: string
): boolean {
  if (booking.type === 'internal' || booking.type === 'maintenance_block') return false;
  if (!ARRIVAL_STATUSES.has(booking.bookingStatus)) return false;
  const bookingDay = getOperationalDateKey(booking.startDateTime, timeZone);
  const referenceDay = getOperationalDateKey(reference, timeZone);
  return Boolean(bookingDay && referenceDay && bookingDay === referenceDay);
}

export function isBookingDepartureForOperationalDay(
  booking: Booking,
  reference: DateInput,
  timeZone?: string
): boolean {
  if (booking.type === 'internal' || booking.type === 'maintenance_block') return false;
  if (booking.bookingStatus !== 'checked_in') return false;
  const bookingDay = getOperationalDateKey(booking.endDateTime, timeZone);
  const referenceDay = getOperationalDateKey(reference, timeZone);
  return Boolean(bookingDay && referenceDay && bookingDay === referenceDay);
}

export function isTaskOverdue(task: Task, reference: DateInput = new Date()): boolean {
  if (TERMINAL_TASK_STATUSES.has(task.status)) return false;
  const due = asDate(task.dueAt);
  const now = asDate(reference);
  return Boolean(due && now && due.getTime() < now.getTime());
}

export function isTaskDueByOperationalDay(
  task: Task,
  reference: DateInput,
  timeZone?: string
): boolean {
  if (TERMINAL_TASK_STATUSES.has(task.status)) return false;
  const dueDay = getOperationalDateKey(task.dueAt, timeZone);
  const referenceDay = getOperationalDateKey(reference, timeZone);
  return Boolean(dueDay && referenceDay && dueDay <= referenceDay);
}

export function isOpenMaintenanceIssue(issue: MaintenanceIssue): boolean {
  return issue.status !== 'resolved' && issue.status !== 'closed';
}

export function maintenanceIssueCoversCalendarDate(
  issue: MaintenanceIssue,
  calendarDate: string,
  timeZone?: string
): boolean {
  if (!isOpenMaintenanceIssue(issue)) return false;
  const reportedDay = getOperationalDateKey(issue.reportedAt, timeZone);
  return Boolean(reportedDay && calendarDate >= reportedDay);
}

export function bookingCoversCalendarDate(
  booking: Booking,
  calendarDate: string,
  timeZone?: string
): boolean {
  if (booking.bookingStatus === 'cancelled' || booking.bookingStatus === 'no_show') return false;
  const start = zonedParts(booking.startDateTime, timeZone);
  const end = zonedParts(booking.endDateTime, timeZone);
  if (!start || !end) return false;

  const startDay = dateKey(start);
  const endDay = dateKey(end);
  if (calendarDate < startDay || calendarDate > endDay) return false;
  if (calendarDate < endDay) return true;

  // Canonical reservations are tstzrange(..., '[)'), so an end exactly at
  // local midnight does not occupy the checkout date.
  return end.hour !== 0 || end.minute !== 0 || end.second !== 0;
}

export function getCalendarBookingsForSpaceDate(
  bookings: Booking[],
  spaceId: string,
  calendarDate: string,
  timeZone?: string
): Booking[] {
  return bookings
    .filter(
      (booking) =>
        booking.spaceIds.includes(spaceId) &&
        bookingCoversCalendarDate(booking, calendarDate, timeZone)
    )
    .sort(
      (left, right) =>
        (asDate(left.startDateTime)?.getTime() ?? 0) -
        (asDate(right.startDateTime)?.getTime() ?? 0)
    );
}
