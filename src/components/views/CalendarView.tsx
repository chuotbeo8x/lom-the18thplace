import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { EmptyState } from '../common/EmptyState';
import { Modal } from '../common/Modal';
import { shortCode } from '../../services/displayCodes';
import { vi, formatCurrency, getLocalizedStatus } from '../../locales/vi';
import {
  formatOperationalDateTime,
  getCalendarBookingsForSpaceDate,
  getOperationalCalendarDate,
  getOperationalDateKey,
  maintenanceIssueCoversCalendarDate,
  toCalendarDateKey,
} from '../../services/operationalPresentation';
import {
  ChevronLeft,
  ChevronRight,
  Wrench,
  Calendar,
} from 'lucide-react';

export const CalendarView: React.FC = () => {
  const { bookings, spaces, locations, currentLocationId, maintenanceIssues, ensureBookingRange } = useApp();
  const calendarTimeZone = currentLocationId
    ? locations.find((location) => location.id === currentLocationId)?.timezone
    : undefined;

  const [startDate, setStartDate] = useState<Date>(() =>
    getOperationalCalendarDate(new Date(), calendarTimeZone)
  );

  useEffect(() => {
    setStartDate(getOperationalCalendarDate(new Date(), calendarTimeZone));
  }, [calendarTimeZone, currentLocationId]);

  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [rangeLoading, setRangeLoading] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);

  const scopeSpaces = currentLocationId
    ? spaces.filter((s) => s.locationId === currentLocationId)
    : spaces;

  const scopeBookings = currentLocationId
    ? bookings.filter((b) => b.locationId === currentLocationId)
    : bookings;

  const scopeIssues = currentLocationId
    ? maintenanceIssues.filter((i) => i.locationId === currentLocationId)
    : maintenanceIssues;

  // Resolve the selected record from the current authorized provider snapshot.
  // Realtime/canonical refreshes can replace or remove a Booking while this
  // read-only detail modal is open; the modal must never become a stale store.
  const selectedBooking = selectedBookingId
    ? scopeBookings.find((booking) => booking.id === selectedBookingId) ?? null
    : null;

  const selectedBookingLocation = selectedBooking
    ? locations.find((location) => location.id === selectedBooking.locationId)
    : undefined;
  const selectedHasFullRead = selectedBooking
    ? (((selectedBooking as typeof selectedBooking & { readAccess?: string }).readAccess ?? 'full') === 'full')
    : false;

  // Generate 10 civil-date columns from the selected Location's operational day.
  const days: Date[] = Array.from({ length: 10 }, (_, i) => {
    const d = new Date(startDate);
    d.setDate(d.getDate() + i);
    return d;
  });

  // Navigating outside the loaded booking window loads that period too.
  const visibleFrom = days[0].getTime();
  const visibleTo = days[days.length - 1].getTime();
  const loadCalendarRange = useCallback(async () => {
    if (!ensureBookingRange) return;
    // Pad by a day on each side so civil-date columns in any time zone are covered.
    const day = 24 * 60 * 60 * 1000;
    setRangeLoading(true);
    setRangeError(null);
    try {
      await ensureBookingRange(new Date(visibleFrom - day).toISOString(), new Date(visibleTo + 2 * day).toISOString());
    } catch (err) {
      setRangeError(err instanceof Error && err.message ? err.message : vi.screens.calendar.loiTaiLich);
    } finally {
      setRangeLoading(false);
    }
  }, [visibleFrom, visibleTo, ensureBookingRange]);

  useEffect(() => {
    void loadCalendarRange();
  }, [loadCalendarRange]);

  const moveDays = (offset: number) => {
    const next = new Date(startDate);
    next.setDate(next.getDate() + offset);
    setStartDate(next);
  };

  const todayCalendarKey = calendarTimeZone
    ? getOperationalDateKey(new Date(), calendarTimeZone)
    : toCalendarDateKey(new Date());

  const daysOfWeekVi = vi.daysOfWeek.short;

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
            <Calendar aria-hidden="true" className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{vi.calendar.title}</h1>
            <p className="text-xs text-slate-600 mt-0.5 break-words">
              {vi.calendar.subtitle}
            </p>
          </div>
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <button
            type="button"
            aria-label={vi.screens.calendar.lui7Ngay}
            onClick={() => moveDays(-7)}
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white p-2 text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
          >
            <ChevronLeft aria-hidden="true" className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setStartDate(getOperationalCalendarDate(new Date(), calendarTimeZone))}
            className="min-h-11 min-w-0 flex-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 sm:flex-none cursor-pointer"
          >
            {vi.calendar.today}
          </button>
          <button
            type="button"
            aria-label={vi.screens.calendar.tien7Ngay}
            onClick={() => moveDays(7)}
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white p-2 text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
          >
            <ChevronRight aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>
      </div>

      {rangeLoading && (
        <div role="status" className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-medium text-indigo-800">
          {vi.screens.calendar.dangTaiLich}
        </div>
      )}

      {rangeError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          <span>{rangeError}</span>
          <button
            type="button"
            onClick={() => void loadCalendarRange()}
            className="min-h-10 rounded-lg border border-rose-300 bg-white px-3 py-1 font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
          >
            {vi.screens.calendar.thuLaiTaiLich}
          </button>
        </div>
      )}

      {/* Colour legend: what each cell colour means. */}
      <ul aria-label={vi.screens.calendar.chuGiaiMau} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700 shadow-2xs">
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded-sm border border-dashed border-amber-300 bg-amber-50" />{vi.statuses.draft}</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded-sm border border-amber-300 bg-amber-100" />{vi.screens.calendar.daDatChuaNhanPhong}</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded-sm bg-indigo-600" />{vi.screens.calendar.khachDangO}</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded-sm border border-slate-300 bg-slate-100" />{vi.screens.calendar.hoanThanhHoacDaTra}</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded-sm border border-rose-300 bg-rose-100" />{vi.calendar.maintenanceBlock}</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded-sm border border-slate-200 bg-white" />{vi.screens.calendar.trong}</li>
      </ul>

      {/* Calendar Matrix Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        {scopeSpaces.length === 0 ? (
          <div className="p-4">
            <EmptyState compact title={vi.screens.calendar.khongCoKhongGianLich} />
          </div>
        ) : (
        <div className="overflow-x-auto overscroll-x-contain">
          <table className="min-w-[760px] w-full text-left border-collapse sm:min-w-[900px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold text-xs">
                <th className="sticky left-0 z-10 w-36 min-w-36 border-r border-slate-200 bg-slate-50 px-3 py-3 sm:w-60 sm:min-w-60 sm:px-4">
                  {vi.calendar.spacesLocations}
                </th>
                {days.map((day, idx) => {
                  const isToday = toCalendarDateKey(day) === todayCalendarKey;
                  return (
                    <th
                      key={idx}
                      className={`min-w-[80px] border-r border-slate-100 px-1.5 py-3 text-center text-xs sm:min-w-[100px] sm:px-2 ${
                        isToday ? 'bg-indigo-50/80 text-indigo-900 font-bold' : ''
                      }`}
                    >
                      <div>{daysOfWeekVi[day.getDay()]}</div>
                      <div className="text-xs font-bold tabular-nums text-slate-900 mt-0.5">
                        {day.getDate()}/{day.getMonth() + 1}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {scopeSpaces.map((space) => {
                const loc = locations.find((l) => l.id === space.locationId);

                return (
                  <tr key={space.id} className="hover:bg-slate-50/50">
                    {/* Space Info Sticky Column */}
                    <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-3 sm:px-4">
                      <div className="break-words font-bold text-xs text-slate-900">{space.name}</div>
                      <div className="mt-0.5 break-words text-xs text-slate-600">{loc?.name}</div>
                      <div className="flex flex-wrap items-center gap-1 mt-1">
                        <Badge status={space.operationalStatus} size="sm" />
                      </div>
                    </td>

                    {/* Day Cells */}
                    {days.map((day, dIdx) => {
                      const calendarDate = toCalendarDateKey(day);
                      const dayBookings = getCalendarBookingsForSpaceDate(
                        scopeBookings,
                        space.id,
                        calendarDate,
                        loc?.timezone
                      );

                      const criticalIssue = scopeIssues.find(
                        (i) =>
                          i.spaceId === space.id &&
                          i.severity === 'critical' &&
                          maintenanceIssueCoversCalendarDate(i, calendarDate, loc?.timezone)
                      );
                      const nonCriticalIssue = !criticalIssue
                        ? scopeIssues.find(
                            (i) =>
                              i.spaceId === space.id &&
                              i.severity !== 'critical' &&
                              maintenanceIssueCoversCalendarDate(i, calendarDate, loc?.timezone)
                          )
                        : undefined;
                      const isMaintenanceBlock = Boolean(criticalIssue) && space.operationalStatus === 'maintenance';
                      const overlayIssue = criticalIssue || nonCriticalIssue;

                      return (
                        <td
                          key={dIdx}
                          className="relative h-16 border-r border-slate-100 px-1 py-2 text-center align-top"
                        >
                          {dayBookings.length > 0 ? (
                            <div className="space-y-1">
                              {dayBookings.map((activeBooking) => {
                                const bookingStyle =
                                  activeBooking.type === 'maintenance_block'
                                    ? 'bg-rose-100 text-rose-900 border border-rose-300 hover:bg-rose-200'
                                    : activeBooking.bookingStatus === 'checked_in'
                                      ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                                      : activeBooking.bookingStatus === 'checked_out'
                                        ? 'bg-slate-100 text-slate-700 border border-slate-300 hover:bg-slate-200'
                                        : activeBooking.bookingStatus === 'draft' || activeBooking.bookingStatus === 'inquiry'
                                          ? 'bg-amber-50 text-amber-800 border border-dashed border-amber-300 hover:bg-amber-100'
                                          : 'bg-amber-100 text-amber-900 hover:bg-amber-200 border border-amber-300';
                                return (
                                  <button
                                    key={activeBooking.id}
                                    type="button"
                                    title={`${activeBooking.customer.name} · ${getLocalizedStatus(activeBooking.bookingStatus)}`}
                                    onClick={() => setSelectedBookingId(activeBooking.id)}
                                    className={`min-h-11 w-full min-w-0 rounded p-1.5 text-left text-xs font-semibold shadow-2xs transition-all ${bookingStyle}`}
                                  >
                                    <span className="line-clamp-2 break-words leading-tight">
                                      {activeBooking.type === 'maintenance_block'
                                        ? `${vi.screens.calendar.blockBaoTri}: ${activeBooking.customer.name}`
                                        : activeBooking.customer.name}
                                    </span>
                                    <span className="block truncate text-xs uppercase font-mono">
                                      #{shortCode(activeBooking.id)}
                                    </span>
                                  </button>
                                );
                              })}
                              {overlayIssue && (
                                <div
                                  title={overlayIssue.description}
                                  className={`rounded border px-1.5 py-0.5 text-left text-xs font-medium ${
                                    criticalIssue
                                      ? 'border-rose-300 bg-rose-50 text-rose-800'
                                      : 'border-amber-300 bg-amber-50 text-amber-800'
                                  }`}
                                >
                                  <span className="inline-flex items-center gap-1">
                                    <Wrench className="h-3 w-3 shrink-0" />
                                    {criticalIssue ? vi.screens.calendar.khoaBaoTri : vi.screens.calendar.suCoDangMo}
                                  </span>
                                </div>
                              )}
                            </div>
                          ) : isMaintenanceBlock && criticalIssue ? (
                            <div className="min-h-11 rounded bg-rose-100 border border-rose-300 p-1 text-left text-xs font-semibold text-rose-900">
                              <span className="flex items-center gap-1 font-bold">
                                <Wrench className="w-3 h-3 text-rose-700 shrink-0" />{vi.screens.calendar.khoaBaoTri}</span>
                              <span className="block break-words opacity-80">{criticalIssue.description}</span>
                            </div>
                          ) : nonCriticalIssue ? (
                            <div className="min-h-11 rounded border border-amber-300 bg-amber-50 p-1 text-left text-xs font-medium text-amber-900">
                              <span className="flex items-center gap-1 font-semibold">
                                <Wrench className="w-3 h-3 text-amber-700 shrink-0" />{vi.screens.calendar.suCoDangMo}</span>
                              <span className="block break-words opacity-80 line-clamp-2">{nonCriticalIssue.description}</span>
                            </div>
                          ) : space.operationalStatus === 'unavailable' ? (
                            <div className="min-h-11 rounded border border-slate-300 bg-slate-100 p-1 text-left text-xs font-medium text-slate-600">
                              {vi.statuses.unavailable}
                            </div>
                          ) : (
                            <span className="sr-only">{vi.screens.calendar.trong}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
      </div>

      {/* Booking Detail Modal */}
      {selectedBooking && (
        <Modal
          isOpen={true}
          onClose={() => setSelectedBookingId(null)}
          title={vi.screens.calendar.datPhong(shortCode(selectedBooking.id), selectedBooking.customer.name)}
          subtitle={vi.screens.calendar.chiTietDatPhongKiem}
        >
          <div className="space-y-4 text-xs text-slate-700">
            <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 min-[430px]:grid-cols-2">
              <div className="min-w-0">
                <span className="font-semibold text-slate-600 block">{vi.screens.calendar.thoiGianNhanPhong}</span>
                <span className="font-bold tabular-nums text-slate-900 break-words">
                  {formatOperationalDateTime(selectedBooking.startDateTime, selectedBookingLocation?.timezone)}
                </span>
              </div>
              <div className="min-w-0">
                <span className="font-semibold text-slate-600 block">{vi.screens.calendar.thoiGianTraPhong}</span>
                <span className="font-bold tabular-nums text-slate-900 break-words">
                  {formatOperationalDateTime(selectedBooking.endDateTime, selectedBookingLocation?.timezone)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-600">{vi.screens.calendar.trangThaiDatPhong}</span>
              <Badge status={selectedBooking.bookingStatus} />
              {selectedHasFullRead && (
                <>
                  <span className="font-semibold text-slate-600 sm:ml-2">{vi.screens.calendar.thanhToan}</span>
                  <Badge status={selectedBooking.paymentStatus} />
                </>
              )}
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-1 break-words">
              {selectedHasFullRead && (
                <>
                  <p>
                    <strong className="text-slate-900">{vi.screens.calendar.emailLienHe}</strong> {selectedBooking.customer.email}
                  </p>
                  <p>
                    <strong className="text-slate-900">{vi.screens.calendar.soDienThoai}</strong> {selectedBooking.customer.phone}
                  </p>
                </>
              )}
              <p className="tabular-nums">
                <strong className="text-slate-900">{vi.screens.calendar.soKhach}</strong> {selectedBooking.guestCount}
              </p>
              {selectedHasFullRead && (
                <p className="tabular-nums">
                  <strong className="text-slate-900">{vi.screens.calendar.tongGiaTien}</strong>{' '}
                  {formatCurrency(selectedBooking.pricing.totalAmount, selectedBooking.pricing.currency)}
                </p>
              )}
              {selectedHasFullRead && selectedBooking.notes && (
                <p className="p-2 bg-amber-50 rounded border border-amber-200 text-amber-900 mt-2">
                  <strong>{vi.screens.calendar.ghiChu}</strong> {selectedBooking.notes}
                </p>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedBookingId(null)}
                className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 sm:w-auto cursor-pointer"
              >
                {vi.common.close}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};