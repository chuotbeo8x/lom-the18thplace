import React, { useState } from 'react';
import { CalendarRange, Edit2, Plus, Search, Trash2 } from 'lucide-react';
import { useMutation } from '../../../hooks/useMutation';
import { formatCurrency, formatDate, vi } from '../../../locales/vi';
import type { UpsertSpaceRateRuleInput } from '../../../services/supabaseOperationalActions';
import type { Location, RateAdjustmentType, Space, SpaceRateRule, SpaceRateRuleType } from '../../../types';
import { ConfirmDialog } from '../../common/ConfirmDialog';
import { EmptyState } from '../../common/EmptyState';
import { Modal } from '../../common/Modal';
import type { NoticeMessage } from '../../common/Notice';
import { SearchableSelect } from '../../common/SearchableSelect';

const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

interface RateRulesTabProps {
  locations: Location[];
  spaces: Space[];
  rules: SpaceRateRule[];
  currentLocationId: string | null;
  canManageAtLocation: (locationId: string) => boolean;
  onSave?: (input: UpsertSpaceRateRuleInput) => Promise<string>;
  onDelete?: (ruleId: string) => Promise<void>;
  onNotice: (notice: NoticeMessage | null) => void;
}

const fieldClass =
  'min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs';

function ruleTypeBadge(ruleType: SpaceRateRuleType): { label: string; cls: string } {
  if (ruleType === 'holiday') {
    return { label: vi.screens.pricing.loaiHoliday, cls: 'bg-amber-50 text-amber-700 border-amber-200' };
  }
  if (ruleType === 'promotion') {
    return { label: vi.screens.pricing.loaiPromotion, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  return { label: vi.screens.pricing.loaiCustom, cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
}

function formatAdjustmentSummary(rule: SpaceRateRule): string {
  if (rule.adjustmentType === 'fixed_price') {
    return formatCurrency(rule.adjustmentValue);
  }
  if (rule.adjustmentType === 'percent') {
    const sign = rule.adjustmentValue > 0 ? '+' : '';
    return `${sign}${rule.adjustmentValue}%`;
  }
  const sign = rule.adjustmentValue > 0 ? '+' : '';
  return `${sign}${formatCurrency(rule.adjustmentValue)}`;
}

function formatDaysLabel(days?: number[]): string {
  if (!days || days.length === 0 || days.length === 7) return vi.screens.pricing.tatCaCacNgay;
  return [...days]
    .filter((d) => d >= 1 && d <= 7)
    .sort((a, b) => a - b)
    .map((d) => vi.screens.pricing.dayShort[d - 1])
    .join(', ');
}

export const RateRulesTab: React.FC<RateRulesTabProps> = ({
  locations,
  spaces,
  rules,
  currentLocationId,
  canManageAtLocation,
  onSave,
  onDelete,
  onNotice,
}) => {
  const { runMutation, mutationPending, mutationError, clearError } = useMutation();
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<SpaceRateRule | null>(null);
  const [deletingRule, setDeletingRule] = useState<SpaceRateRule | null>(null);

  const manageableLocations = locations.filter((loc) => canManageAtLocation(loc.id));
  const defaultLocId =
    (currentLocationId && manageableLocations.some((l) => l.id === currentLocationId)
      ? currentLocationId
      : manageableLocations[0]?.id) ||
    currentLocationId ||
    locations[0]?.id ||
    '';

  const todayStr = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState<{
    locationId: string;
    spaceId: string;
    name: string;
    ruleType: SpaceRateRuleType;
    startDate: string;
    endDate: string;
    daysOfWeek: number[];
    adjustmentType: RateAdjustmentType;
    adjustmentValue: string;
    minNights: number;
    allowPromotion: boolean;
    priority: number;
    active: boolean;
  }>({
    locationId: defaultLocId,
    spaceId: '',
    name: '',
    ruleType: 'holiday',
    startDate: todayStr,
    endDate: todayStr,
    daysOfWeek: [],
    adjustmentType: 'percent',
    adjustmentValue: '20',
    minNights: 1,
    allowPromotion: false,
    priority: 10,
    active: true,
  });

  const scopedRules = currentLocationId
    ? rules.filter((r) => r.locationId === currentLocationId)
    : rules;

  const q = searchQuery.trim().toLowerCase();
  const filteredRules = scopedRules.filter((rule) => {
    const loc = locations.find((l) => l.id === rule.locationId);
    const sp = rule.spaceId ? spaces.find((s) => s.id === rule.spaceId) : undefined;
    const matchesSearch =
      !q ||
      rule.name.toLowerCase().includes(q) ||
      (loc?.name.toLowerCase().includes(q) ?? false) ||
      (sp?.name.toLowerCase().includes(q) ?? false);
    const matchesType = filterType === 'all' || rule.ruleType === filterType;
    return matchesSearch && matchesType;
  });

  const canCreateAny = Boolean(onSave) && manageableLocations.length > 0;
  const formSpaces = spaces.filter((s) => s.locationId === form.locationId);

  const openCreateModal = () => {
    clearError();
    setEditingRule(null);
    setForm({
      locationId: defaultLocId,
      spaceId: '',
      name: '',
      ruleType: 'holiday',
      startDate: todayStr,
      endDate: todayStr,
      daysOfWeek: [],
      adjustmentType: 'percent',
      adjustmentValue: '20',
      minNights: 1,
      allowPromotion: false,
      priority: 10,
      active: true,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (rule: SpaceRateRule) => {
    clearError();
    setEditingRule(rule);
    const displayValue =
      rule.ruleType === 'promotion' && rule.adjustmentType !== 'fixed_price'
        ? Math.abs(rule.adjustmentValue)
        : rule.adjustmentValue;
    setForm({
      locationId: rule.locationId,
      spaceId: rule.spaceId || '',
      name: rule.name,
      ruleType: rule.ruleType,
      startDate: rule.startDate,
      endDate: rule.endDate,
      daysOfWeek: rule.daysOfWeek ? [...rule.daysOfWeek] : [],
      adjustmentType: rule.adjustmentType,
      adjustmentValue: String(displayValue),
      minNights: rule.minNights,
      allowPromotion: rule.allowPromotion,
      priority: rule.priority,
      active: rule.active,
    });
    setIsModalOpen(true);
  };

  const toggleDay = (day: number) => {
    setForm((prev) => {
      const exists = prev.daysOfWeek.includes(day);
      const next = exists
        ? prev.daysOfWeek.filter((d) => d !== day)
        : [...prev.daysOfWeek, day].sort((a, b) => a - b);
      return { ...prev, daysOfWeek: next };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSave) return;
    void (async () => {
      let saved = false;
      const ok = await runMutation(async () => {
        const rawValue = Number(form.adjustmentValue);
        if (!Number.isFinite(rawValue)) {
          throw new Error(vi.messages.invalidInputData);
        }
        const normalizedValue =
          form.ruleType === 'promotion' && form.adjustmentType !== 'fixed_price'
            ? -Math.abs(rawValue)
            : rawValue;

        await onSave({
          id: editingRule?.id ?? null,
          locationId: form.locationId,
          spaceId: form.spaceId || null,
          name: form.name,
          ruleType: form.ruleType,
          startDate: form.startDate,
          endDate: form.endDate,
          daysOfWeek: form.daysOfWeek.length > 0 ? form.daysOfWeek : null,
          adjustmentType: form.adjustmentType,
          adjustmentValue: normalizedValue,
          minNights: Math.max(1, Number(form.minNights || 1)),
          allowPromotion: form.ruleType === 'promotion' ? false : form.allowPromotion,
          priority: Number(form.priority || 0),
          active: form.active,
        });
        saved = true;
        setIsModalOpen(false);
      });
      if (ok && saved) onNotice({ tone: 'success', text: vi.screens.pricing.daLuuQuyTac });
    })();
  };

  const handleConfirmDelete = async () => {
    if (!deletingRule || !onDelete) return;
    let deleted = false;
    const ok = await runMutation(async () => {
      await onDelete(deletingRule.id);
      deleted = true;
      setDeletingRule(null);
    });
    if (ok && deleted) onNotice({ tone: 'success', text: vi.screens.pricing.daXoaQuyTac });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CalendarRange aria-hidden="true" className="h-4 w-4 text-indigo-600 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900">{vi.screens.pricing.quyTacGiaTitle}</h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-600 break-words">{vi.screens.pricing.quyTacGiaSubtitle}</p>
        </div>
        <button
          type="button"
          disabled={mutationPending || !canCreateAny}
          onClick={openCreateModal}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 disabled:opacity-50"
        >
          <Plus aria-hidden="true" className="h-4 w-4" /> {vi.screens.pricing.themQuyTac}
        </button>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:w-80">
          <Search aria-hidden="true" className="absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            aria-label={vi.screens.pricing.timKiemQuyTac}
            placeholder={vi.screens.pricing.timKiemQuyTac}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
          />
        </div>
        <SearchableSelect
          aria-label={vi.screens.pricing.loaiQuyTacLabel}
          value={filterType}
          onChange={(val) => setFilterType(val)}
          options={[
            { value: 'all', label: vi.screens.pricing.tatCaLoaiQuyTac },
            { value: 'holiday', label: vi.screens.pricing.loaiHoliday },
            { value: 'promotion', label: vi.screens.pricing.loaiPromotion },
            { value: 'custom', label: vi.screens.pricing.loaiCustom },
          ]}
          className="min-h-11 w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <ul className="divide-y divide-slate-100 md:hidden" aria-label={vi.screens.pricing.quyTacGiaTitle}>
          {filteredRules.length === 0 ? (
            <li className="p-4">
              <EmptyState
                compact
                title={vi.screens.pricing.khongCoQuyTac}
                isFiltered={scopedRules.length > 0 && Boolean(q || filterType !== 'all')}
                onClearFilters={() => {
                  setSearchQuery('');
                  setFilterType('all');
                }}
              />
            </li>
          ) : (
            filteredRules.map((rule) => {
              const loc = locations.find((l) => l.id === rule.locationId);
              const sp = rule.spaceId ? spaces.find((s) => s.id === rule.spaceId) : undefined;
              const badge = ruleTypeBadge(rule.ruleType);
              const canManage = canManageAtLocation(rule.locationId);
              return (
                <li key={rule.id} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="break-words text-sm font-semibold text-slate-900">{rule.name}</div>
                      <div className="text-xs text-slate-600 break-words">
                        {loc?.name} · {sp ? `${sp.name} (${sp.code})` : vi.screens.pricing.toanCoSo}
                      </div>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
                    <span className="font-semibold text-slate-900">{formatAdjustmentSummary(rule)}</span>
                    <span>
                      {formatDate(rule.startDate)} – {formatDate(rule.endDate)}
                    </span>
                    <span>{formatDaysLabel(rule.daysOfWeek)}</span>
                    {rule.minNights > 1 && <span>{vi.screens.pricing.toiThieuDem(rule.minNights)}</span>}
                    <span className={rule.active ? 'font-semibold text-emerald-700' : 'text-slate-500'}>
                      {rule.active ? vi.screens.pricing.dangBat : vi.screens.pricing.dangTat}
                    </span>
                  </div>
                  {canManage && (
                    <div className="flex justify-end gap-2 pt-1">
                      {onSave && (
                        <button
                          type="button"
                          disabled={mutationPending}
                          onClick={() => openEditModal(rule)}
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
                            setDeletingRule(rule);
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
          <table className="min-w-[860px] w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <th className="px-4 py-3">{vi.screens.pricing.tenQuyTac.replace(' *', '')}</th>
                <th className="px-4 py-3">{vi.screens.pricing.phamViApDung}</th>
                <th className="px-4 py-3">{vi.screens.pricing.tuNgay.replace(' *', '')} / {vi.screens.pricing.denNgay.replace(' *', '')}</th>
                <th className="px-4 py-3">{vi.screens.pricing.giaTriDieuChinh.replace(' *', '')}</th>
                <th className="px-4 py-3">{vi.screens.pricing.trangThaiApDung}</th>
                <th className="px-4 py-3 text-right">{vi.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRules.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-4">
                    <EmptyState
                      compact
                      title={vi.screens.pricing.khongCoQuyTac}
                      isFiltered={scopedRules.length > 0 && Boolean(q || filterType !== 'all')}
                      onClearFilters={() => {
                        setSearchQuery('');
                        setFilterType('all');
                      }}
                    />
                  </td>
                </tr>
              ) : (
                filteredRules.map((rule) => {
                  const loc = locations.find((l) => l.id === rule.locationId);
                  const sp = rule.spaceId ? spaces.find((s) => s.id === rule.spaceId) : undefined;
                  const badge = ruleTypeBadge(rule.ruleType);
                  const canManage = canManageAtLocation(rule.locationId);
                  return (
                    <tr key={rule.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 break-words">{rule.name}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className="text-xs text-slate-500">{vi.screens.pricing.uuTienLabel(rule.priority)}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{loc?.name}</div>
                        <div className="text-xs text-slate-500">
                          {sp ? `${sp.name} (${sp.code})` : vi.screens.pricing.toanCoSo}
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <div className="font-medium text-slate-900">
                          {formatDate(rule.startDate)} – {formatDate(rule.endDate)}
                        </div>
                        <div className="text-xs text-slate-500">{formatDaysLabel(rule.daysOfWeek)}</div>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <div className="font-bold text-slate-900">{formatAdjustmentSummary(rule)}</div>
                        <div className="text-xs text-slate-500">
                          {rule.minNights > 1 ? vi.screens.pricing.toiThieuDem(rule.minNights) : ''}
                          {rule.ruleType !== 'promotion' && (
                            <span>
                              {rule.minNights > 1 ? ' · ' : ''}
                              {rule.allowPromotion ? vi.screens.pricing.coCongDonKm : vi.screens.pricing.khongCongDonKm}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            rule.active
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 bg-slate-100 text-slate-600'
                          }`}
                        >
                          {rule.active ? vi.screens.pricing.dangBat : vi.screens.pricing.dangTat}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canManage && (
                          <div className="inline-flex items-center justify-end gap-2">
                            {onSave && (
                              <button
                                type="button"
                                disabled={mutationPending}
                                onClick={() => openEditModal(rule)}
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
                                  setDeletingRule(rule);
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
        title={editingRule ? vi.screens.pricing.suaQuyTac : vi.screens.pricing.themQuyTac}
        subtitle={vi.screens.pricing.quyTacGiaSubtitle}
        maxWidth="2xl"
        error={mutationError}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="rate-rule-location" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.common.location} *
              </label>
              <SearchableSelect
                id="rate-rule-location"
                required
                disabled={Boolean(editingRule || currentLocationId)}
                value={form.locationId}
                onChange={(locationId) => setForm((prev) => ({ ...prev, locationId, spaceId: '' }))}
                options={(editingRule ? locations : manageableLocations).map((loc) => ({
                  value: loc.id,
                  label: `${loc.name} (${loc.code})`,
                  keywords: loc.code,
                }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="rate-rule-space" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.phamViApDung}
              </label>
              <SearchableSelect
                id="rate-rule-space"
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
            <div className="sm:col-span-2">
              <label htmlFor="rate-rule-name" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.tenQuyTac}
              </label>
              <input
                id="rate-rule-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder={vi.screens.pricing.viDuTenQuyTac}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="rate-rule-type" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.loaiQuyTacLabel}
              </label>
              <SearchableSelect
                id="rate-rule-type"
                value={form.ruleType}
                onChange={(val) => setForm((prev) => ({ ...prev, ruleType: val as SpaceRateRuleType }))}
                options={[
                  { value: 'holiday', label: vi.screens.pricing.loaiHoliday },
                  { value: 'promotion', label: vi.screens.pricing.loaiPromotion },
                  { value: 'custom', label: vi.screens.pricing.loaiCustom },
                ]}
                className={fieldClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="rate-rule-start" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.tuNgay}
              </label>
              <input
                id="rate-rule-start"
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm((prev) => ({ ...prev, startDate: e.target.value }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="rate-rule-end" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.denNgay}
              </label>
              <input
                id="rate-rule-end"
                type="date"
                required
                min={form.startDate || undefined}
                value={form.endDate}
                onChange={(e) => setForm((prev) => ({ ...prev, endDate: e.target.value }))}
                className={fieldClass}
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-xs font-semibold text-slate-700">{vi.screens.pricing.ngayTrongTuanApDung}</div>
            <div className="flex flex-wrap gap-2">
              {ISO_WEEKDAYS.map((day) => {
                const selected = form.daysOfWeek.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleDay(day)}
                    className={`min-h-11 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      selected
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {vi.screens.pricing.dayShort[day - 1]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="rate-rule-adj-type" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.kieuDieuChinh}
              </label>
              <SearchableSelect
                id="rate-rule-adj-type"
                value={form.adjustmentType}
                onChange={(val) => setForm((prev) => ({ ...prev, adjustmentType: val as RateAdjustmentType }))}
                options={[
                  { value: 'fixed_price', label: vi.screens.pricing.dieuChinhFixedPrice },
                  { value: 'percent', label: vi.screens.pricing.dieuChinhPercent },
                  { value: 'fixed_delta', label: vi.screens.pricing.dieuChinhFixedDelta },
                ]}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="rate-rule-adj-value" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.giaTriDieuChinh}
              </label>
              <input
                id="rate-rule-adj-value"
                type="number"
                required
                step="any"
                value={form.adjustmentValue}
                onChange={(e) => setForm((prev) => ({ ...prev, adjustmentValue: e.target.value }))}
                className={`${fieldClass} font-mono tabular-nums`}
              />
              {form.ruleType === 'promotion' && form.adjustmentType !== 'fixed_price' && (
                <p className="mt-1 text-xs text-slate-600">{vi.screens.pricing.giaTriKhuyenMaiGoiY}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="rate-rule-min-nights" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.soDemToiThieu}
              </label>
              <input
                id="rate-rule-min-nights"
                type="number"
                min={1}
                value={form.minNights}
                onChange={(e) => setForm((prev) => ({ ...prev, minNights: Number(e.target.value) }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="rate-rule-priority" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.pricing.doUuTien}
              </label>
              <input
                id="rate-rule-priority"
                type="number"
                value={form.priority}
                onChange={(e) => setForm((prev) => ({ ...prev, priority: Number(e.target.value) }))}
                className={fieldClass}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            {form.ruleType !== 'promotion' && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-700">{vi.screens.pricing.choPhepCongDonKhuyenMai}</span>
                <button
                  type="button"
                  role="switch"
                  aria-label={vi.screens.pricing.choPhepCongDonKhuyenMai}
                  aria-checked={form.allowPromotion}
                  onClick={() => setForm((prev) => ({ ...prev, allowPromotion: !prev.allowPromotion }))}
                  className={`min-h-11 shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    form.allowPromotion
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {form.allowPromotion ? vi.screens.locations.bat : vi.screens.locations.tat}
                </button>
              </div>
            )}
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
        isOpen={Boolean(deletingRule)}
        onClose={() => {
          if (!mutationPending) {
            clearError();
            setDeletingRule(null);
          }
        }}
        onConfirm={handleConfirmDelete}
        title={vi.screens.pricing.xoaQuyTacTitle}
        message={deletingRule ? vi.screens.pricing.xoaQuyTacMessage(deletingRule.name) : ''}
        tone="danger"
        pending={mutationPending}
        error={mutationError}
      />
    </div>
  );
};
