import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { Modal } from '../common/Modal';
import { vi, formatCurrency, formatDateTime } from '../../locales/vi';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Layers,
  Wrench,
  User,
  Clock,
} from 'lucide-react';
import { Booking, MaintenanceIssue } from '../../types';

export const CalendarView: React.FC = () => {
  const { bookings, spaces, locations, currentLocationId, maintenanceIssues } = useApp();

  const [startDate, setStartDate] = useState<Date>(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });

  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);

  const scopeSpaces = currentLocationId
    ? spaces.filter((s) => s.locationId === currentLocationId)
    : spaces;

  const scopeBookings = currentLocationId
    ? bookings.filter((b) => b.locationId === currentLocationId)
    : bookings;

  const scopeIssues = currentLocationId
    ? maintenanceIssues.filter((i) => i.locationId === currentLocationId)
    : maintenanceIssues;

  // Generate 10 days array from startDate
  const days: Date[] = Array.from({ length: 10 }, (_, i) => {
    const d = new Date(startDate);
    d.setDate(d.getDate() + i);
    return d;
  });

  const moveDays = (offset: number) => {
    const next = new Date(startDate);
    next.setDate(next.getDate() + offset);
    setStartDate(next);
  };

  const isSameDay = (d1: Date, d2: Date) => {
    return (
      d1.getFullYear() === d2.getFullYear() &&
      d1.getMonth() === d2.getMonth() &&
      d1.getDate() === d2.getDate()
    );
  };

  const daysOfWeekVi = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{vi.calendar.title}</h1>
          <p className="text-xs text-slate-500 mt-1">
            Ma trận trực quan quản lý lịch đặt phòng, thời gian nhận phòng và lịch bảo trì
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => moveDays(-7)}
            className="p-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-slate-700 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              const d = new Date();
              d.setHours(0, 0, 0, 0);
              setStartDate(d);
            }}
            className="px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-xs font-semibold border border-indigo-100 transition-colors"
          >
            Hôm nay
          </button>
          <button
            onClick={() => moveDays(7)}
            className="p-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-slate-700 transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Calendar Matrix Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[900px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold text-xs">
                <th className="py-3 px-4 w-60 border-r border-slate-200 sticky left-0 bg-slate-50 z-10">
                  Không gian & Địa điểm
                </th>
                {days.map((day, idx) => {
                  const isToday = isSameDay(day, new Date());
                  return (
                    <th
                      key={idx}
                      className={`py-3 px-2 text-center border-r border-slate-100 text-[11px] min-w-[100px] ${
                        isToday ? 'bg-indigo-50/80 text-indigo-900 font-bold' : ''
                      }`}
                    >
                      <div>{daysOfWeekVi[day.getDay()]}</div>
                      <div className="text-xs font-bold text-slate-900 mt-0.5">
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
                    <td className="py-3 px-4 border-r border-slate-200 sticky left-0 bg-white z-10">
                      <div className="font-bold text-xs text-slate-900">{space.name}</div>
                      <div className="text-[10px] text-slate-400 truncate">{loc?.name}</div>
                      <div className="flex items-center gap-1 mt-1">
                        <Badge status={space.operationalStatus} size="sm" />
                      </div>
                    </td>

                    {/* Day Cells */}
                    {days.map((day, dIdx) => {
                      const dayStart = new Date(day);
                      dayStart.setHours(0, 0, 0, 0);
                      const dayEnd = new Date(day);
                      dayEnd.setHours(23, 59, 59, 999);

                      // Find booking that covers this space on this day
                      const activeBooking = scopeBookings.find((b) => {
                        if (!b.spaceIds.includes(space.id)) return false;
                        if (b.bookingStatus === 'cancelled') return false;
                        const bStart = new Date(b.startDateTime).getTime();
                        const bEnd = new Date(b.endDateTime).getTime();
                        return bStart <= dayEnd.getTime() && bEnd >= dayStart.getTime();
                      });

                      // Find maintenance issue covering this space
                      const activeIssue = scopeIssues.find(
                        (i) => i.spaceId === space.id && i.status !== 'closed' && i.status !== 'resolved'
                      );

                      return (
                        <td
                          key={dIdx}
                          className="py-2 px-1 border-r border-slate-100 text-center align-top relative h-16"
                        >
                          {activeBooking ? (
                            <div
                              onClick={() => setSelectedBooking(activeBooking)}
                              className={`p-1.5 rounded text-[11px] font-semibold text-left cursor-pointer transition-all shadow-2xs ${
                                activeBooking.bookingStatus === 'checked_in'
                                  ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                                  : 'bg-amber-100 text-amber-900 hover:bg-amber-200 border border-amber-300'
                              }`}
                            >
                              <span className="block truncate leading-tight">
                                {activeBooking.customer.name}
                              </span>
                              <span className="block text-[9px] opacity-80 uppercase font-mono">
                                #{activeBooking.id}
                              </span>
                            </div>
                          ) : activeIssue && space.operationalStatus === 'maintenance' ? (
                            <div className="p-1 rounded bg-rose-100 border border-rose-300 text-rose-900 text-[10px] font-semibold text-left">
                              <span className="flex items-center gap-1 font-bold">
                                <Wrench className="w-3 h-3 text-rose-700 shrink-0" /> Khóa bảo trì
                              </span>
                              <span className="block truncate opacity-80">{activeIssue.description}</span>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-300 font-mono select-none hover:text-slate-500">
                              Trống
                            </span>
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
      </div>

      {/* Booking Detail Modal */}
      {selectedBooking && (
        <Modal
          isOpen={true}
          onClose={() => setSelectedBooking(null)}
          title={`Đặt phòng #${selectedBooking.id}: ${selectedBooking.customer.name}`}
          subtitle="Chi tiết đặt phòng & kiểm soát trạng thái"
        >
          <div className="space-y-4 text-xs text-slate-700">
            <div className="grid grid-cols-2 gap-2 p-3 bg-slate-50 rounded-lg border border-slate-200">
              <div>
                <span className="font-semibold text-slate-500 block">Thời gian nhận phòng</span>
                <span className="font-bold text-slate-900">
                  {formatDateTime(selectedBooking.startDateTime)}
                </span>
              </div>
              <div>
                <span className="font-semibold text-slate-500 block">Thời gian trả phòng</span>
                <span className="font-bold text-slate-900">
                  {formatDateTime(selectedBooking.endDateTime)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-500">Trạng thái đặt phòng:</span>
              <Badge status={selectedBooking.bookingStatus} />
              <span className="font-semibold text-slate-500 ml-4">Thanh toán:</span>
              <Badge status={selectedBooking.paymentStatus} />
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-1">
              <p>
                <strong className="text-slate-900">Email liên hệ:</strong> {selectedBooking.customer.email}
              </p>
              <p>
                <strong className="text-slate-900">Số điện thoại:</strong> {selectedBooking.customer.phone}
              </p>
              <p>
                <strong className="text-slate-900">Số khách:</strong> {selectedBooking.guestCount}
              </p>
              <p>
                <strong className="text-slate-900">Tổng giá tiền:</strong> {formatCurrency(selectedBooking.pricing.totalAmount)}
              </p>
              {selectedBooking.notes && (
                <p className="p-2 bg-amber-50 rounded border border-amber-200 text-amber-900 mt-2">
                  <strong>Ghi chú:</strong> {selectedBooking.notes}
                </p>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                onClick={() => setSelectedBooking(null)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold"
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

