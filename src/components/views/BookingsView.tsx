import { useMutation } from '../../hooks/useMutation';
import { hasCapabilityWithLocation, hasCapability } from '../../services/permissionService';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { Modal } from '../common/Modal';
import { vi, formatDate, formatCurrency, getLocalizedStatus } from '../../locales/vi';
import {
  BookOpen,
  Plus,
  Search,
  Calendar,
  User,
  AlertCircle,
  LogIn,
  LogOut,
  XCircle,
  DollarSign,
  Layers,
  Phone,
  Mail,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import {
  Booking,
  BookingStatus,
  BookingType,
  PaymentStatus,
} from '../../types';

export const BookingsView: React.FC = () => {
  const { organization, currentUser,
    bookings,
    spaces,
    locations,
    currentLocationId,
    createBooking,
    updateBookingStatus,
  } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();


  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterPayment, setFilterPayment] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    locationId: currentLocationId || (locations[0]?.id || ''),
    spaceIds: [] as string[],
    customerName: '',
    customerEmail: '',
    customerPhone: '',
    customerIdent: '',
    guestCount: 2,
    startDateTime: new Date().toISOString().slice(0, 16),
    endDateTime: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16),
    type: 'overnight' as BookingType,
    source: 'Truc tiep',
    bookingStatus: 'pending' as BookingStatus,
    paymentStatus: 'unpaid' as PaymentStatus,
    baseAmount: 500,
    cleaningFee: 50,
    notes: '',
    specialRequests: '',
  });

  const scopeBookings = currentLocationId
    ? bookings.filter((b) => b.locationId === currentLocationId)
    : bookings;

  const filteredBookings = scopeBookings.filter((bk) => {
    const matchesSearch =
      bk.customer.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      bk.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      bk.customer.email.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = filterStatus === 'all' || bk.bookingStatus === filterStatus;
    const matchesPayment = filterPayment === 'all' || bk.paymentStatus === filterPayment;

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
      startDateTime: new Date().toISOString().slice(0, 16),
      endDateTime: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16),
      type: 'overnight',
      source: 'Truc tiep',
      bookingStatus: 'pending',
      paymentStatus: 'unpaid',
      baseAmount: 500,
      cleaningFee: 50,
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
      setConflictError('Vui lòng gán ít nhất một không gian cho đơn đặt chỗ.');
      return;
    }

    const totalAmount = Number(formData.baseAmount) + Number(formData.cleaningFee || 0);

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
      startDateTime: new Date(formData.startDateTime).toISOString(),
      endDateTime: new Date(formData.endDateTime).toISOString(),
      type: formData.type,
      source: formData.source,
      bookingStatus: formData.bookingStatus,
      paymentStatus: formData.paymentStatus,
      pricing: {
        baseAmount: Number(formData.baseAmount),
        cleaningFee: Number(formData.cleaningFee),
        totalAmount,
        currency: 'USD',
      },
      notes: formData.notes,
      specialRequests: formData.specialRequests,
      createdBy: currentUser.id,
    });

    if (!result.success) {
      setConflictError(result.error || 'Tạo đặt chỗ thất bại do xung đột lịch đặt');
    } else {
      setIsModalOpen(false);
    }
  });

  const handleStatusChange = (bookingId: string, status: BookingStatus) => runMutation(async () => {
    const res = await updateBookingStatus(bookingId, status);
    if (!res.success) {
      alert(`Không thể cập nhật trạng thái: ${res.error}`);
    } else if (res.warnings && res.warnings.length > 0) {
      alert(`Lưu ý: ${res.warnings.join('; ')}`);
    }
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{vi.bookings.title}</h1>
          <p className="text-xs text-slate-500 mt-1">
            {vi.bookings.subtitle} ({filteredBookings.length} đơn đặt)
          </p>
        </div>
        <button
          disabled={mutationPending || !(locations.some(l => hasCapabilityWithLocation(currentUser, 'manageBookings', l.id)))} onClick={handleOpenCreateModal}
          className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" /> {vi.bookings.newBooking}
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder={vi.bookings.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-slate-50/50"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-white"
            >
              <option value="all">Tất cả trạng thái đặt chỗ</option>
              <option value="confirmed">Đã xác nhận</option>
              <option value="checked_in">Đã nhận phòng</option>
              <option value="checked_out">Đã trả phòng</option>
              <option value="pending">Chờ duyệt</option>
              <option value="cancelled">Đã hủy</option>
            </select>

            <select
              value={filterPayment}
              onChange={(e) => setFilterPayment(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-white"
            >
              <option value="all">Tất cả trạng thái thanh toán</option>
              <option value="paid">Đã thanh toán</option>
              <option value="unpaid">Chưa thanh toán</option>
              <option value="partial">Thanh toán một phần</option>
            </select>
          </div>
        </div>
      </div>

      {/* Booking List Table / Cards */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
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
                    Không tìm thấy đơn đặt chỗ phù hợp.
                  </td>
                </tr>
              ) : (
                filteredBookings.map((bk) => {
                  const loc = locations.find((l) => l.id === bk.locationId);
                  const assignedSpaces = spaces.filter((s) => bk.spaceIds.includes(s.id));

                  return (
                    <tr key={bk.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">{bk.id}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{bk.customer.name}</div>
                        <div className="text-[11px] text-slate-400">
                          {bk.customer.phone} • {bk.guestCount} {vi.today.guests}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800">
                          {assignedSpaces.map((s) => s.name).join(', ') || 'Chưa gán không gian'}
                        </div>
                        <div className="text-[11px] text-slate-400">{loc?.name}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-slate-900 font-medium">
                          {formatDate(bk.startDateTime)} - {formatDate(bk.endDateTime)}
                        </div>
                        <div className="text-[10px] text-indigo-600 font-semibold uppercase">
                          {bk.type === 'overnight' ? 'Lưu trú qua đêm' : bk.type === 'day_use' ? 'Sử dụng theo giờ/ngày' : bk.type === 'event' ? 'Sự kiện' : bk.type}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge status={bk.bookingStatus} />
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">
                          ${bk.pricing.totalAmount} {bk.pricing.currency}
                        </div>
                        <Badge status={bk.paymentStatus} size="sm" />
                      </td>
                      <td className="py-3 px-4 text-right space-x-1">
                        {bk.bookingStatus === 'pending' && (
                          <button disabled={mutationPending || !hasCapabilityWithLocation(currentUser, 'manageBookings', bk.locationId)} onClick={() => handleStatusChange(bk.id, 'confirmed')} className="text-xs font-semibold text-indigo-600">Xác nhận</button>
                        )}
                        {bk.bookingStatus === 'confirmed' && (
                          <button
                            disabled={mutationPending || !hasCapabilityWithLocation(currentUser, 'manageBookings', bk.locationId)} onClick={() => handleStatusChange(bk.id, 'checked_in')}
                            className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-semibold text-[11px]"
                          >
                            {vi.today.checkInAction}
                          </button>
                        )}
                        {bk.bookingStatus === 'checked_in' && (
                          <button
                            disabled={mutationPending || !hasCapabilityWithLocation(currentUser, 'manageBookings', bk.locationId)} onClick={() => handleStatusChange(bk.id, 'checked_out')}
                            className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded font-semibold text-[11px]"
                          >
                            {vi.today.checkOutAction}
                          </button>
                        )}
                        {['draft','inquiry','pending','confirmed'].includes(bk.bookingStatus) && (
                          <button
                            disabled={mutationPending || !hasCapabilityWithLocation(currentUser, 'manageBookings', bk.locationId)} onClick={() => handleStatusChange(bk.id, 'cancelled')}
                            className="px-2 py-1 bg-slate-100 hover:bg-rose-100 text-rose-700 rounded text-[11px]"
                          >
                            Hủy
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Create Reservation */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={vi.bookings.modal.createTitle}
        subtitle="Hệ thống tự động kiểm tra trùng lịch đặt không gian trong thời gian thực"
        maxWidth="2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
          {conflictError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
              <div>
                <span className="font-bold block">Xung đột lịch đặt phòng:</span>
                {conflictError}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.selectLocation}</label>
              <select
                required
                value={formData.locationId}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    locationId: e.target.value,
                    spaceIds: [],
                  })
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name} ({loc.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.bookingType}</label>
              <select
                value={formData.type}
                onChange={(e) => setFormData({ ...formData, type: e.target.value as any })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="overnight">Lưu trú qua đêm</option>
                <option value="day_use">Sử dụng theo giờ / ngày</option>
                <option value="event">Sự kiện & Tiệc</option>
                <option value="internal">Sử dụng nội bộ</option>
                <option value="maintenance_block">Khóa để bảo trì</option>
              </select>
            </div>
          </div>

          {/* Space Multi-Selection */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {vi.bookings.modal.selectSpaces} ({formData.spaceIds.length} đã chọn)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2 bg-slate-50/50">
              {availableSpaces.map((sp) => {
                const isSelected = formData.spaceIds.includes(sp.id);
                return (
                  <div
                    key={sp.id}
                    onClick={() => handleSpaceToggle(sp.id)}
                    className={`p-2 rounded border text-xs cursor-pointer flex items-center justify-between transition-all ${
                      isSelected
                        ? 'bg-indigo-50 border-indigo-500 text-indigo-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span className="truncate">{sp.name}</span>
                    <span className="text-[10px] font-mono text-slate-400">{sp.code}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.startDate}</label>
              <input
                type="datetime-local"
                required
                value={formData.startDateTime}
                onChange={(e) => setFormData({ ...formData, startDateTime: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.endDate}</label>
              <input
                type="datetime-local"
                required
                value={formData.endDateTime}
                onChange={(e) => setFormData({ ...formData, endDateTime: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
          </div>

          {/* Customer / Guest Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.customerName}</label>
              <input
                type="text"
                required
                value={formData.customerName}
                onChange={(e) => setFormData({ ...formData, customerName: e.target.value })}
                placeholder="Ví dụ: Nguyễn Văn An"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.email}</label>
              <input
                type="email"
                value={formData.customerEmail}
                onChange={(e) => setFormData({ ...formData, customerEmail: e.target.value })}
                placeholder="email@example.com"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.phone}</label>
              <input
                type="tel"
                value={formData.customerPhone}
                onChange={(e) => setFormData({ ...formData, customerPhone: e.target.value })}
                placeholder="0901234567"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.guestsCount}</label>
              <input
                type="number"
                min={1}
                value={formData.guestCount}
                onChange={(e) => setFormData({ ...formData, guestCount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.bookings.modal.nightlyRate}</label>
              <input
                type="number"
                value={formData.baseAmount}
                onChange={(e) => setFormData({ ...formData, baseAmount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phí vệ sinh ($)</label>
              <input
                type="number"
                value={formData.cleaningFee}
                onChange={(e) => setFormData({ ...formData, cleaningFee: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              {vi.common.cancel}
            </button>
            <button
              disabled={mutationPending} type="submit"
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs"
            >
              Xác nhận tạo đặt chỗ
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

