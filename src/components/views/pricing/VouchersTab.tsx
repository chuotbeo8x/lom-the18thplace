import React, { useState } from 'react';
import { Edit2, Plus, Search, Ticket, Trash2 } from 'lucide-react';
import { useMutation } from '../../../hooks/useMutation';
import { formatCurrency, formatDate, vi } from '../../../locales/vi';
import type { UpsertBookingVoucherInput } from '../../../services/supabaseOperationalActions';
import type { BookingVoucher, Location, Space, VoucherDiscountType } from '../../../types';
import { ConfirmDialog } from '../../common/ConfirmDialog';
import { EmptyState } from '../../common/EmptyState';
import { Modal } from '../../common/Modal';
import type { NoticeMessage } from '../../common/Notice';
import { SearchableSelect } from '../../common/SearchableSelect';

interface VouchersTabProps {
  locations: Location[];
  spaces: Space[];
  vouchers: BookingVoucher[];
  currentLocationId: string | null;
  canManageAtLocation: (locationId: string) => boolean;
  onSave?: (input: UpsertBookingVoucherInput) => Promise<string>;
  onDelete?: (voucherId: string) => Promise<void>;
  onNotice: (notice: NoticeMessage | null) => void;
}

const fieldClass =
  'min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs';

function formatDiscountSummary(v: BookingVoucher): string {
  if (v.discountType === 'percent') {
    const cap = v.maxDiscountAmount != null ? ` (${vi.screens.pricing.giamToiDaNgan(formatCurrency(v.maxDiscountAmount))})` : '';
    return `${v.discountValue}%${cap}`;
  }
  return formatCurrency(v.discountValue);
}

export const VouchersTab: React.FC<VouchersTabProps> = ({
  locations,
  spaces,
  vouchers,
  currentLocationId,
  canManageAtLocation,
  onSave,
  onDelete,
  onNotice,
}) => {
  const { runMutation, mutationPending, mutationError, clearError } = useMutation();
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState<BookingVoucher | null>(null);
  const [deletingVoucher, setDeletingVoucher] = useState<BookingVoucher | null>(null);

  const manageableLocations = locations.filter((loc) => canManageAtLocation(loc.id));
  const defaultLocId =
    (currentLocationId && manageableLocations.some((l) => l.id === currentLocationId)
      ? currentLocationId
      : manageableLocations[0]?.id) ||
    currentLocationId ||
    locations[0]?.id ||
    '';

  const [form, setForm] = useState<{
    locationId: string;
    spaceId: string;
    code: string;
    name: string;
    discountType: VoucherDiscountType;
    discountValue: string;
    maxDiscountAmount: string;
    minSubtotal: string;
    minNights: number;
    validFrom: string;
    validTo: string;
    maxUses: string;
    allowOnHoliday: boolean;
    stackableWithPromotion: boolean;
    active: boolean;
  }>({
    locationId: defaultLocId,
    spaceId: '',
    code: '',
    name: '',
    discountType: 'percent',
    discountValue: '10',
    maxDiscountAmount: '',
    minSubtotal: '0',
    minNights: 1,
    validFrom: '',
    validTo: '',
    maxUses: '',
    allowOnHoliday: false,
    stackableWithPromotion: false,
    active: true,
  });

  const scopedVouchers = currentLocationId
    ? vouchers.filter((v) => v.locationId === currentLocationId)
    : vouchers;

  const q = searchQuery.trim().toLowerCase();
  const filteredVouchers = scopedVouchers.filter((v) => {
    const loc = locations.find((l) => l.id === v.locationId);
    const matchesSearch =
      !q ||
      v.code.toLowerCase().includes(q) ||
      v.name.toLowerCase().includes(q) ||
      (loc?.name.toLowerCase().includes(q) ?? false);
    const matchesStatus =
      filterStatus === 'all' ||
      (filterStatus === 'active' && v.active) ||
      (filterStatus === 'inactive' && !v.active);
    return matchesSearch && matchesStatus;
  });

  const canCreateAny = Boolean(onSave) && manageableLocations.length > 0;
  const formSpaces = spaces.filter((s) => s.locationId === form.locationId);

  const openCreateModal = () => {
    clearError();
    setEditingVoucher(null);
    setForm({
      locationId: defaultLocId,
      spaceId: '',
      code: '',
      name: '',
      discountType: 'percent',
      discountValue: '10',
      maxDiscountAmount: '',
      minSubtotal: '0',
      minNights: 1,
      validFrom: '',
      validTo: '',
      maxUses: '',
      allowOnHoliday: false,
      stackableWithPromotion: false,
      active: true,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (v: BookingVoucher) => {
    clearError();
    setEditingVoucher(v);
    setForm({
      locationId: v.locationId,
      spaceId: v.spaceId || '',
      code: v.code,
      name: v.name,
      discountType: v.discountType,
      discountValue: String(v.discountValue),
      maxDiscountAmount: v.maxDiscountAmount != null ? String(v.maxDiscountAmount) : '',
      minSubtotal: String(v.minSubtotal ?? 0),
      minNights: v.minNights ?? 1,
      validFrom: v.validFrom || '',
      validTo: v.validTo || '',
      maxUses: v.maxUses != null ? String(v.maxUses) : '',
      allowOnHoliday: v.allowOnHoliday,
      stackableWithPromotion: v.stackableWithPromotion,
      active: v.active,
    });
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSave) return;
    void (async () => {
      let saved = false;
      const ok = await runMutation(async () => {
        const discountValue = Number(form.discountValue);
        const maxDiscountAmount = form.maxDiscountAmount.trim() ? Number(form.maxDiscountAmount) : null;
        const minSubtotal = form.minSubtotal.trim() ? Number(form.minSubtotal) : 0;
        const maxUses = form.maxUses.trim() ? Math.trunc(Number(form.maxUses)) : null;

        if (!Number.isFinite(discountValue) || discountValue <= 0) {
          throw new Error(vi.messages.invalidInputData);
        }

        await onSave({
          id: editingVoucher?.id ?? null,
          locationId: form.locationId,
          spaceId: form.spaceId || null,
          code: form.code,
          name: form.name,
          discountType: form.discountType,
          discountValue,
          maxDiscountAmount: form.discountType === 'percent' ? maxDiscountAmount : null,
          minSubtotal: Number.isFinite(minSubtotal) ? Math.max(0, minSubtotal) : 0,
          minNights: Math.max(1, Number(form.minNights || 1)),
          validFrom: form.validFrom || null,
          validTo: form.validTo || null,
          maxUses,
          allowOnHoliday: form.allowOnHoliday,
          stackableWithPromotion: form.stackableWithPromotion,
          active: form.active,
        });
        saved = true;
        setIsModalOpen(false);
      });
      if (ok && saved) onNotice({ tone: 'success', text: vi.screens.pricing.daLuuVoucher });
    })();
  };

  const handleConfirmDelete = async () => {
    if (!deletingVoucher || !onDelete) return;
    let deleted = false;
    const ok = await runMutation(async () => {
      await onDelete(deletingVoucher.id);
      deleted = true;
      setDeletingVoucher(null);
    });
    if (ok && deleted) onNotice({ tone: 'success', text: vi.screens.pricing.daXoaVoucher });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Ticket aria-hidden="true" className="h-4 w-4 text-indigo-600 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900">{vi.screens.pricing.voucherTitle}</h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-600 break-words">{vi.screens.pricing.voucherSubtitle}</p>
        </div>
        <button
          type="button"
          disabled={mutationPending || !canCreateAny}
          onClick={openCreateModal}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 disabled:opacity-50"
        >
          <Plus aria-hidden="true" className="h-4 w-4" /> {vi.screens.pricing.themVoucher}
        </button>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:w-80">
          <Search aria-hidden="true" className="absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            aria-label={vi.screens.pricing.timKiemVoucher}
            placeholder={vi.screens.pricing.timKiemVoucher}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
          />
        </div>
        <SearchableSelect
          aria-label={vi.screens.pricing.trangThaiApDung}
          value={filterStatus}
          onChange={(val) => setFilterStatus(val)}
          options={[
            { value: 'all', label: vi.screens.pricing.tatCaVoucher },
            { value: 'active', label: vi.screens.pricing.dangBat },
            { value: 'inactive', label: vi.screens.pricing.dangTat },
          ]}
          className="min-h-11 w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <ul className="divide-y divide-slate-100 md:hidden" aria-label={vi.screens.pricing.voucherTitle}>
          {filteredVouchers.length === 0 ? (
            <li className="p-4">
              <EmptyState
                compact
                title={vi.screens.pricing.khongCoVoucher}
                isFiltered={scopedVouchers.length > 0 && Boolean(q || filterStatus !== 'all')}
                onClearFilters={() => {
                  setSearchQuery('');
                  setFilterStatus('all');
                }}
              />
            </li>
          ) : (
            filteredVouchers.map((v) => {
              const loc = locations.find((l) => l.id === v.locationId);
              const sp = v.spaceId ? spaces.find((s) => s.id === v.spaceId) : undefined;
              const canManage = canManageAtLocation(v.locationId);
              return (
                <li key={v.id} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700 border border-indigo-200">
                          {v.code}
                        </span>
                        <span className="text-sm font-semibold text-slate-900 break-words">{v.name}</span>
                      </div>
                      <div className="mt-1 text-xs text-slate-600 break-words">
                        {loc?.name} · {sp ? `${sp.name} (${sp.code})` : vi.screens.pricing.toanCoSo}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                        v.active
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-slate-100 text-slate-600'
                      }`}
                    >
                      {v.active ? vi.screens.pricing.dangBat : vi.screens.pricing.dangTat}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
                    <span className="font-semibold text-slate-900">{formatDiscountSummary(v)}</span>
                    {v.minSubtotal > 0 && <span>{vi.screens.pricing.donTuNgan(formatCurrency(v.minSubtotal))}</span>}
                    {v.minNights > 1 && <span>{vi.screens.pricing.toiThieuDem(v.minNights)}</span>}
                    <span>
                      {vi.screens.pricing.luotSuDung}: {v.usedCount}/{v.maxUses ?? vi.screens.pricing.khongGioiHan}
                    </span>
                  </div>
                  {canManage && (
                    <div className="flex justify-end gap-2 pt-1">
                      {onSave && (
                        <button
                          type="button"
                          disabled={mutationPending}
                          onClick={() => openEditModal(v)}
                          className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Edit2 aria-hidden="true" className="h-3.5 w-3.5" /> {vi.common.edit}
                        </button>
                      )}
                      {onDelete && (
                        <button
                          type="button"
                          disabled={mutationPending}
                          onClick={() => {
                            clearError();
                            setDeletingVoucher(v);
                          }}
                          className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 aria-hidden="true" className="h-3.5 w-3.5" /> {vi.screens.pricing.xoaAction}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })
          )}
        </ul>

        <div className="hidden overflow-x-auto overscroll-x-contain md:block">
          <table className="min-w-[900px] w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <th className="px-4 py-3">{vi.screens.pricing.maVoucherCode.replace(' *', '')}</th>
                <th className="px-4 py-3">{vi.screens.pricing.phamViApDung}</th>
                <th className="px-4 py-3">{vi.screens.pricing.giaTriGiam.replace(' *', '')}</th>
                <th className="px-4 py-3">{vi.screens.pricing.luotSuDung}</th>
                <th className="px-4 py-3">{vi.screens.pricing.trangThaiApDung}</th>
                <th className="px-4 py-3 text-right">{vi.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredVouchers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-4">
                    <EmptyState
                      compact
                      title={vi.screens.pricing.khongCoVoucher}
                      isFiltered={scopedVouchers.length > 0 && Boolean(q || filterStatus !== 'all')}
                      onClearFilters={() => {
                        setSearchQuery('');
                        setFilterStatus('all');
                      }}
                    />
                  </td>
                </tr>
              ) : (
                filteredVouchers.map((v) => {
                  const loc = locations.find((l) => l.id === v.locationId);
                  const sp = v.spaceId ? spaces.find((s) => s.id === v.spaceId) : undefined;
                  const canManage = canManageAtLocation(v.locationId);
                  return (
                    <tr key={v.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3">
                        <span className="inline-block rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono font-bold text-indigo-700">
                          {v.code}
                        </span>
                        <div className="mt-1 font-medium text-slate-900 break-words">{v.name}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{loc?.name}</div>
                        <div className="text-xs text-slate-500">
                          {sp ? `${sp.name} (${sp.code})` : vi.screens.pricing.toanCoSo}
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <div className="font-bold text-slate-900">{formatDiscountSummary(v)}</div>
                        <div className="text-xs text-slate-500">
                          {v.minSubtotal > 0 ? vi.screens.pricing.donTuNgan(formatCurrency(v.minSubtotal)) : ''}
                          {v.minSubtotal > 0 && v.minNights > 1 ? ' · ' : ''}
                          {v.minNights > 1 ? vi.screens.pricing.toiThieuDem(v.minNights) : ''}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {v.allowOnHoliday ? vi.screens.pricing.apDungNgayLe : vi.screens.pricing.khongDungNgayLe} ·{' '}
                          {v.stackableWithPromotion ? vi.screens.pricing.coCongDonKm : vi.screens.pricing.khongCongDonKm}
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {v.usedCount} / {v.maxUses ?? vi.screens.pricing.khongGioiHan}
                        </div>
                        <div className="text-xs text-slate-500">
                          {v.validFrom || v.validTo
                            ? `${v.validFrom ? formatDate(v.validFrom) : '—'} – ${v.validTo ? formatDate(v.validTo) : '—'}`
                            : vi.screens.pricing.luonHieuLuc}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            v.active
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 bg-slate-100 text-slate-600'
                          }`}
                        >
                          {v.active ? vi.screens.pricing.dangBat : vi.screens.pricing.dangTat}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canManage && (
                          <div className="inline-flex items-center justify-end gap-2">
                            {onSave && (
                              <button
                                type="button"
                                disabled={mutationPending}
                                onClick={() => openEditModal(v)}
                                className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                              >
                                <Edit2 aria-hidden="true" className="h-3.5 w-3.5" /> {vi.common.edit}
                              </button>
                            )}
                            {onDelete && (
                              <button
                                type="button"
                                disabled={mutationPending}
                                onClick={() => {
                                  clearError();
                                  setDeletingVoucher(v);
                                }}
                                className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                              >
                                <Trash2 aria-hidden="true" className="h-3.5 w-3.5" /> {vi.screens.pricing.xoaAction}
                              </button>
                            )}
                          </div>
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

      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          clearError();
          setIsModalOpen(false);
        }}
        title={editingVoucher ? vi.screens.pricing.suaVoucher : vi.screens.pricing.themVoucher}
        subtitle={vi.screens.pricing.voucherSubtitle}
        maxWidth="2xl"
        error={mutationError}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="voucher-location" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.common.location} *
              </label>
              <SearchableSelect
                id="voucher-location"
                required
                disabled={Boolean(editingVoucher || currentLocationId)}
                value={form.locationId}
                onChange={(locationId) => setForm((prev) => ({ ...prev, locationId, spaceId: '' }))}
                options={(editingVoucher ? locations : manageableLocations).map((loc) => ({
                  value: loc.id,
                  label: `${loc.name} (${loc.code})`,
                  keywords: loc.code,
                }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="voucher-space" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.phamViApDung}
              </label>
              <SearchableSelect
                id="voucher-space"
                value={form.spaceId}
                onChange={(spaceId) => setForm((prev) => ({ ...prev, spaceId }))}
                options={[
                  { value: '', label: vi.screens.pricing.tatCaPhongCoSo },
                  ...formSpaces.map((sp) => ({
                    value: sp.id,
                    label: `${sp.name} (${sp.code})`,
                    keywords: sp.code,
                  })),
                ]}
                className={fieldClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="voucher-code" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.maVoucherCode}
              </label>
              <input
                id="voucher-code"
                type="text"
                required
                value={form.code}
                onChange={(e) => setForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                placeholder={vi.screens.pricing.viDuMaVoucher}
                className={`${fieldClass} font-mono uppercase`}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="voucher-name" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.tenChuongTrinh}
              </label>
              <input
                id="voucher-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder={vi.screens.pricing.viDuTenVoucher}
                className={fieldClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="voucher-discount-type" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.loaiGiamGia}
              </label>
              <SearchableSelect
                id="voucher-discount-type"
                value={form.discountType}
                onChange={(val) => setForm((prev) => ({ ...prev, discountType: val as VoucherDiscountType }))}
                options={[
                  { value: 'percent', label: vi.screens.pricing.giamTheoPhanTram },
                  { value: 'fixed_amount', label: vi.screens.pricing.giamSoTienCoDinh },
                ]}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="voucher-discount-value" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.giaTriGiam}
              </label>
              <input
                id="voucher-discount-value"
                type="number"
                required
                min={1}
                step="any"
                value={form.discountValue}
                onChange={(e) => setForm((prev) => ({ ...prev, discountValue: e.target.value }))}
                className={`${fieldClass} font-mono tabular-nums`}
              />
            </div>
            {form.discountType === 'percent' && (
              <div>
                <label htmlFor="voucher-max-discount" className="mb-1 block text-xs font-semibold text-slate-700">
                  {vi.screens.pricing.giamToiDa}
                </label>
                <input
                  id="voucher-max-discount"
                  type="number"
                  min={0}
                  step="any"
                  value={form.maxDiscountAmount}
                  onChange={(e) => setForm((prev) => ({ ...prev, maxDiscountAmount: e.target.value }))}
                  className={`${fieldClass} font-mono tabular-nums`}
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="voucher-min-subtotal" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.donToiThieu}
              </label>
              <input
                id="voucher-min-subtotal"
                type="number"
                min={0}
                step="any"
                value={form.minSubtotal}
                onChange={(e) => setForm((prev) => ({ ...prev, minSubtotal: e.target.value }))}
                className={`${fieldClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="voucher-min-nights" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.soDemToiThieu}
              </label>
              <input
                id="voucher-min-nights"
                type="number"
                min={1}
                value={form.minNights}
                onChange={(e) => setForm((prev) => ({ ...prev, minNights: Number(e.target.value) }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="voucher-max-uses" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.soLuotToiDa}
              </label>
              <input
                id="voucher-max-uses"
                type="number"
                min={1}
                value={form.maxUses}
                onChange={(e) => setForm((prev) => ({ ...prev, maxUses: e.target.value }))}
                className={fieldClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="voucher-valid-from" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.hieuLucTuNgay}
              </label>
              <input
                id="voucher-valid-from"
                type="date"
                value={form.validFrom}
                onChange={(e) => setForm((prev) => ({ ...prev, validFrom: e.target.value }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="voucher-valid-to" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.hieuLucDenNgay}
              </label>
              <input
                id="voucher-valid-to"
                type="date"
                min={form.validFrom || undefined}
                value={form.validTo}
                onChange={(e) => setForm((prev) => ({ ...prev, validTo: e.target.value }))}
                className={fieldClass}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-700">{vi.screens.pricing.choPhepNgayLe}</span>
              <button
                type="button"
                role="switch"
                aria-label={vi.screens.pricing.choPhepNgayLe}
                aria-checked={form.allowOnHoliday}
                onClick={() => setForm((prev) => ({ ...prev, allowOnHoliday: !prev.allowOnHoliday }))}
                className={`min-h-11 shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  form.allowOnHoliday
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {form.allowOnHoliday ? vi.screens.locations.bat : vi.screens.locations.tat}
              </button>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-700">{vi.screens.pricing.congDonKhuyenMai}</span>
              <button
                type="button"
                role="switch"
                aria-label={vi.screens.pricing.congDonKhuyenMai}
                aria-checked={form.stackableWithPromotion}
                onClick={() => setForm((prev) => ({ ...prev, stackableWithPromotion: !prev.stackableWithPromotion }))}
                className={`min-h-11 shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  form.stackableWithPromotion
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {form.stackableWithPromotion ? vi.screens.locations.bat : vi.screens.locations.tat}
              </button>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-700">{vi.screens.pricing.dangKichHoat}</span>
              <button
                type="button"
                role="switch"
                aria-label={vi.screens.pricing.dangKichHoat}
                aria-checked={form.active}
                onClick={() => setForm((prev) => ({ ...prev, active: !prev.active }))}
                className={`min-h-11 shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  form.active
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {form.active ? vi.screens.locations.bat : vi.screens.locations.tat}
              </button>
            </div>
          </div>

          <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-sm sm:static sm:mx-0 sm:flex-row sm:justify-end sm:bg-white sm:p-0 sm:pt-4 sm:backdrop-blur-none">
            <button
              type="button"
              disabled={mutationPending}
              onClick={() => {
                clearError();
                setIsModalOpen(false);
              }}
              className="min-h-11 w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:w-auto"
            >
              {vi.common.cancel}
            </button>
            <button
              type="submit"
              disabled={mutationPending}
              className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-50 sm:w-auto"
            >
              {mutationPending ? vi.common.saving : vi.common.save}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deletingVoucher)}
        onClose={() => {
          if (!mutationPending) {
            clearError();
            setDeletingVoucher(null);
          }
        }}
        onConfirm={handleConfirmDelete}
        title={vi.screens.pricing.xoaVoucherTitle}
        message={deletingVoucher ? vi.screens.pricing.xoaVoucherMessage(deletingVoucher.code) : ''}
        tone="danger"
        pending={mutationPending}
        error={mutationError}
      />
    </div>
  );
};
