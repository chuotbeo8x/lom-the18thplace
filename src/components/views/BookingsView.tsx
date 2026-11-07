import { useMutation } from '../../hooks/useMutation';
import { hasCapabilityWithLocation, hasCapability } from '../../services/permissionService';
import {
  dateTimeLocalToISOString,
  formatOperationalDate,
} from '../../services/operationalPresentation';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { Modal } from '../common/Modal';
import { Notice, type NoticeMessage } from '../common/Notice';
import { matchesRecordCode, shortCode } from '../../services/displayCodes';
import { defaultStayWindow } from '../../services/bookingDefaults';
import { HistoryFooter } from '../common/HistoryFooter';
import { vi, formatCurrency, getLocalizedStatus } from '../../locales/vi';
import {
  Plus,
  Search,
  ShieldAlert,
  BookOpen,
} from 'lucide-react';
import {
  Booking,
  BookingStatus,
  BookingType,
  PaymentStatus,
} from '../../types';

type ReadScopedBooking = Booking & { readAccess?: 'full' | 'operations' | 'security' };

export const BookingsView: React.FC = () => {
  const { organization, currentUser,
    bookings,
    spaces,
    locations,
    currentLocationId,
    createBooking,
    updateBookingStatus,
    bookingRange,
    ensureBookingRange,
  } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();

  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterPayment, setFilterPayment] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);

  const canReadBookingSensitive = hasCapability(currentUser, 'manageBookings');

  // Form State
  const [formData, setFormData] = useState({
    locationId: currentLocationId || (locations[0]?.id || ''),
    spaceIds: [] as string[],
    customerName: '',
    customerEmail: '',
    customerPhone: '',
    customerIdent: '',
    guestCount: 2,
    ...defaultStayWindow(locations.find((location) => location.id === (currentLocationId || locations[0]?.id))),
    type: 'overnight' as BookingType,
    source: 'Truc tiep',
    bookingStatus: 'pending' as BookingStatus,
    paymentStatus: 'unpaid' as PaymentStatus,
    baseAmount: 0,
    cleaningFee: 0,
    notes: '',
    specialRequests: '',
  });

  const scopeBookings = currentLocationId
    ? bookings.filter((b) => b.locationId === currentLocationId)
    : bookings;

  const filteredBookings = scopeBookings.filter((bk) => {
    const matchesSearch =
      bk.customer.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      matchesRecordCode(bk.id, searchQuery) ||
      (canReadBookingSensitive && bk.customer.email.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesStatus = filterStatus === 'all' || bk.bookingStatus === filterStatus;
    const matchesPayment = !canReadBookingSensitive || filterPayment === 'all' || bk.paymentStatus === filterPayment;

    return matchesSearch && matchesStatus && matchesPayment;
  });

  const availableSpaces = spaces.filter((s) => s.locationId === formData.locationId);

  const handleOpenCreateModal = () => {
    setConflictError(null);
    const locId = currentLocationId || (locations[0]?.id || '');
    const defaultSpace = spaces.find((s) => s.locationId === locId);
    setFormData({
      locationId: locId,
      spaceIds: defaultSpace ? [defaultSpace.id] : [],
      customerName: '',
      customerEmail: '',
      customerPhone: '',
      customerIdent: '',
      guestCount: 2,
      ...defaultStayWindow(locations.find((location) => location.id === locId)),
      type: 'overnight',
      source: 'Truc tiep',
      bookingStatus: 'pending',
      paymentStatus: 'unpaid',
      baseAmount: 0,
      cleaningFee: 0,
      notes: '',
      specialRequests: '',
    });
    setIsModalOpen(true);
  };

  const handleSpaceToggle = (spaceId: string) => {
    setFormData((prev) => {
      if (prev.spaceIds.includes(spaceId)) {
        return { ...prev, spaceIds: prev.spaceIds.filter((id) => id !== spaceId) };
      } else {
        return { ...prev, spaceIds: [...prev.spaceIds, spaceId] };
      }
    });
  };

  const handleSubmit = (e: React.FormEvent) => runMutation(async () => {
    e.preventDefault();
    setConflictError(null);

    if (formData.spaceIds.length === 0) {
      setConflictError(vi.screens.bookings.vuiLongGanItNhat);
      return;
    }

    const totalAmount = Number(formData.baseAmount) + Number(formData.cleaningFee || 0);
    const locationTimeZone = locations.find((location) => location.id === formData.locationId)?.timezone;

    const result = await createBooking({
      organizationId: organization.id,
      locationId: formData.locationId,
      spaceIds: formData.spaceIds,
      customer: {
        name: formData.customerName,
        email: formData.customerEmail,
        phone: formData.customerPhone,
        identification: formData.customerIdent,
      },
      guestCount: formData.guestCount,
      startDateTime: dateTimeLocalToISOString(formData.startDateTime, locationTimeZone),
      endDateTime: dateTimeLocalToISOString(formData.endDateTime, locationTimeZone),
      type: formData.type,
      source: formData.source,
      bookingStatus: formData.bookingStatus,
      paymentStatus: formData.paymentStatus,
      pricing: {
        baseAmount: Number(formData.baseAmount),
        cleaningFee: Number(formData.cleaningFee),
        totalAmount,
        currency: 'VND',
      },
      notes: formData.notes,
      specialRequests: formData.specialRequests,
      createdBy: currentUser.id,
    });

    if (!result.success) {
      setConflictError(result.error || vi.screens.bookings.taoDatChoThatBai);
    } else {
      setIsModalOpen(false);
    }
  });

  const handleStatusChange = (bookingId: string, status: BookingStatus) => runMutation(async () => {
    setNotice(null);
    const res = await updateBookingStatus(bookingId, status);
    if (!res.success) {
      setNotice({ tone: 'error', text: vi.screens.bookings.khongTheCapNhatTrang(res.error) });
    } else if (res.warnings && res.warnings.length > 0) {
      setNotice({ tone: 'warning', text: vi.screens.bookings.luuY(res.warnings.join('; ')) });
    } else {
      setNotice({ tone: 'success', text: vi.screens.bookings.daChuyenSang(getLocalizedStatus(status)) });
    }
  });

  const bookingActions = (bk: Booking) => {
    const blocked = mutationPending || !hasCapabilityWithLocation(currentUser, 'manageBookings', bk.locationId);
    return (
      <>
        {bk.bookingStatus === 'pending' && (
          <button disabled={blocked} onClick={() => handleStatusChange(bk.id, 'confirmed')} className="min-h-10 rounded-md px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">{vi.common.confirm}</button>
        )}
        {bk.bookingStatus === 'confirmed' && (
          <button
            disabled={blocked} onClick={() => handleStatusChange(bk.id, 'checked_in')}
            className="min-h-10 rounded-md bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            {vi.today.checkInAction}
          </button>
        )}
        {bk.bookingStatus === 'checked_in' && (
          <button
            disabled={blocked} onClick={() => handleStatusChange(bk.id, 'checked_out')}
            className="min-h-10 rounded-md bg-amber-700 px-3 text-xs font-semibold text-white hover:bg-amber-800"
          >
            {vi.today.checkOutAction}
          </button>
        )}
        {['draft','inquiry','pending','confirmed'].includes(bk.bookingStatus) && (
          <button
            disabled={blocked} onClick={() => handleStatusChange(bk.id, 'cancelled')}
            className="min-h-10 rounded-md bg-slate-100 px-3 text-xs text-rose-700 hover:bg-rose-100"
          >{vi.screens.bookings.huy}</button>
        )}
            </>
    );
  };

  const fieldClass = 'min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500';

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
      <Notice notice={notice} onDismiss={() => setNotice(null)} />
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-700 flex items-center justify-center shrink-0 font-bold">
            <BookOpen className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{vi.bookings.title}</h1>
            <p className="text-xs text-slate-500 mt-0.5 break-words">
              {vi.bookings.subtitle} ({filteredBookings.length}{vi.screens.bookings.donDat}</p>
          </div>
        </div>
        <button
          disabled={mutationPending || !(locations.some(l => hasCapabilityWithLocation(currentUser, 'manageBookings', l.id)))} onClick={handleOpenCreateModal}
          className="flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 sm:w-auto"
        >
          <Plus className="w-4 h-4" /> {vi.bookings.newBooking}
        </button>
      </div>

      {/* Filter Bar */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3 top-3.5 text-slate-500" />
            <input aria-label={vi.bookings.searchPlaceholder}
              type="text"
              placeholder={vi.bookings.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid w-full grid-cols-1 gap-2 min-[430px]:grid-cols-2 sm:w-auto">
            <select
              aria-label={vi.screens.bookings.locTheoTrangThai}
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">{vi.filters.allBookingStatuses}</option>
              <option value="confirmed">{vi.statuses.confirmed}</option>
              <option value="checked_in">{vi.statuses.checked_in}</option>
              <option value="checked_out">{vi.statuses.checked_out}</option>
              <option value="pending">{vi.statuses.pending}</option>
              <option value="cancelled">{vi.statuses.cancelled}</option>
            </select>

            {canReadBookingSensitive && (
              <select
                aria-label={vi.screens.bookings.locTheoThanhToan}
                value={filterPayment}
                onChange={(e) => setFilterPayment(e.target.value)}
                className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500"
              >
                <option value="all">{vi.filters.allPaymentStatuses}</option>
                <option value="paid">{vi.statuses.fully_paid}</option>
                <option value="unpaid">{vi.statuses.unpaid}</option>
                <option value="partial">{vi.statuses.deposit_paid}</option>
              </select>
            )}
          </div>
        </div>
      </div>

      {/* Booking List Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        {/* Phones: one card per booking, so status, payment and the main action stay on screen. */}
        <ul className="divide-y divide-slate-100 md:hidden" aria-label={vi.bookings.title}>
          {filteredBookings.length === 0 ? (
            <li className="py-8 text-center text-xs text-slate-500">{vi.empty.noBookings}</li>
          ) : filteredBookings.map((bk) => {
            const loc = locations.find((l) => l.id === bk.locationId);
            const spaceNames = spaces.filter((s) => bk.spaceIds.includes(s.id)).map((s) => s.name).join(', ') || vi.screens.bookings.chuaGanKhongGian;
            const hasFullRead = ((bk as ReadScopedBooking).readAccess ?? 'full') === 'full';
            return (
              <li key={bk.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="break-words text-sm font-semibold text-slate-900">{bk.customer.name}</div>
                    <div className="break-words text-xs text-slate-600">{spaceNames} · {bk.guestCount} {vi.today.guests}</div>
                    {!currentLocationId && loc && <div className="break-words text-xs text-slate-500">{loc.name}</div>}
                  </div>
                  <Badge status={bk.bookingStatus} />
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  <span className="font-medium text-slate-900">
                    {formatOperationalDate(bk.startDateTime, loc?.timezone)} – {formatOperationalDate(bk.endDateTime, loc?.timezone)}
                  </span>
                  <span className="font-mono" title={bk.id}>#{shortCode(bk.id)}</span>
                  {hasFullRead && (
                    <span className="flex items-center gap-1.5">
                      <span className="font-semibold text-slate-900">{formatCurrency(bk.pricing.totalAmount, bk.pricing.currency)}</span>
                      <Badge status={bk.paymentStatus} size="sm" />
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap justify-end gap-2">{bookingActions(bk)}</div>
              </li>
            );
          })}
        </ul>
        <div className="hidden overflow-x-auto overscroll-x-contain md:block">
          <table className="min-w-[980px] w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-xs tracking-wider">
                <th className="py-3 px-4">{vi.bookings.table.id}</th>
                <th className="py-3 px-4">{vi.bookings.table.customer}</th>
                <th className="py-3 px-4">{vi.bookings.table.spaces}</th>
                <th className="py-3 px-4">{vi.bookings.table.dates}</th>
                <th className="py-3 px-4">{vi.bookings.table.status}</th>
                <th className="py-3 px-4">{vi.bookings.table.payment}</th>
                <th className="py-3 px-4 text-right">{vi.bookings.table.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBookings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-slate-500">
                    {vi.empty.noBookings}
                  </td>
                </tr>
              ) : (
                filteredBookings.map((bk) => {
                  const loc = locations.find((l) => l.id === bk.locationId);
                  const assignedSpaces = spaces.filter((s) => bk.spaceIds.includes(s.id));
                  const hasFullRead = ((bk as ReadScopedBooking).readAccess ?? 'full') === 'full';

                  return (
                    <tr key={bk.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900" title={bk.id}>#{shortCode(bk.id)}</td>
                      <td className="py-3 px-4 max-w-56">
                        <div className="font-semibold text-slate-900 break-words">{bk.customer.name}</div>
                        <div className="text-xs text-slate-500 break-words">
                          {hasFullRead && bk.customer.phone ? `${bk.customer.phone} • ` : ''}{bk.guestCount} {vi.today.guests}
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-64">
                        <div className="font-medium text-slate-800 break-words">
                          {assignedSpaces.map((s) => s.name).join(', ') || vi.screens.bookings.chuaGanKhongGian}
                        </div>
                        <div className="text-xs text-slate-500 break-words">{loc?.name}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-slate-900 font-medium">
                          {formatOperationalDate(bk.startDateTime, loc?.timezone)} - {formatOperationalDate(bk.endDateTime, loc?.timezone)}
                        </div>
                        <div className="text-xs text-indigo-600 font-semibold uppercase">
                          {bk.type === 'overnight' ? vi.screens.bookings.luuTruQuaDem : bk.type === 'day_use' ? vi.screens.bookings.suDungTheoGioNgay : bk.type === 'event' ? vi.screens.bookings.suKien : bk.type}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge status={bk.bookingStatus} />
                      </td>
                      <td className="py-3 px-4">
                        {hasFullRead ? (
                          <>
                            <div className="font-bold text-slate-900 whitespace-nowrap">
                              {formatCurrency(bk.pricing.totalAmount, bk.pricing.currency)}
                            </div>
                            <Badge status={bk.paymentStatus} size="sm" />
                          </>
                        ) : (
                          <span className="text-xs text-slate-500">{vi.screens.bookings.gioiHanQuyenXem}</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-2 whitespace-nowrap">{bookingActions(bk)}</div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {bookingRange && (
          <div className="border-t border-slate-100">
            <HistoryFooter
              note={vi.history.bookingNote(formatOperationalDate(bookingRange.from), formatOperationalDate(bookingRange.to))}
              loadMoreLabel={vi.history.bookingOlder}
              onLoadMore={ensureBookingRange ? () => {
                const older = new Date(bookingRange.from);
                older.setUTCDate(older.getUTCDate() - 90);
                return ensureBookingRange(older.toISOString(), bookingRange.to);
              } : undefined}
            />
          </div>
        )}
      </div>

      {/* Modal: Create Reservation */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={vi.bookings.modal.createTitle}
        subtitle={vi.screens.bookings.heThongTuDongKiem}
        maxWidth="2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
          {conflictError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
              <div className="min-w-0 break-words">
                <span className="font-bold block">{vi.screens.bookings.xungDotLichDatPhong}</span>
                {conflictError}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bookings-view-field-1" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.selectLocation}</label>
              <select id="bookings-view-field-1"
                required
                value={formData.locationId}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    locationId: e.target.value,
                    spaceIds: [],
                  })
                }
                className={fieldClass}
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name} ({loc.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="bookings-view-field-2" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.bookingType}</label>
              <select id="bookings-view-field-2"
                value={formData.type}
                onChange={(e) => setFormData({ ...formData, type: e.target.value as any })}
                className={fieldClass}
              >
                <option value="overnight">{vi.screens.bookings.luuTruQuaDem}</option>
                <option value="day_use">{vi.screens.bookings.suDungTheoGioNgay2}</option>
                <option value="event">{vi.screens.bookings.suKienTiec}</option>
                <option value="internal">{vi.screens.bookings.suDungNoiBo}</option>
                <option value="maintenance_block">{vi.screens.bookings.khoaDeBaoTri}</option>
              </select>
            </div>
          </div>

          {/* Space Multi-Selection */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {vi.bookings.modal.selectSpaces} ({formData.spaceIds.length}{vi.screens.bookings.daChon}</label>
            <div className="grid max-h-44 grid-cols-1 gap-2 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/50 p-2 min-[390px]:grid-cols-2 sm:grid-cols-3">
              {availableSpaces.map((sp) => {
                const isSelected = formData.spaceIds.includes(sp.id);
                return (
                  <button
                    key={sp.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSpaceToggle(sp.id)}
                    className={`flex min-h-11 min-w-0 items-center justify-between gap-2 rounded border p-2 text-left text-xs transition-all ${
                      isSelected
                        ? 'bg-indigo-50 border-indigo-500 text-indigo-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span className="min-w-0 flex-1 break-words">{sp.name}</span>
                    <span className="shrink-0 text-xs font-mono text-slate-500">{sp.code}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bookings-view-field-3" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.startDate}</label>
              <input id="bookings-view-field-3"
                type="datetime-local"
                required
                value={formData.startDateTime}
                onChange={(e) => setFormData({ ...formData, startDateTime: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="bookings-view-field-4" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.endDate}</label>
              <input id="bookings-view-field-4"
                type="datetime-local"
                required
                value={formData.endDateTime}
                onChange={(e) => setFormData({ ...formData, endDateTime: e.target.value })}
                className={fieldClass}
              />
            </div>
          </div>

          {/* Customer / Guest Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="bookings-view-field-5" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.customerName}</label>
              <input id="bookings-view-field-5"
                type="text"
                required
                value={formData.customerName}
                onChange={(e) => setFormData({ ...formData, customerName: e.target.value })}
                placeholder={vi.screens.bookings.viDuNguyenVanAn}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="bookings-view-field-6" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.email}</label>
              <input id="bookings-view-field-6"
                type="email"
                value={formData.customerEmail}
                onChange={(e) => setFormData({ ...formData, customerEmail: e.target.value })}
                placeholder="email@example.com"
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="bookings-view-field-7" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.phone}</label>
              <input id="bookings-view-field-7"
                type="tel"
                value={formData.customerPhone}
                onChange={(e) => setFormData({ ...formData, customerPhone: e.target.value })}
                placeholder="0901234567"
                className={fieldClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="bookings-view-field-8" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.guestsCount}</label>
              <input id="bookings-view-field-8"
                type="number"
                min={1}
                value={formData.guestCount}
                onChange={(e) => setFormData({ ...formData, guestCount: Number(e.target.value) })}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="bookings-view-field-9" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.nightlyRate}</label>
              <input id="bookings-view-field-9"
                type="number"
                value={formData.baseAmount}
                onChange={(e) => setFormData({ ...formData, baseAmount: Number(e.target.value) })}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="bookings-view-field-10" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.cleaningFee}</label>
              <input id="bookings-view-field-10"
                type="number"
                value={formData.cleaningFee}
                onChange={(e) => setFormData({ ...formData, cleaningFee: Number(e.target.value) })}
                className={fieldClass}
              />
            </div>
          </div>

          <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:flex-row sm:justify-end sm:px-6">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="min-h-11 w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 sm:w-auto"
            >
              {vi.common.cancel}
            </button>
            <button
              disabled={mutationPending} type="submit"
              className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 sm:w-auto"
            >{vi.screens.bookings.xacNhanTaoDatCho}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};