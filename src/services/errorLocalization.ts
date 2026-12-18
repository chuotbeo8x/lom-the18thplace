import { getLocalizedStatus, vi } from '../locales/vi';
import { isStaleBuildError } from './appUpdate';

const ALREADY_VIETNAMESE = /[À-ỹĐđ]/;

const ERROR_MAPPINGS: Array<[RegExp, string]> = [
  // Database rules a person can run into while working. Order matters: the more
  // specific rule must come before the broad ones further down.
  [/authentication required|not authenticated/i, vi.messages.sessionExpired],
  [/idempotency_conflict/i, vi.messages.requestReplayConflict],
  [/space is not ready for check-?in/i, vi.messages.spaceNotReadyForCheckIn],
  [/checklist is incomplete/i, vi.messages.checklistIncomplete],
  [/must be checked out before turnover|turnover task remains blocked until checkout|blocked booking turnover task cannot be worked/i, vi.messages.turnoverNeedsCheckout],
  [/turnover cannot complete while a booked space is occupied/i, vi.messages.turnoverSpaceOccupied],
  [/must be confirmed before pre-arrival/i, vi.messages.preArrivalNeedsConfirmed],
  [/turnover task cannot be cancelled|pre-arrival task cannot be cancelled/i, vi.messages.bookingTaskLocked],
  [/space has an active maintenance block/i, vi.messages.spaceHasMaintenance],
  [/governed by an incomplete booking turnover task/i, vi.messages.spaceHasTurnover],
  [/cannot reassign spaces after arrival/i, vi.messages.spacesLockedAfterArrival],
  [/terminal task|cancelled task cannot be completed/i, vi.messages.taskClosed],
  [/terminal maintenance issue/i, vi.messages.issueClosed],
  [/reception may create guest-service tasks only|reception-created task/i, vi.messages.receptionTaskLimit],
  [/only owner can (grant|change)/i, vi.messages.ownerOnlyAccess],
  [/cannot deactivate your own account|staff_self_deactivate/i, vi.messages.selfDeactivate],
  [/stock location with remaining balance/i, vi.messages.stockLocationHasBalance],
  [/cannot change base_unit/i, vi.messages.baseUnitLocked],
  [/movement unit must match/i, vi.messages.movementUnitMismatch],
  [/inventory item is inactive|inventory item not available/i, vi.messages.inventoryItemInactive],
  [/transfer requires distinct source and destination/i, vi.messages.transferSameLocation],
  [/reason is required for adjustment/i, vi.messages.stockReasonRequired],
  [/disposed asset/i, vi.messages.assetDisposedLocked],
  [/invalid booking status transition|booking status must be changed through/i, vi.messages.statusChangeNotAllowed],
  [/assigned worker may|report-only role may not|not authorized/i, vi.messages.permissionDenied],
  [/^(booking|space|task|location|person|maintenance issue|checklist item|voucher|rate rule) not found$/i, vi.messages.recordNotFound],
  [/failed to fetch|networkerror|network request failed|load failed|fetch error|err_network/i, vi.messages.networkError],
  [/permission denied|not_authorized|staff_not_authorized|row-level security/i, vi.messages.permissionDenied],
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

// Text with a Latin letter but no Vietnamese letters is English or a raw code.
const LATIN_LETTER = /[a-z]/i;

const TECHNICAL_ERROR_PATTERN =
  /pgrst\d+|postgres|supabase|sqlstate|column ".*"|relation ".*"|constraint ".*"|unexpected token|syntax error|typeerror:|referenceerror:|failed with status \d+|invalid jwt|jwt expired|timeout|econnrefused|aborted/i;

// set_booking_status refuses a check-in with every reason joined by "; ", each
// starting "Check-in blocked:". Each reason is shown in Vietnamese, room names kept.
const CHECK_IN_BLOCKERS: Array<[RegExp, (match: RegExpMatchArray) => string]> = [
  [/^booking not found/, () => vi.checkInBlockers.bookingNotFound],
  [/^maintenance block bookings/, () => vi.checkInBlockers.maintenanceBlock],
  [/^location is not active/, () => vi.checkInBlockers.locationInactive],
  [/^booking must be confirmed/, () => vi.checkInBlockers.bookingNotConfirmed],
  [/^(booking )?reservation is (missing|no longer)/, () => vi.checkInBlockers.reservationInvalid],
  [/^space "(.*)" is not operationally active/, (m) => vi.checkInBlockers.spaceInactive(m[1])],
  [/^space "(.*)" is occupied/, (m) => vi.checkInBlockers.spaceOccupied(m[1])],
  [/^space "(.*)" housekeeping is (\w+)/, (m) => vi.checkInBlockers.spaceNotClean(m[1], getLocalizedStatus(m[2]))],
  [/^an active critical maintenance block/, () => vi.checkInBlockers.criticalMaintenance],
  [/^required pre-arrival preparation task is missing/, () => vi.checkInBlockers.preArrivalMissing],
  [/^pre-arrival preparation task is outside/, () => vi.checkInBlockers.preArrivalOtherLocation],
  [/^pre-arrival preparation task is incomplete/, () => vi.checkInBlockers.preArrivalIncomplete],
  [/^pre-arrival preparation checklist is incomplete/, () => vi.checkInBlockers.preArrivalChecklistIncomplete],
];

function localizeCheckInBlockers(message: string): string | null {
  if (!/check-in blocked:/i.test(message)) return null;
  const reasons = message
    .split(/;\s*/)
    .map((part) => part.replace(/^.*?check-in blocked:\s*/i, '').trim())
    .filter(Boolean)
    .map((reason) => {
      for (const [pattern, toVietnamese] of CHECK_IN_BLOCKERS) {
        const match = reason.match(pattern);
        if (match) return toVietnamese(match);
      }
      return null;
    })
    .filter((reason): reason is string => reason !== null);
  if (reasons.length === 0) return null;
  return [vi.checkInBlockers.prefix, ...reasons].join(' ');
}

/**
 * Translates raw Postgres/PostgREST/fetch error messages into clear Vietnamese.
 * Messages already in Vietnamese are kept. Anything still in English after the
 * known rules becomes the fallback, so staff never see an English message.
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

  // Before the Vietnamese check: a room name in Vietnamese must not let the
  // English reasons around it through.
  const checkIn = localizeCheckInBlockers(trimmed);
  if (checkIn) return checkIn;

  if (ALREADY_VIETNAMESE.test(trimmed)) {
    return trimmed;
  }

  if (isStaleBuildError(error) || isStaleBuildError(trimmed)) return vi.messages.appUpdated;

  for (const [pattern, localized] of ERROR_MAPPINGS) {
    if (pattern.test(trimmed)) return localized;
  }

  if (TECHNICAL_ERROR_PATTERN.test(trimmed) || LATIN_LETTER.test(trimmed)) {
    return fallback;
  }

  return trimmed;
}
