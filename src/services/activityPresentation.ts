import { getLocalizedStatus, vi } from '../locales/vi';
import type { ActivityLog } from '../types';

const VIETNAMESE = /[À-ỹĐđ]/;

function paymentTypeLabel(type: string): string {
  if (type === 'deposit') return vi.screens.bookings.thuTienCoc;
  if (type === 'refund') return vi.screens.bookings.hoanTien;
  if (type === 'adjustment') return vi.screens.bookings.dieuChinhCongNo;
  return vi.screens.bookings.thuTienThanhToan;
}

// English lines written by the database (or by older app versions) and the
// Vietnamese line that says the same thing. Names and codes are kept as typed.
const ENGLISH_LINES: Array<[RegExp, (match: RegExpMatchArray) => string]> = [
  [/^Changed maintenance status to (\w+)$/, (m) => vi.activityText.issueStatusChanged(getLocalizedStatus(m[1]))],
  [/^Updated space housekeeping status to (\w+)$/, (m) => vi.activityText.housekeepingChanged(getLocalizedStatus(m[1]))],
  [/^Recorded booking payment \((\w+)\)$/, (m) => vi.activityText.paymentRecorded(paymentTypeLabel(m[1]))],
  [/^Asset registered: (.+)$/, (m) => vi.activityText.assetCreated(m[1])],
  [/^Asset updated: (.+)$/, (m) => vi.activityText.assetUpdated(m[1])],
  [/^Saved space rate rule (.+)$/, (m) => vi.activityText.rateRuleSaved(m[1])],
  [/^Deleted space rate rule (.+)$/, (m) => vi.activityText.rateRuleDeleted(m[1])],
  [/^Saved booking voucher (.+)$/, (m) => vi.activityText.voucherSaved(m[1])],
  [/^Deleted booking voucher (.+)$/, (m) => vi.activityText.voucherDeleted(m[1])],
  [/^Created location (.+)$/, (m) => vi.activityText.locationCreated(m[1])],
  [/^Updated location details for (.+)$/, (m) => vi.activityText.locationUpdated(m[1])],
  [/^Added space (.+)$/, (m) => vi.activityText.spaceCreated(m[1])],
  [/^Updated space (.+)$/, (m) => vi.activityText.spaceUpdated(m[1])],
  [/^Public booking created/, () => vi.activityText.publicBookingCreated],
  [/^Booking created with reserved spaces$/, () => vi.activityText.bookingCreated],
  [/^Deactivated staff account and revoked access$/, () => vi.activityText.staffDeactivated],
  [/^Updated online booking availability and weekend days$/, () => vi.activityText.bookingSettingsUpdated],
  [/^Updated space pricing and online booking settings$/, () => vi.activityText.spacePricingUpdated],
];

/** The activity line to show staff, always in Vietnamese. */
export function presentActivityDescription(log: Pick<ActivityLog, 'action' | 'description'>): string {
  const text = (log.description ?? '').trim();
  // Patterns first: a Vietnamese name inside an English line must not let it through.
  for (const [pattern, toVietnamese] of ENGLISH_LINES) {
    const match = text.match(pattern);
    if (match) return toVietnamese(match);
  }
  if (text && VIETNAMESE.test(text)) return text;
  // Any other English line ("Task updated", "Booking status changed"...) says no
  // more than the action itself, so show the action in Vietnamese.
  return vi.activityActions[log.action] ?? vi.activityText.otherAction;
}
