import { vi } from '../locales/vi';

const ALREADY_VIETNAMESE = /[À-ỹĐđ]/;

const ERROR_MAPPINGS: Array<[RegExp, string]> = [
  [/failed to fetch|networkerror|network request failed|load failed|fetch error|err_network/i, vi.messages.networkError],
  [/not authorized|permission denied|not_authorized|staff_not_authorized|row-level security/i, vi.messages.permissionDenied],
  [/password change required/i, vi.messages.passwordChangeRequired],
  [/locations_check_out_not_after_check_in/i, vi.messages.stayTimesReversed],
  [/invalid booking interval|check-?out.*after check-?in/i, vi.messages.bookingIntervalInvalid],
  [/overlap|exclusion|space_reservations.*excl|conflict|xung đột/i, vi.messages.bookingConflict],
  [/closed booking|financial fields are locked|cannot modify stay dates/i, vi.messages.bookingClosedLocked],
  [/discount cannot exceed/i, vi.messages.bookingDiscountLimit],
  [/deposit cannot exceed/i, vi.messages.bookingDepositLimit],
  [/refund exceeds/i, vi.messages.refundExceedsPaid],
  [/insufficient stock/i, vi.messages.insufficientStock],
  [/duplicate key|already exists|already belongs|pending invitation exists/i, vi.messages.duplicateRecord],
  [/location is not active/i, vi.messages.locationInactive],
  [/space is unavailable|cannot mark an occupied space/i, vi.messages.spaceUnavailable],
  [/last active owner|staff_last_owner/i, vi.messages.lastOwnerLocked],
  [/voucher_invalid/i, vi.messages.voucherInvalid],
  [/voucher_expired/i, vi.messages.voucherExpired],
  [/voucher_exhausted/i, vi.messages.voucherExhausted],
  [/voucher_min_nights/i, vi.messages.voucherMinNights],
  [/voucher_min_subtotal/i, vi.messages.voucherMinSubtotal],
  [/voucher_not_allowed_on_holiday/i, vi.messages.voucherNotAllowedOnHoliday],
  [/voucher_not_stackable/i, vi.messages.voucherNotStackable],
  [/voucher_space_mismatch/i, vi.messages.voucherSpaceMismatch],
  [/invalid voucher code/i, vi.messages.voucherCodeInvalid],
  [/included_guests must be between/i, vi.messages.includedGuestsInvalid],
  [/guest_count_exceeds_capacity/i, vi.messages.guestCountExceedsCapacity],
  [/mixed_currency_spaces/i, vi.messages.mixedCurrencySpaces],
  [/space_not_bookable/i, vi.messages.spaceNotBookable],
  [/invalid date range/i, vi.messages.invalidDateRange],
  [/invalid weekend_days/i, vi.messages.invalidWeekendDays],
  [/violates check constraint|invalid input syntax|must be positive|is required/i, vi.messages.invalidInputData],
];

const TECHNICAL_ERROR_PATTERN =
  /pgrst\d+|postgres|supabase|sqlstate|column ".*"|relation ".*"|constraint ".*"|unexpected token|syntax error|typeerror:|referenceerror:|failed with status \d+|invalid jwt|jwt expired|timeout|econnrefused|aborted/i;

/**
 * Translates raw Postgres/PostgREST/fetch error messages into clear Vietnamese
 * while preserving messages that are already localized in Vietnamese or safe domain labels.
 */
export function localizeAppError(error: unknown, fallback = vi.messages.operationFailed): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : String((error as { message?: string } | null | undefined)?.message || '');

  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  if (ALREADY_VIETNAMESE.test(trimmed)) {
    return trimmed;
  }

  for (const [pattern, localized] of ERROR_MAPPINGS) {
    if (pattern.test(trimmed)) return localized;
  }

  if (TECHNICAL_ERROR_PATTERN.test(trimmed)) {
    return fallback;
  }

  return trimmed;
}
