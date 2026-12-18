import { useMutation } from '../../hooks/useMutation';
import {
  hasCapabilityWithLocation,
  hasCapability,
  canRecordBookingPayment,
} from '../../services/permissionService';
import {
  dateTimeLocalToISOString,
  formatOperationalDate,
  toDateTimeLocalValue,
} from '../../services/operationalPresentation';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { EmptyState } from '../common/EmptyState';
import { Modal } from '../common/Modal';
import { Notice, type NoticeMessage } from '../common/Notice';
import { SearchableSelect } from '../common/SearchableSelect';
import { matchesRecordCode, shortCode } from '../../services/displayCodes';
import { defaultStayWindow } from '../../services/bookingDefaults';
import { HistoryFooter } from '../common/HistoryFooter';
import { vi, formatCurrency, getLocalizedStatus } from '../../locales/vi';
import {
  Plus,
  Search,
  ShieldAlert,
  BookOpen,
  Edit2,
  CreditCard,
  Calculator,
} from 'lucide-react';
import {
  Booking,
  BookingPayment,
  BookingPaymentType,
  BookingQuoteResult,
  BookingStatus,
  BookingType,
  PaymentMethod,
  PaymentStatus,
} from '../../types';
import { localizeAppError } from '../../services/errorLocalization';

type ReadScopedBooking = Booking & { readAccess?: 'full' | 'operations' | 'security' };

const TERMINAL_BOOKING_STATUSES = new Set<BookingStatus>(['checked_out', 'cancelled', 'no_show']);

function computeBillingUnits(
  type: BookingType,
  startLocal: string,
  endLocal: string,
  timeZone?: string,
): number {
  if (type === 'event' || type === 'internal' || type === 'maintenance_block') {
    return 1;
  }
  if (!startLocal || !endLocal) return 1;
  try {
    const startIso = dateTimeLocalToISOString(startLocal, timeZone);
    const endIso = dateTimeLocalToISOString(endLocal, timeZone);
    const startMs = new Date(startIso).getTime();
    const endMs = new Date(endIso).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      return 1;
    }
    if (type === 'day_use') {
      return Math.max(1, Math.ceil((endMs - startMs) / 3_600_000));
    }
    const [sy, sm, sd] = startLocal.slice(0, 10).split('-').map(Number);
    const [ey, em, ed] = endLocal.slice(0, 10).split('-').map(Number);
    if (sy && sm && sd && ey && em && ed) {
      const diffDays = Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86_400_000);
      if (diffDays >= 1) return diffDays;
    }
    return Math.max(1, Math.ceil((endMs - startMs) / 86_400_000));
  } catch {
    return 1;
  }
}

function summarizeBookingPayments(booking: Booking, bookingPayments: BookingPayment[]) {
  const rows = bookingPayments.filter((p) => p.bookingId === booking.id);
  const netPaid = rows.reduce((sum, p) => sum + (p.type === 'refund' ? -p.amount : p.amount), 0);
  const remaining = Math.max(0, booking.pricing.totalAmount - netPaid);
  return { count: rows.length, netPaid, remaining };
}

export const BookingsView: React.FC = () => {
  const { organization, currentUser,
    bookings,
    bookingPayments = [],
    spaces,
    locations,
    currentLocationId,
    createBooking,
    updateBooking,
    updateBookingStatus,
    recordBookingPayment,
    quoteBookingPricing,
    bookingRange,
    ensureBookingRange,
  } = useApp();
  const { runMutation, requestOptions, mutationPending, mutationError, clearError } = useMutation();

  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterPayment, setFilterPayment] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [quoteVoucherCode, setQuoteVoucherCode] = useState('');
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quotePreview, setQuotePreview] = useState<BookingQuoteResult | null>(null);
  const [pendingStatusConfirm, setPendingStatusConfirm] = useState<{
    booking: Booking;
    status: 'cancelled' | 'no_show' | 'checked_out';
    title: string;
    message: string;
    tone: 'danger' | 'warning';
  } | null>(null);

  const [paymentModalBooking, setPaymentModalBooking] = useState<Booking | null>(null);
  const [paymentForm, setPaymentForm] = useState<{
    type: BookingPaymentType;
    amount: string;
    method: PaymentMethod;
    referenceNo: string;
    note: string;
  }>({
    type: 'payment',
    amount: '',
    method: 'bank_transfer',
    referenceNo: '',
    note: '',
  });

  const canReadBookingSensitive = hasCapability(currentUser, 'manageBookings');
  const editableLocations = locations.filter((l) => hasCapabilityWithLocation(currentUser, 'manageBookings', l.id));

  // Form State
  const [formData, setFormData] = useState({
    locationId: currentLocationId || (editableLocations[0]?.id || locations[0]?.id || ''),
    spaceIds: [] as string[],
    customerName: '',
    customerEmail: '',
    customerPhone: '',
    customerIdent: '',
    guestCount: 2,
    ...defaultStayWindow(locations.find((location) => location.id === (currentLocationId || editableLocations[0]?.id || locations[0]?.id))),
    type: 'overnight' as BookingType,
    source: 'Truc tiep',
    bookingStatus: 'pending' as BookingStatus,
    paymentStatus: 'unpaid' as PaymentStatus,
    unitRate: 0,
    cleaningFee: 0,
    taxAmount: 0,
    discountAmount: 0,
    notes: '',
    specialRequests: '',
  });

  const scopeBookings = currentLocationId
    ? bookings.filter((b) => b.locationId === currentLocationId)
    : bookings;

  const q = searchQuery.trim().toLowerCase();
  const filteredBookings = scopeBookings.filter((bk) => {
    const matchesSearch =
      !q ||
      bk.customer.name.toLowerCase().includes(q) ||
      matchesRecordCode(bk.id, searchQuery) ||
      (canReadBookingSensitive &&
        (bk.customer.email.toLowerCase().includes(q) || bk.customer.phone.toLowerCase().includes(q)));
    const matchesStatus = filterStatus === 'all' || bk.bookingStatus === filterStatus;
    const matchesPayment = !canReadBookingSensitive || filterPayment === 'all' || bk.paymentStatus === filterPayment;

    return matchesSearch && matchesStatus && matchesPayment;
  });
  const isFiltered = Boolean(q || filterStatus !== 'all' || (canReadBookingSensitive && filterPayment !== 'all'));
  const canCreateBookings = locations.some((l) => hasCapabilityWithLocation(currentUser, 'manageBookings', l.id));

  const availableSpaces = spaces.filter((s) => s.locationId === formData.locationId);
  const formLocation = locations.find((location) => location.id === formData.locationId);
  const billingUnits = computeBillingUnits(formData.type, formData.startDateTime, formData.endDateTime, formLocation?.timezone);
  const computedBaseAmount = Math.round(Math.max(0, Number(formData.unitRate || 0)) * billingUnits);
  const computedTotalAmount = Math.max(
    0,
    computedBaseAmount +
      Math.max(0, Number(formData.cleaningFee || 0)) +
      Math.max(0, Number(formData.taxAmount || 0)) -
      Math.max(0, Number(formData.discountAmount || 0)),
  );
  const unitLabel =
    formData.type === 'overnight'
      ? vi.screens.bookings.dem
      : formData.type === 'day_use'
        ? vi.screens.bookings.gio
        : vi.screens.bookings.suKienDonVi;

  const isTerminalEdit = Boolean(editingBooking && TERMINAL_BOOKING_STATUSES.has(editingBooking.bookingStatus));
  const isSpacesLockedEdit = Boolean(
    editingBooking && ['checked_in', 'checked_out', 'cancelled', 'no_show'].includes(editingBooking.bookingStatus),
  );

  const handleOpenCreateModal = () => {
    clearError();
    setEditingBooking(null);
    setConflictError(null);
    setQuotePreview(null);
    setQuoteVoucherCode('');
    const locId =
      currentLocationId && editableLocations.some((l) => l.id === currentLocationId)
        ? currentLocationId
        : (editableLocations[0]?.id || currentLocationId || locations[0]?.id || '');
    const defaultSpace = spaces.find((s) => s.locationId === locId && s.operationalStatus !== 'unavailable');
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
      unitRate: 0,
      cleaningFee: 0,
      taxAmount: 0,
      discountAmount: 0,
      notes: '',
      specialRequests: '',
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (bk: Booking) => {
    clearError();
    setQuotePreview(null);
    setQuoteVoucherCode(bk.voucherCode || '');
    const loc = locations.find((l) => l.id === bk.locationId);
    const startLocal = toDateTimeLocalValue(bk.startDateTime, loc?.timezone);
    const endLocal = toDateTimeLocalValue(bk.endDateTime, loc?.timezone);
    const units = computeBillingUnits(bk.type, startLocal, endLocal, loc?.timezone);
    const rawRate = bk.pricing.baseAmount / Math.max(1, units);
    const unitRate = bk.pricing.baseAmount % Math.max(1, units) === 0 ? rawRate : Number(rawRate.toFixed(2));
    setEditingBooking(bk);
    setConflictError(null);
    setFormData({
      locationId: bk.locationId,
      spaceIds: bk.spaceIds,
      customerName: bk.customer.name,
      customerEmail: bk.customer.email,
      customerPhone: bk.customer.phone,
      customerIdent: bk.customer.identification || '',
      guestCount: bk.guestCount,
      startDateTime: startLocal,
      endDateTime: endLocal,
      type: bk.type,
      source: bk.source,
      bookingStatus: bk.bookingStatus,
      paymentStatus: bk.paymentStatus,
      unitRate,
      cleaningFee: bk.pricing.cleaningFee || 0,
      taxAmount: bk.pricing.taxAmount || 0,
      discountAmount: bk.pricing.discountAmount || 0,
      notes: bk.notes || '',
      specialRequests: bk.specialRequests || '',
    });
    setIsModalOpen(true);
  };

  const handleCalculateQuote = async () => {
    if (!quoteBookingPricing) return;
    setConflictError(null);
    const checkIn = formData.startDateTime.slice(0, 10);
    const checkOut = formData.endDateTime.slice(0, 10);
    if (!formData.locationId || formData.spaceIds.length === 0 || !checkIn || !checkOut || checkIn >= checkOut) {
      setConflictError(vi.screens.bookings.chuaChonPhongHoacNgay);
      return;
    }
    setQuoteLoading(true);
    try {
      const quote = await quoteBookingPricing({
        locationId: formData.locationId,
        spaceIds: formData.spaceIds,
        checkIn,
        checkOut,
        guestCount: Math.max(1, Number(formData.guestCount || 1)),
        voucherCode: quoteVoucherCode.trim() || null,
      });
      const units = Math.max(1, billingUnits);
      const nextRate = quote.baseAmount % units === 0 ? quote.baseAmount / units : Number((quote.baseAmount / units).toFixed(2));
      setQuotePreview(quote);
      setFormData((prev) => ({
        ...prev,
        unitRate: nextRate,
        cleaningFee: quote.cleaningFee,
        discountAmount: quote.discountAmount,
      }));
    } catch (err) {
      setConflictError(localizeAppError(err, vi.messages.operationFailed));
    } finally {
      setQuoteLoading(false);
    }
  };

  const handleOpenPaymentModal = (bk: Booking) => {
    clearError();
    const summary = summarizeBookingPayments(bk, bookingPayments);
    const isCancelledPaid = (bk.bookingStatus === 'cancelled' || bk.bookingStatus === 'no_show') && summary.netPaid > 0;
    const defaultType: BookingPaymentType = isCancelledPaid ? 'refund' : 'payment';
    const defaultAmount = isCancelledPaid
      ? summary.netPaid
      : summary.remaining > 0
        ? summary.remaining
        : bk.pricing.totalAmount;
    setPaymentModalBooking(bk);
    setPaymentForm({
      type: defaultType,
      amount: defaultAmount > 0 ? String(defaultAmount) : '',
      method: 'bank_transfer',
      referenceNo: '',
      note: '',
    });
  };

  const handleSpaceToggle = (spaceId: string) => {
    if (isSpacesLockedEdit) return;
    setFormData((prev) => {
      if (prev.spaceIds.includes(spaceId)) {
        return { ...prev, spaceIds: prev.spaceIds.filter((id) => id !== spaceId) };
      } else {
        return { ...prev, spaceIds: [...prev.spaceIds, spaceId] };
      }
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runMutation(async () => {
      setConflictError(null);

      if (formData.spaceIds.length === 0) {
        setConflictError(vi.screens.bookings.vuiLongGanItNhat);
        return;
      }

      const cleaningFee = Math.max(0, Number(formData.cleaningFee || 0));
      const taxAmount = Math.max(0, Number(formData.taxAmount || 0));
      const discountAmount = Math.max(0, Number(formData.discountAmount || 0));
      const baseAmount = computedBaseAmount;
      const totalAmount = computedTotalAmount;
      const locationTimeZone = locations.find((location) => location.id === formData.locationId)?.timezone;

      if (editingBooking) {
        const result = await updateBooking({
          ...editingBooking,
          spaceIds: isSpacesLockedEdit ? editingBooking.spaceIds : formData.spaceIds,
          customer: {
            name: formData.customerName,
            email: formData.customerEmail,
            phone: formData.customerPhone,
            identification: formData.customerIdent || undefined,
          },
          guestCount: formData.guestCount,
          startDateTime: isTerminalEdit
            ? editingBooking.startDateTime
            : dateTimeLocalToISOString(formData.startDateTime, locationTimeZone),
          endDateTime: isTerminalEdit
            ? editingBooking.endDateTime
            : dateTimeLocalToISOString(formData.endDateTime, locationTimeZone),
          type: isTerminalEdit ? editingBooking.type : formData.type,
          source: isTerminalEdit ? editingBooking.source : formData.source,
          pricing: isTerminalEdit
            ? editingBooking.pricing
            : {
                baseAmount,
                cleaningFee,
                taxAmount,
                discountAmount,
                totalAmount,
                currency: editingBooking.pricing.currency || 'VND',
              },
          notes: formData.notes,
          specialRequests: formData.specialRequests,
        });
        if (!result.success) {
          setConflictError(result.error || vi.screens.bookings.taoDatChoThatBai);
          return;
        }
        setIsModalOpen(false);
        setNotice({ tone: 'success', text: vi.screens.bookings.daCapNhatDatCho });
        return;
      }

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
          baseAmount,
          cleaningFee,
          taxAmount,
          discountAmount,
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
        setNotice({ tone: 'success', text: vi.screens.bookings.daTaoDatCho });
      }
    });
  };

  const handlePaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalBooking || !recordBookingPayment) return;
    void runMutation(async () => {
      const amount = Number(paymentForm.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error(vi.screens.operationalInventory.soLuongPhaiLonHon);
      }
      const payment = {
        bookingId: paymentModalBooking.id,
        type: paymentForm.type,
        amount,
        method: paymentForm.method,
        referenceNo: paymentForm.referenceNo || undefined,
        note: paymentForm.note || undefined,
      };
      await recordBookingPayment(payment, requestOptions(payment));
      setPaymentModalBooking(null);
      setNotice({ tone: 'success', text: vi.messages.saveSuccess });
    });
  };

  const executeStatusChange = (bk: Booking, status: BookingStatus) => runMutation(async () => {
    setNotice(null);
    const { netPaid } = summarizeBookingPayments(bk, bookingPayments);
    const res = await updateBookingStatus(bk.id, status);
    if (!res.success) {
      setNotice({ tone: 'error', text: vi.screens.bookings.khongTheCapNhatTrang(res.error) });
    } else if (status === 'checked_out' && bk.paymentStatus !== 'paid' && bk.pricing.totalAmount > 0 && netPaid < bk.pricing.totalAmount) {
      const warnParts = [vi.screens.bookings.canhBaoTraPhongChuaThuDu, ...(res.warnings ?? [])];
      setNotice({ tone: 'warning', text: vi.screens.bookings.luuY(warnParts.join('; ')) });
    } else if (status === 'cancelled' && netPaid > 0) {
      const warnParts = [vi.screens.bookings.canhBaoHuyDonDaThuTien, ...(res.warnings ?? [])];
      setNotice({ tone: 'warning', text: vi.screens.bookings.luuY(warnParts.join('; ')) });
    } else if (res.warnings && res.warnings.length > 0) {
      setNotice({ tone: 'warning', text: vi.screens.bookings.luuY(res.warnings.join('; ')) });
    } else {
      setNotice({ tone: 'success', text: vi.screens.bookings.daChuyenSang(getLocalizedStatus(status)) });
    }
    setPendingStatusConfirm(null);
  });

  const handleStatusChange = (bk: Booking, status: BookingStatus) => {
    const summary = summarizeBookingPayments(bk, bookingPayments);
    if (status === 'cancelled') {
      clearError();
      setPendingStatusConfirm({
        booking: bk,
        status,
        title: vi.confirmActions.cancelBookingTitle,
        message: vi.confirmActions.cancelBookingMessage(bk.customer.name, summary.netPaid > 0),
        tone: 'danger',
      });
      return;
    }
    if (status === 'no_show') {
      clearError();
      setPendingStatusConfirm({
        booking: bk,
        status,
        title: vi.confirmActions.noShowTitle,
        message: vi.confirmActions.noShowMessage(bk.customer.name),
        tone: 'warning',
      });
      return;
    }
    if (status === 'checked_out' && bk.paymentStatus !== 'paid' && summary.remaining > 0) {
      clearError();
      setPendingStatusConfirm({
        booking: bk,
        status,
        title: vi.confirmActions.checkoutUnpaidTitle,
        message: vi.confirmActions.checkoutUnpaidMessage(
          bk.customer.name,
          formatCurrency(summary.remaining, bk.pricing.currency),
        ),
        tone: 'warning',
      });
      return;
    }
    return executeStatusChange(bk, status);
  };

  const bookingActions = (bk: Booking) => {
    const canManage = hasCapabilityWithLocation(currentUser, 'manageBookings', bk.locationId);
    const canPay =
      Boolean(recordBookingPayment) &&
      canRecordBookingPayment(currentUser, bk.locationId, 'payment', bk.bookingStatus);
    const blocked = mutationPending || !canManage;
    return (
      <>
        {canManage && (
          <button
            type="button"
            disabled={mutationPending}
            onClick={() => handleOpenEditModal(bk)}
            aria-label={vi.common.edit}
            className="min-h-10 rounded-md px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1"
          >
            <Edit2 className="w-3.5 h-3.5" /> {vi.common.edit}
          </button>
        )}
        {canPay && (
          <button
            type="button"
            disabled={mutationPending}
            onClick={() => handleOpenPaymentModal(bk)}
            className="min-h-10 rounded-md px-2.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 inline-flex items-center gap-1"
          >
            <CreditCard className="w-3.5 h-3.5" /> {vi.screens.bookings.chiTietThanhToan}
          </button>
        )}
        {/* A draft cannot be confirmed directly; the database only moves it to inquiry, pending or cancelled. */}
        {['inquiry', 'pending'].includes(bk.bookingStatus) && (
          <button disabled={blocked} onClick={() => handleStatusChange(bk, 'confirmed')} className="min-h-10 rounded-md px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">{vi.common.confirm}</button>
        )}
        {bk.bookingStatus === 'confirmed' && (
          <>
            <button
              disabled={blocked} onClick={() => handleStatusChange(bk, 'checked_in')}
              className="min-h-10 rounded-md bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              {vi.today.checkInAction}
            </button>
            <button
              disabled={blocked} onClick={() => handleStatusChange(bk, 'no_show')}
              className="min-h-10 rounded-md bg-slate-100 px-2.5 text-xs text-slate-700 hover:bg-slate-200"
            >
              {vi.screens.bookings.khongDen}
            </button>
          </>
        )}
        {bk.bookingStatus === 'checked_in' && (
          <button
            disabled={blocked} onClick={() => handleStatusChange(bk, 'checked_out')}
            className="min-h-10 rounded-md bg-amber-700 px-3 text-xs font-semibold text-white hover:bg-amber-800"
          >
            {vi.today.checkOutAction}
          </button>
        )}
        {['draft', 'inquiry', 'pending', 'confirmed'].includes(bk.bookingStatus) && (
          <button
            disabled={blocked} onClick={() => handleStatusChange(bk, 'cancelled')}
            className="min-h-10 rounded-md bg-slate-100 px-3 text-xs text-rose-700 hover:bg-rose-100"
          >{vi.screens.bookings.huy}</button>
        )}
      </>
    );
  };

  const fieldClass = 'min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600';
  const hasOpenModal = isModalOpen || Boolean(paymentModalBooking) || Boolean(pendingStatusConfirm);

  return (
    <div className="space-y-6 pb-12">
      {mutationError && !hasOpenModal && <p role="alert" className="text-sm text-rose-700">{mutationError}</p>}
      <Notice notice={notice} onDismiss={() => setNotice(null)} />
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
            <BookOpen aria-hidden="true" className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{vi.bookings.title}</h1>
            <p className="text-xs tabular-nums text-slate-600 mt-0.5 break-words">
              {vi.bookings.subtitle} ({filteredBookings.length}{vi.screens.bookings.donDat}</p>
          </div>
        </div>
        <button
          type="button"
          disabled={mutationPending || !canCreateBookings} onClick={handleOpenCreateModal}
          className="flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 disabled:opacity-50 sm:w-auto cursor-pointer"
        >
          <Plus aria-hidden="true" className="w-4 h-4" /> {vi.bookings.newBooking}
        </button>
      </div>

      {/* Filter Bar */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-80">
            <Search aria-hidden="true" className="w-4 h-4 absolute left-3 top-3.5 text-slate-600" />
            <input aria-label={vi.bookings.searchPlaceholder}
              type="text"
              placeholder={vi.bookings.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
            />
          </div>

          <div className="grid w-full grid-cols-1 gap-2 min-[430px]:grid-cols-2 sm:w-auto">
            <SearchableSelect
              aria-label={vi.screens.bookings.locTheoTrangThai}
              value={filterStatus}
              onChange={(val) => setFilterStatus(val)}
              options={[
                { value: 'all', label: vi.filters.allBookingStatuses },
                { value: 'draft', label: vi.statuses.draft },
                { value: 'inquiry', label: vi.statuses.inquiry },
                { value: 'pending', label: vi.statuses.pending },
                { value: 'confirmed', label: vi.statuses.confirmed },
                { value: 'checked_in', label: vi.statuses.checked_in },
                { value: 'checked_out', label: vi.statuses.checked_out },
                { value: 'no_show', label: vi.statuses.no_show },
                { value: 'cancelled', label: vi.statuses.cancelled },
              ]}
              className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
            />

            {canReadBookingSensitive && (
              <SearchableSelect
                aria-label={vi.screens.bookings.locTheoThanhToan}
                value={filterPayment}
                onChange={(val) => setFilterPayment(val)}
                options={[
                  { value: 'all', label: vi.filters.allPaymentStatuses },
                  { value: 'paid', label: vi.statuses.fully_paid },
                  { value: 'partial', label: vi.statuses.deposit_paid },
                  { value: 'unpaid', label: vi.statuses.unpaid },
                  { value: 'refunded', label: vi.statuses.refunded },
                ]}
                className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
              />
            )}
          </div>
        </div>
      </div>

      {/* Booking List Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        {/* Phones: one card per booking, so status, payment and the main action stay on screen. */}
        <ul className="divide-y divide-slate-100 md:hidden" aria-label={vi.bookings.title}>
          {filteredBookings.length === 0 ? (
            <li className="p-4">
              <EmptyState
                compact
                title={vi.empty.noBookings}
                isFiltered={scopeBookings.length > 0 && isFiltered}
                onClearFilters={() => {
                  setSearchQuery('');
                  setFilterStatus('all');
                  setFilterPayment('all');
                }}
                actionLabel={canCreateBookings ? vi.bookings.newBooking : undefined}
                onAction={canCreateBookings ? handleOpenCreateModal : undefined}
              />
            </li>
          ) : filteredBookings.map((bk) => {
            const loc = locations.find((l) => l.id === bk.locationId);
            const spaceNames = spaces.filter((s) => bk.spaceIds.includes(s.id)).map((s) => s.name).join(', ') || vi.screens.bookings.chuaGanKhongGian;
            const hasFullRead = ((bk as ReadScopedBooking).readAccess ?? 'full') === 'full';
            const isWebsiteSource = (bk.source ?? '').trim().toLowerCase() === 'website';
            return (
              <li key={bk.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="break-words text-sm font-semibold text-slate-900">{bk.customer.name}</span>
                      {isWebsiteSource && (
                        <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-xs font-semibold text-indigo-700">
                          {vi.screens.bookings.donTuWebsite}
                        </span>
                      )}
                    </div>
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
                  {hasFullRead && (() => {
                    const summary = summarizeBookingPayments(bk, bookingPayments);
                    return (
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold tabular-nums text-slate-900">{formatCurrency(bk.pricing.totalAmount, bk.pricing.currency)}</span>
                        <Badge status={bk.paymentStatus} size="sm" />
                        {bk.voucherCode && (
                          <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-emerald-700">
                            {vi.screens.bookings.voucherLabel(bk.voucherCode)}
                          </span>
                        )}
                        {(bk.pricing.extraGuestFeeTotal ?? 0) > 0 && (
                          <span className="text-xs tabular-nums text-slate-600">
                            {vi.screens.bookings.phuThuKhachLine(formatCurrency(bk.pricing.extraGuestFeeTotal!, bk.pricing.currency))}
                          </span>
                        )}
                        {(summary.count > 0 || summary.netPaid > 0) && (
                          <span className="text-xs tabular-nums text-slate-600">
                            {vi.screens.bookings.soTienThanhToanDaThu(
                              formatCurrency(summary.netPaid, bk.pricing.currency),
                              formatCurrency(summary.remaining, bk.pricing.currency),
                            )}
                          </span>
                        )}
                      </span>
                    );
                  })()}
                </div>
                <div className="flex flex-wrap justify-end gap-2">{bookingActions(bk)}</div>
              </li>
            );
          })}
        </ul>
        <div className="hidden overflow-x-auto overscroll-x-contain md:block">
          <table className="min-w-[980px] w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-xs tracking-wider">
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
                  <td colSpan={7} className="p-4">
                    <EmptyState
                      compact
                      title={vi.empty.noBookings}
                      isFiltered={scopeBookings.length > 0 && isFiltered}
                      onClearFilters={() => {
                        setSearchQuery('');
                        setFilterStatus('all');
                        setFilterPayment('all');
                      }}
                      actionLabel={canCreateBookings ? vi.bookings.newBooking : undefined}
                      onAction={canCreateBookings ? handleOpenCreateModal : undefined}
                    />
                  </td>
                </tr>
              ) : (
                filteredBookings.map((bk) => {
                  const loc = locations.find((l) => l.id === bk.locationId);
                  const assignedSpaces = spaces.filter((s) => bk.spaceIds.includes(s.id));
                  const hasFullRead = ((bk as ReadScopedBooking).readAccess ?? 'full') === 'full';
                  const isWebsiteSource = (bk.source ?? '').trim().toLowerCase() === 'website';

                  return (
                    <tr key={bk.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900" title={bk.id}>#{shortCode(bk.id)}</td>
                      <td className="py-3 px-4 max-w-56">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900 break-words">{bk.customer.name}</span>
                          {isWebsiteSource && (
                            <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-xs font-semibold text-indigo-700">
                              {vi.screens.bookings.donTuWebsite}
                            </span>
                          )}
                        </div>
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
                          {bk.type === 'overnight'
                            ? vi.screens.bookings.luuTruQuaDem
                            : bk.type === 'day_use'
                              ? vi.screens.bookings.suDungTheoGioNgay
                              : bk.type === 'event'
                                ? vi.screens.bookings.suKien
                                : bk.type === 'internal'
                                  ? vi.screens.bookings.loaiNoiBo
                                  : bk.type === 'maintenance_block'
                                    ? vi.screens.bookings.loaiKhoaBaoTri
                                    : bk.type}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge status={bk.bookingStatus} />
                      </td>
                      <td className="py-3 px-4">
                        {hasFullRead ? (() => {
                          const summary = summarizeBookingPayments(bk, bookingPayments);
                          return (
                            <>
                              <div className="font-bold tabular-nums text-slate-900 whitespace-nowrap">
                                {formatCurrency(bk.pricing.totalAmount, bk.pricing.currency)}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                <Badge status={bk.paymentStatus} size="sm" />
                                {bk.voucherCode && (
                                  <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-emerald-700">
                                    {vi.screens.bookings.voucherLabel(bk.voucherCode)}
                                  </span>
                                )}
                              </div>
                              {(bk.pricing.extraGuestFeeTotal ?? 0) > 0 && (
                                <div className="mt-1 text-xs tabular-nums text-slate-600">
                                  {vi.screens.bookings.phuThuKhachLine(formatCurrency(bk.pricing.extraGuestFeeTotal!, bk.pricing.currency))}
                                </div>
                              )}
                              {(summary.count > 0 || summary.netPaid > 0) && (
                                <div className="mt-1 text-xs tabular-nums text-slate-600">
                                  {vi.screens.bookings.soTienThanhToanDaThu(
                                    formatCurrency(summary.netPaid, bk.pricing.currency),
                                    formatCurrency(summary.remaining, bk.pricing.currency),
                                  )}
                                </div>
                              )}
                            </>
                          );
                        })() : (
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
        {bookingRange && (() => {
          const scopeTz = currentLocationId
            ? locations.find((l) => l.id === currentLocationId)?.timezone
            : undefined;
          return (
            <div className="border-t border-slate-100">
              <HistoryFooter
                note={vi.history.bookingNote(
                  formatOperationalDate(bookingRange.from, scopeTz),
                  formatOperationalDate(bookingRange.to, scopeTz),
                )}
                loadMoreLabel={vi.history.bookingOlder}
                onLoadMore={ensureBookingRange ? () => {
                  const older = new Date(bookingRange.from);
                  older.setUTCDate(older.getUTCDate() - 90);
                  return ensureBookingRange(older.toISOString(), bookingRange.to);
                } : undefined}
              />
            </div>
          );
        })()}
      </div>

      {/* Modal: Create or Edit Reservation */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          clearError();
          setConflictError(null);
          setQuotePreview(null);
          setQuoteVoucherCode('');
          setIsModalOpen(false);
        }}
        title={editingBooking ? vi.bookings.modal.editTitle : vi.bookings.modal.createTitle}
        subtitle={vi.screens.bookings.heThongTuDongKiem}
        maxWidth="2xl"
        error={conflictError || mutationError}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {isTerminalEdit && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              {vi.screens.bookings.khoaGiaDonDaDong}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bookings-view-field-1" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.selectLocation}</label>
              <SearchableSelect
                id="bookings-view-field-1"
                required
                disabled={Boolean(editingBooking)}
                value={formData.locationId}
                onChange={(nextLocId) => {
                  const nextLoc = locations.find((l) => l.id === nextLocId);
                  const nextWindow = defaultStayWindow(nextLoc);
                  setQuotePreview(null);
                  setFormData((prev) => ({
                    ...prev,
                    locationId: nextLocId,
                    spaceIds: [],
                    startDateTime: nextWindow.startDateTime,
                    endDateTime: nextWindow.endDateTime,
                  }));
                }}
                options={(editingBooking
                  ? locations.filter((l) => l.id === formData.locationId || hasCapabilityWithLocation(currentUser, 'manageBookings', l.id))
                  : editableLocations
                ).map((loc) => ({
                  value: loc.id,
                  label: `${loc.name} (${loc.code})`,
                  keywords: loc.code,
                }))}
                className={fieldClass}
              />
            </div>

            <div>
              <label htmlFor="bookings-view-field-2" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.bookingType}</label>
              <SearchableSelect
                id="bookings-view-field-2"
                disabled={isTerminalEdit}
                value={formData.type}
                onChange={(val) => setFormData((prev) => ({ ...prev, type: val as BookingType }))}
                options={[
                  { value: 'overnight', label: vi.screens.bookings.luuTruQuaDem },
                  { value: 'day_use', label: vi.screens.bookings.suDungTheoGioNgay2 },
                  { value: 'event', label: vi.screens.bookings.suKienTiec },
                  { value: 'internal', label: vi.screens.bookings.suDungNoiBo },
                  { value: 'maintenance_block', label: vi.screens.bookings.khoaDeBaoTri },
                ]}
                className={fieldClass}
              />
            </div>
          </div>

          {/* Space Multi-Selection */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {vi.bookings.modal.selectSpaces} ({formData.spaceIds.length}{vi.screens.bookings.daChon}
            </label>
            {isSpacesLockedEdit && !isTerminalEdit && (
              <p className="mb-1.5 text-xs text-amber-700">{vi.screens.bookings.khoaKhongGianDangO}</p>
            )}
            <div className="grid max-h-44 grid-cols-1 gap-2 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/50 p-2 min-[390px]:grid-cols-2 sm:grid-cols-3">
              {availableSpaces.map((sp) => {
                const isSelected = formData.spaceIds.includes(sp.id);
                return (
                  <button
                    key={sp.id}
                    type="button"
                    disabled={isSpacesLockedEdit}
                    aria-pressed={isSelected}
                    onClick={() => handleSpaceToggle(sp.id)}
                    className={`flex min-h-11 min-w-0 items-center justify-between gap-2 rounded border p-2 text-left text-xs transition-all ${
                      isSelected
                        ? 'bg-indigo-50 border-indigo-500 text-indigo-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    } ${isSpacesLockedEdit ? 'opacity-65 cursor-not-allowed' : ''}`}
                  >
                    <span className="min-w-0 flex-1 break-words">{sp.name}</span>
                    <span className={`shrink-0 text-xs font-mono ${isSelected ? 'text-indigo-700' : 'text-slate-600'}`}>{sp.code}</span>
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
                disabled={isTerminalEdit}
                value={formData.startDateTime}
                onChange={(e) => setFormData((prev) => ({ ...prev, startDateTime: e.target.value }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="bookings-view-field-4" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.endDate}</label>
              <input id="bookings-view-field-4"
                type="datetime-local"
                required
                min={formData.startDateTime || undefined}
                disabled={isTerminalEdit}
                value={formData.endDateTime}
                onChange={(e) => setFormData((prev) => ({ ...prev, endDateTime: e.target.value }))}
                className={fieldClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="bookings-view-field-source" className="block text-xs font-semibold text-slate-700 mb-1">
              {vi.screens.bookings.kenhDatCho}
            </label>
            <SearchableSelect
              id="bookings-view-field-source"
              disabled={isTerminalEdit}
              value={formData.source}
              onChange={(source) => setFormData((prev) => ({ ...prev, source }))}
              options={[
                { value: 'Truc tiep', label: vi.screens.bookings.kenhTrucTiep },
                { value: 'website', label: vi.screens.bookings.kenhWebsite },
                { value: 'OTA', label: vi.screens.bookings.kenhOta },
                { value: 'Khac', label: vi.screens.bookings.kenhKhac },
              ]}
              className={fieldClass}
            />
          </div>

          {/* Customer / Guest Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="bookings-view-field-5" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.customerName}</label>
              <input id="bookings-view-field-5"
                type="text"
                required
                value={formData.customerName}
                onChange={(e) => setFormData((prev) => ({ ...prev, customerName: e.target.value }))}
                placeholder={vi.screens.bookings.viDuNguyenVanAn}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="bookings-view-field-6" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.email}</label>
              <input id="bookings-view-field-6"
                type="email"
                value={formData.customerEmail}
                onChange={(e) => setFormData((prev) => ({ ...prev, customerEmail: e.target.value }))}
                placeholder={vi.examples.email}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="bookings-view-field-7" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.phone}</label>
              <input id="bookings-view-field-7"
                type="tel"
                value={formData.customerPhone}
                onChange={(e) => setFormData((prev) => ({ ...prev, customerPhone: e.target.value }))}
                placeholder="0901234567"
                className={fieldClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label htmlFor="bookings-view-field-8" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.guestsCount}</label>
              <input id="bookings-view-field-8"
                type="number"
                min={1}
                disabled={isTerminalEdit}
                value={formData.guestCount}
                onChange={(e) => setFormData((prev) => ({ ...prev, guestCount: Number(e.target.value) }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="bookings-view-field-9" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.nightlyRate}</label>
              <input id="bookings-view-field-9"
                type="number"
                min={0}
                disabled={isTerminalEdit}
                value={formData.unitRate}
                onChange={(e) => setFormData((prev) => ({ ...prev, unitRate: Number(e.target.value) }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="bookings-view-field-10" className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.cleaningFee}</label>
              <input id="bookings-view-field-10"
                type="number"
                min={0}
                disabled={isTerminalEdit}
                value={formData.cleaningFee}
                onChange={(e) => setFormData((prev) => ({ ...prev, cleaningFee: Number(e.target.value) }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="bookings-view-field-11" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.bookings.thueVat}</label>
              <input id="bookings-view-field-11"
                type="number"
                min={0}
                disabled={isTerminalEdit}
                value={formData.taxAmount}
                onChange={(e) => setFormData((prev) => ({ ...prev, taxAmount: Number(e.target.value) }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="bookings-view-field-12" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.bookings.giamGia}</label>
              <input id="bookings-view-field-12"
                type="number"
                min={0}
                disabled={isTerminalEdit}
                value={formData.discountAmount}
                onChange={(e) => setFormData((prev) => ({ ...prev, discountAmount: Number(e.target.value) }))}
                className={fieldClass}
              />
            </div>
          </div>

          {!isTerminalEdit && formData.type === 'overnight' && Boolean(quoteBookingPricing) && (
            <div className="space-y-2.5 rounded-lg border border-indigo-100 bg-indigo-50/40 p-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1">
                  <label htmlFor="bookings-view-quote-voucher" className="mb-1 block text-xs font-semibold text-slate-700">
                    {vi.screens.bookings.maVoucherTuyChon}
                  </label>
                  <input
                    id="bookings-view-quote-voucher"
                    type="text"
                    value={quoteVoucherCode}
                    onChange={(e) => setQuoteVoucherCode(e.target.value.toUpperCase())}
                    placeholder={vi.screens.bookings.nhapMaVoucher}
                    className={`${fieldClass} bg-white font-mono uppercase`}
                  />
                </div>
                <button
                  type="button"
                  disabled={quoteLoading || mutationPending}
                  onClick={() => void handleCalculateQuote()}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-3.5 py-2 text-xs font-semibold text-indigo-700 shadow-2xs hover:bg-indigo-50 disabled:opacity-50"
                >
                  <Calculator aria-hidden="true" className="h-3.5 w-3.5" />
                  {quoteLoading ? vi.screens.bookings.dangTinhGia : vi.screens.bookings.tinhTheoBangGia}
                </button>
              </div>

              {quotePreview && (
                <div className="space-y-1 rounded-lg border border-indigo-200/80 bg-white p-2.5 text-xs tabular-nums text-slate-700">
                  <div className="font-semibold text-indigo-700">{vi.screens.bookings.chiTietBaoGia}</div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      {vi.screens.bookings.tienPhongThucTe}{' '}
                      <strong className="text-slate-900">{formatCurrency(quotePreview.roomSubtotal, quotePreview.currency)}</strong>
                    </span>
                    {quotePreview.extraGuestFeeTotal > 0 && (
                      <span>
                        {vi.screens.bookings.phuThuThemKhach(quotePreview.extraGuests)}{' '}
                        <strong className="text-slate-900">{formatCurrency(quotePreview.extraGuestFeeTotal, quotePreview.currency)}</strong>
                      </span>
                    )}
                    {quotePreview.cleaningFee > 0 && (
                      <span>
                        {vi.screens.bookings.phiVeSinhLine}{' '}
                        <strong className="text-slate-900">{formatCurrency(quotePreview.cleaningFee, quotePreview.currency)}</strong>
                      </span>
                    )}
                    {quotePreview.promotionDiscount > 0 && (
                      <span className="text-emerald-700">
                        {vi.screens.bookings.giamGiaKhuyenMai}{' '}
                        <strong>-{formatCurrency(quotePreview.promotionDiscount, quotePreview.currency)}</strong>
                      </span>
                    )}
                    {quotePreview.voucherDiscount > 0 && quotePreview.voucherCode && (
                      <span className="text-emerald-700">
                        {vi.screens.bookings.giamGiaVoucher(quotePreview.voucherCode)}{' '}
                        <strong>-{formatCurrency(quotePreview.voucherDiscount, quotePreview.currency)}</strong>
                      </span>
                    )}
                  </div>
                  {quotePreview.appliedRules.length > 0 && (
                    <div className="text-xs text-slate-600">
                      {vi.screens.bookings.quyTacApDung} {quotePreview.appliedRules.map((r) => r.name).join(', ')}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <span className="tabular-nums text-slate-600">
              {vi.screens.bookings.donViTinhPhong(billingUnits, unitLabel, formatCurrency(computedBaseAmount))}
            </span>
            <span className="font-bold tabular-nums text-slate-900">
              {vi.bookings.modal.totalAmount}: {formatCurrency(computedTotalAmount)}
            </span>
          </div>

          <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:flex-row sm:justify-end sm:px-6">
            <button
              type="button"
              disabled={mutationPending}
              onClick={() => {
                clearError();
                setConflictError(null);
                setQuotePreview(null);
                setQuoteVoucherCode('');
                setIsModalOpen(false);
              }}
              className="min-h-11 w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:w-auto"
            >
              {vi.common.cancel}
            </button>
            <button
              disabled={mutationPending} type="submit"
              className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-50 sm:w-auto"
            >
              {mutationPending ? vi.common.saving : editingBooking ? vi.common.save : vi.screens.bookings.xacNhanTaoDatCho}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Record Payment / Refund */}
      <Modal
        isOpen={Boolean(paymentModalBooking)}
        onClose={() => {
          clearError();
          setPaymentModalBooking(null);
        }}
        title={vi.screens.bookings.chiTietThanhToan}
        subtitle={paymentModalBooking ? `${paymentModalBooking.customer.name} · #${shortCode(paymentModalBooking.id)}` : ''}
        error={mutationError}
      >
        <form onSubmit={handlePaymentSubmit} className="space-y-4">
          {paymentModalBooking && (() => {
            const summary = summarizeBookingPayments(paymentModalBooking, bookingPayments);
            const history = bookingPayments.filter((p) => p.bookingId === paymentModalBooking.id);
            const loc = locations.find((l) => l.id === paymentModalBooking.locationId);
            return (
              <div className="space-y-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs tabular-nums text-slate-700">
                  {vi.screens.bookings.soTienThanhToanDaThu(
                    formatCurrency(summary.netPaid, paymentModalBooking.pricing.currency),
                    formatCurrency(summary.remaining, paymentModalBooking.pricing.currency),
                  )}
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="text-xs font-semibold text-slate-700 mb-2">{vi.screens.bookings.lichSuThanhToanDon}</div>
                  {history.length === 0 ? (
                    <p className="text-xs text-slate-600">{vi.screens.bookings.chuaCoGiaoDichDon}</p>
                  ) : (
                    <ul className="max-h-36 overflow-y-auto divide-y divide-slate-100 text-xs">
                      {history.map((p) => (
                        <li key={p.id} className="py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-800">{getLocalizedStatus(p.type)}</span>
                            <span className="text-slate-600"> · {getLocalizedStatus(p.method)}</span>
                            <div className="text-xs tabular-nums text-slate-600">
                              {formatOperationalDate(p.receivedAt, loc?.timezone)}
                              {p.referenceNo ? ` · #${p.referenceNo}` : ''}
                            </div>
                          </div>
                          <span className={`font-mono font-bold tabular-nums shrink-0 ${p.type === 'refund' ? 'text-rose-700' : 'text-emerald-700'}`}>
                            {p.type === 'refund' ? '-' : '+'}
                            {formatCurrency(p.amount, p.currency || paymentModalBooking.pricing.currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bookings-payment-field-1" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.bookings.loaiGiaoDich}</label>
              <SearchableSelect
                id="bookings-payment-field-1"
                value={paymentForm.type}
                onChange={(val) => setPaymentForm({ ...paymentForm, type: val as BookingPaymentType })}
                options={[
                  ...(paymentModalBooking && canRecordBookingPayment(currentUser, paymentModalBooking.locationId, 'deposit', paymentModalBooking.bookingStatus)
                    ? [{ value: 'deposit', label: vi.screens.bookings.thuTienCoc }]
                    : []),
                  ...(paymentModalBooking && canRecordBookingPayment(currentUser, paymentModalBooking.locationId, 'payment', paymentModalBooking.bookingStatus)
                    ? [{ value: 'payment', label: vi.screens.bookings.thuTienThanhToan }]
                    : []),
                  ...(paymentModalBooking && canRecordBookingPayment(currentUser, paymentModalBooking.locationId, 'refund', paymentModalBooking.bookingStatus)
                    ? [{ value: 'refund', label: vi.screens.bookings.hoanTien }]
                    : []),
                  ...(paymentModalBooking && canRecordBookingPayment(currentUser, paymentModalBooking.locationId, 'adjustment', paymentModalBooking.bookingStatus)
                    ? [{ value: 'adjustment', label: vi.screens.bookings.dieuChinhCongNo }]
                    : []),
                ]}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="bookings-payment-field-2" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.bookings.phuongThucThanhToan}</label>
              <SearchableSelect
                id="bookings-payment-field-2"
                value={paymentForm.method}
                onChange={(val) => setPaymentForm({ ...paymentForm, method: val as PaymentMethod })}
                options={[
                  { value: 'cash', label: vi.screens.bookings.tienMat },
                  { value: 'bank_transfer', label: vi.screens.bookings.chuyenKhoan },
                  { value: 'card', label: vi.screens.bookings.theNganHang },
                  { value: 'ota', label: vi.screens.bookings.kenhOta },
                  { value: 'other', label: vi.screens.bookings.phuongThucKhac },
                ]}
                className={fieldClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bookings-payment-field-3" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.bookings.soTien}</label>
              <input
                id="bookings-payment-field-3"
                type="number"
                required
                min={1}
                step="any"
                value={paymentForm.amount}
                onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                className={`${fieldClass} font-mono tabular-nums`}
              />
              {paymentModalBooking && Number(paymentForm.amount) > 0 && (
                <p className="mt-1 text-xs tabular-nums font-medium text-indigo-700">
                  {vi.screens.bookings.xemTruocSoTien(formatCurrency(Number(paymentForm.amount), paymentModalBooking.pricing.currency))}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="bookings-payment-field-4" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.bookings.soChungTuThamChieu}</label>
              <input
                id="bookings-payment-field-4"
                type="text"
                value={paymentForm.referenceNo}
                onChange={(e) => setPaymentForm({ ...paymentForm, referenceNo: e.target.value })}
                className={fieldClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="bookings-payment-field-5" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.bookings.ghiChuGiaoDich}</label>
            <textarea
              id="bookings-payment-field-5"
              rows={2}
              value={paymentForm.note}
              onChange={(e) => setPaymentForm({ ...paymentForm, note: e.target.value })}
              className={fieldClass}
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={mutationPending}
              onClick={() => {
                clearError();
                setPaymentModalBooking(null);
              }}
              className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {vi.common.cancel}
            </button>
            <button
              type="submit"
              disabled={mutationPending}
              className="min-h-11 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {mutationPending ? vi.common.saving : vi.common.save}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(pendingStatusConfirm)}
        onClose={() => {
          if (!mutationPending) {
            clearError();
            setPendingStatusConfirm(null);
          }
        }}
        onConfirm={async () => {
          if (!pendingStatusConfirm) return;
          await executeStatusChange(pendingStatusConfirm.booking, pendingStatusConfirm.status);
        }}
        title={pendingStatusConfirm?.title || ''}
        message={pendingStatusConfirm?.message || ''}
        tone={pendingStatusConfirm?.tone || 'danger'}
        pending={mutationPending}
        error={mutationError}
      />
    </div>
  );
};