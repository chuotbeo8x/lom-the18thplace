import { useMutation } from '../../hooks/useMutation';
import { canCreateLocation, canUpdateLocationAtLocation } from '../../services/permissionService';
import { assertEditSnapshotCurrent } from '../../services/editSnapshotGuard';
import { sanitizeImageUrl } from '../../services/imageUrl';
import { stayTimesInOrder } from '../../services/bookingDefaults';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { EmptyState } from '../common/EmptyState';
import { Modal } from '../common/Modal';
import { Notice, type NoticeMessage } from '../common/Notice';
import { SearchableSelect } from '../common/SearchableSelect';
import { vi } from '../../locales/vi';
import { Plus, Search, MapPin, Clock, ArrowRight, Edit2, Users, Layers, Building2, Globe } from 'lucide-react';
import { Location } from '../../types';

const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

function formatWeekendDaysLabel(days?: number[]): string {
  const list = (days?.length ? days : [5, 6])
    .filter((d) => d >= 1 && d <= 7)
    .sort((a, b) => a - b)
    .map((d) => vi.screens.pricing.dayShort[d - 1]);
  return list.length > 0 ? list.join(', ') : vi.common.none;
}

export const LocationsView: React.FC<{
  onOpenWorkspace: (locationId: string) => void;
}> = ({ onOpenWorkspace }) => {
  const { organization, currentUser, locations, spaces, people, addLocation, updateLocation } = useApp();
  const { runMutation, mutationPending, mutationError, clearError } = useMutation();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<Location | null>(null);
  const [notice, setNotice] = useState<NoticeMessage | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    code: '',
    type: 'Villa / Homestay',
    description: '',
    address: '',
    contactPhone: '',
    contactEmail: '',
    coverImage: '',
    timezone: 'Asia/Ho_Chi_Minh',
    defaultCheckInTime: '14:00',
    defaultCheckOutTime: '12:00',
    status: 'active' as Location['status'],
    managerIds: [] as string[],
    publicBookable: false,
    weekendDays: [5, 6] as number[],
  });

  const filteredLocations = locations.filter((loc) => {
    const matchesSearch =
      loc.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      loc.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      loc.address.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = filterStatus === 'all' || loc.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const handleOpenCreateModal = () => {
    if (!canCreateLocation(currentUser)) return;
    clearError();
    setEditingLocation(null);
    setFormData({
      name: '',
      code: '',
      type: 'Villa / Homestay',
      description: '',
      address: '',
      contactPhone: '',
      contactEmail: '',
      coverImage: '',
      timezone: 'Asia/Ho_Chi_Minh',
      defaultCheckInTime: '14:00',
      defaultCheckOutTime: '12:00',
      status: 'active',
      managerIds: [],
      publicBookable: false,
      weekendDays: [5, 6],
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (loc: Location) => {
    if (!canUpdateLocationAtLocation(currentUser, loc.id)) return;
    clearError();
    setEditingLocation(loc);
    setFormData({
      name: loc.name,
      code: loc.code,
      type: loc.type,
      description: loc.description,
      address: loc.address,
      contactPhone: loc.contactPhone || '',
      contactEmail: loc.contactEmail || '',
      coverImage: loc.coverImage || '',
      timezone: loc.timezone,
      defaultCheckInTime: loc.defaultCheckInTime,
      defaultCheckOutTime: loc.defaultCheckOutTime,
      status: loc.status,
      managerIds: loc.managerIds,
      publicBookable: Boolean(loc.publicBookable ?? false),
      weekendDays: loc.weekendDays?.length ? [...loc.weekendDays] : [5, 6],
    });
    setIsModalOpen(true);
  };

  const toggleWeekendDay = (day: number) => {
    setFormData((prev) => {
      const exists = prev.weekendDays.includes(day);
      const next = exists
        ? prev.weekendDays.filter((d) => d !== day)
        : [...prev.weekendDays, day].sort((a, b) => a - b);
      return { ...prev, weekendDays: next };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void (async () => {
      let submitted = false;
      const isEdit = Boolean(editingLocation);
      const ok = await runMutation(async () => {
        if (!formData.name || !formData.code) return;
        if (!stayTimesInOrder(formData.defaultCheckInTime, formData.defaultCheckOutTime)) {
          throw new Error(vi.messages.stayTimesReversed);
        }
        const safeCoverImage = sanitizeImageUrl(formData.coverImage) || '';

        if (editingLocation) {
          if (!canUpdateLocationAtLocation(currentUser, editingLocation.id)) return;
          assertEditSnapshotCurrent(editingLocation, locations.find((location) => location.id === editingLocation.id), vi.screens.locations.diaDiem);
          await updateLocation({
            ...editingLocation,
            ...formData,
            coverImage: safeCoverImage,
          });
        } else {
          if (!canCreateLocation(currentUser)) return;
          await addLocation({
            organizationId: organization.id,
            ...formData,
            coverImage: safeCoverImage,
          });
        }
        submitted = true;
        setIsModalOpen(false);
      });
      if (ok && submitted) {
        setNotice({ tone: 'success', text: isEdit ? vi.screens.locations.daCapNhatCoSo : vi.screens.locations.daTaoCoSo });
      }
    })();
  };

  const fieldClass = 'min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs';

  return (
    <div className="space-y-6 pb-12">
      {mutationError && !isModalOpen && <p role="alert" className="break-words text-sm text-rose-700">{mutationError}</p>}
      <Notice notice={notice} onDismiss={() => setNotice(null)} />

      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
            <Building2 aria-hidden="true" className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">{vi.locations.title}</h1>
            <p className="mt-0.5 break-words text-xs tabular-nums text-slate-600">{vi.screens.locations.quanLyCoSoVat}{locations.length}{vi.screens.locations.diaDiem2}</p>
          </div>
        </div>
        {canCreateLocation(currentUser) && (
          <button
            disabled={mutationPending}
            onClick={handleOpenCreateModal}
            className="flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 sm:w-auto"
          >
            <Plus className="h-4 w-4" /> {vi.locations.addLocation}
          </button>
        )}
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
          <input aria-label={vi.locations.searchPlaceholder}
            type="text"
            placeholder={vi.locations.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
          />
        </div>

        <div className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-2 sm:flex sm:w-auto">
          <span className="text-xs font-medium text-slate-500">{vi.locations.status}:</span>
          <SearchableSelect
            aria-label={vi.screens.locations.locTheoTrangThai}
            value={filterStatus}
            onChange={(val) => setFilterStatus(val)}
            options={[
              { value: 'all', label: vi.filters.allStatuses },
              { value: 'active', label: vi.statuses.active },
              { value: 'maintenance', label: vi.statuses.maintenance },
              { value: 'inactive', label: vi.statuses.inactive },
            ]}
            className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 lg:gap-6">
        {filteredLocations.map((loc) => {
          const locSpaces = spaces.filter((s) => s.locationId === loc.id);
          const managers = people.filter((p) => loc.managerIds.includes(p.id));
          const canEdit = canUpdateLocationAtLocation(currentUser, loc.id);

          return (
            <div
              key={loc.id}
              className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs transition-all hover:border-slate-300"
            >
              <div className="relative h-40 overflow-hidden bg-slate-100">
                {sanitizeImageUrl(loc.coverImage) ? (
                  <img
                    src={sanitizeImageUrl(loc.coverImage)}
                    alt={loc.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 to-slate-700 text-slate-200">
                    <Building2 className="h-12 w-12 opacity-60" aria-hidden="true" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-900/70 via-slate-900/20 to-transparent" />
                <div className="absolute right-3 top-3 flex max-w-[calc(100%-1.5rem)] items-center gap-2">
                  <Badge status={loc.status} size="sm" />
                </div>
                <div className="absolute bottom-3 left-3 right-3 min-w-0 text-white">
                  <span className="inline-block max-w-full truncate rounded bg-black/40 px-2 py-0.5 font-mono text-xs uppercase tracking-wider backdrop-blur-xs">
                    {loc.code}
                  </span>
                  <h3 className="mt-1 break-words text-base font-bold leading-snug text-white drop-shadow-xs">
                    {loc.name}
                  </h3>
                </div>
              </div>

              <div className="min-w-0 flex-1 space-y-3 p-4">
                <p className="break-words text-xs text-slate-600 line-clamp-2">{loc.description}</p>

                <div className="space-y-2 text-xs text-slate-600">
                  <div className="flex min-w-0 items-start gap-1.5 text-slate-600">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden="true" />
                    <span className="min-w-0 break-words">{loc.address}</span>
                  </div>
                  <div className="flex min-w-0 items-start gap-1.5 text-slate-600">
                    <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden="true" />
                    <span className="min-w-0 break-words tabular-nums">
                      {vi.locations.checkInTime} {loc.defaultCheckInTime} • {vi.locations.checkOutTime} {loc.defaultCheckOutTime} ({loc.timezone})
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-slate-600">
                    <Globe className="h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden="true" />
                    <span className={`font-semibold ${loc.publicBookable ? 'text-emerald-700' : 'text-slate-600'}`}>
                      {loc.publicBookable ? vi.screens.locations.onlineDangBat : vi.screens.locations.onlineDangTat}
                    </span>
                    <span>•</span>
                    <span className="tabular-nums">
                      {vi.screens.locations.cuoiTuanLabel} {formatWeekendDaysLabel(loc.weekendDays)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 border-t border-slate-100 pt-2 text-xs text-slate-600 min-[430px]:grid-cols-2 min-[430px]:items-start">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Layers className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
                    <span className="font-semibold tabular-nums text-slate-900">{locSpaces.length}</span>
                    <span className="text-slate-600">{vi.locations.spacesCount}</span>
                  </div>

                  <div className="flex min-w-0 items-start gap-1 min-[430px]:justify-end">
                    <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" aria-hidden="true" />
                    <span className="min-w-0 break-words text-xs text-slate-600 min-[430px]:text-right">
                      {managers.length > 0 ? managers.map((m) => m.name).join(', ') : vi.locations.noManager}
                    </span>
                  </div>
                </div>
              </div>

              <div className={`grid grid-cols-1 gap-2 border-t border-slate-100 bg-slate-50 p-3 ${canEdit ? 'min-[430px]:grid-cols-2' : ''}`}>
                {canEdit && (
                  <button
                    disabled={mutationPending}
                    onClick={() => handleOpenEditModal(loc)}
                    className="flex min-h-11 w-full items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900"
                  >
                    <Edit2 className="h-3.5 w-3.5" /> {vi.common.edit}
                  </button>
                )}
                <button
                  onClick={() => onOpenWorkspace(loc.id)}
                  className="flex min-h-11 w-full items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700"
                >
                  {vi.locations.openWorkspace} <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {filteredLocations.length === 0 && (
        <EmptyState
          title={vi.empty.noLocations}
          isFiltered={locations.length > 0 && Boolean(searchQuery.trim() || filterStatus !== 'all')}
          onClearFilters={() => {
            setSearchQuery('');
            setFilterStatus('all');
          }}
          actionLabel={canCreateLocation(currentUser) ? vi.locations.addLocation : undefined}
          onAction={canCreateLocation(currentUser) ? handleOpenCreateModal : undefined}
        />
      )}

      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          clearError();
          setIsModalOpen(false);
        }}
        title={editingLocation ? vi.locations.modal.editTitle : vi.locations.addLocation}
        subtitle={vi.locations.modal.editSubtitle}
        maxWidth="2xl"
        error={mutationError}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="locations-view-field-1" className="mb-1 block text-xs font-semibold text-slate-700">{vi.locations.modal.name}</label>
              <input id="locations-view-field-1"
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                placeholder={vi.screens.locations.viDuVillaPinecrestHill}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="locations-view-field-2" className="mb-1 block text-xs font-semibold text-slate-700">{vi.locations.modal.code}</label>
              <input id="locations-view-field-2"
                type="text"
                required
                value={formData.code}
                onChange={(e) => setFormData((prev) => ({ ...prev, code: e.target.value }))}
                placeholder={vi.screens.locations.viDuPinVilla}
                className={`${fieldClass} font-mono uppercase`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="locations-view-field-3" className="mb-1 block text-xs font-semibold text-slate-700">{vi.locations.modal.type}</label>
              <SearchableSelect
                id="locations-view-field-3"
                value={formData.type}
                onChange={(val) => setFormData((prev) => ({ ...prev, type: val }))}
                options={[
                  { value: 'Villa / Homestay', label: 'Villa / Homestay' },
                  { value: 'Shared Workspace & Event Space', label: vi.screens.locations.khongGianLamViecSu },
                  { value: 'Shared House / Co-Living', label: vi.screens.locations.nhaChiaSeCoLiving },
                  { value: 'Private Property & Grounds', label: vi.screens.locations.batDongSanTuNhan },
                  { value: 'Commercial Facility', label: vi.screens.locations.coSoThuongMai },
                ]}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="locations-view-field-4" className="mb-1 block text-xs font-semibold text-slate-700">{vi.locations.modal.status}</label>
              <SearchableSelect
                id="locations-view-field-4"
                value={formData.status}
                onChange={(val) => setFormData((prev) => ({ ...prev, status: val as Location['status'] }))}
                options={[
                  { value: 'active', label: vi.statuses.active },
                  { value: 'maintenance', label: vi.statuses.maintenance },
                  { value: 'inactive', label: vi.statuses.inactive },
                ]}
                className={fieldClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="locations-view-field-5" className="mb-1 block text-xs font-semibold text-slate-700">{vi.locations.modal.address}</label>
            <input id="locations-view-field-5"
              type="text"
              value={formData.address}
              onChange={(e) => setFormData((prev) => ({ ...prev, address: e.target.value }))}
              placeholder={vi.screens.locations.diaChiChiTietPhuong}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="locations-view-field-6" className="mb-1 block text-xs font-semibold text-slate-700">{vi.locations.modal.description}</label>
            <textarea id="locations-view-field-6"
              rows={2}
              value={formData.description}
              onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
              placeholder={vi.screens.locations.tongQuanVeBatDong}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="locations-view-field-7" className="mb-1 block text-xs font-semibold text-slate-700">{vi.locations.modal.timezone}</label>
              <input id="locations-view-field-7"
                type="text"
                value={formData.timezone}
                onChange={(e) => setFormData((prev) => ({ ...prev, timezone: e.target.value }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="locations-view-field-8" className="mb-1 block text-xs font-semibold text-slate-700">{vi.locations.modal.checkInTime}</label>
              <input id="locations-view-field-8"
                type="time"
                value={formData.defaultCheckInTime}
                onChange={(e) => setFormData((prev) => ({ ...prev, defaultCheckInTime: e.target.value }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="locations-view-field-9" className="mb-1 block text-xs font-semibold text-slate-700">{vi.locations.modal.checkOutTime}</label>
              <input id="locations-view-field-9"
                type="time"
                value={formData.defaultCheckOutTime}
                onChange={(e) => setFormData((prev) => ({ ...prev, defaultCheckOutTime: e.target.value }))}
                className={fieldClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="locations-view-field-10" className="mb-1 block text-xs font-semibold text-slate-700">{vi.locations.modal.coverImage}</label>
            <input id="locations-view-field-10"
              type="text"
              value={formData.coverImage}
              onChange={(e) => setFormData((prev) => ({ ...prev, coverImage: e.target.value }))}
              className={fieldClass}
            />
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800">{vi.screens.locations.moDatTrucTuyen}</div>
                <p className="mt-0.5 text-xs text-slate-600">{vi.screens.locations.moDatTrucTuyenMoTa}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-label={vi.screens.locations.moDatTrucTuyen}
                aria-checked={formData.publicBookable}
                onClick={() => setFormData((prev) => ({ ...prev, publicBookable: !prev.publicBookable }))}
                className={`min-h-11 shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  formData.publicBookable
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {formData.publicBookable ? vi.screens.locations.bat : vi.screens.locations.tat}
              </button>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700">{vi.screens.locations.ngayCuoiTuan}</div>
              <p className="mt-0.5 mb-2 text-xs text-slate-600">{vi.screens.locations.ngayCuoiTuanGoiY}</p>
              <div className="flex flex-wrap gap-2">
                {ISO_WEEKDAYS.map((day) => {
                  const selected = formData.weekendDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleWeekendDay(day)}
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
              disabled={mutationPending}
              type="submit"
              className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-50 sm:w-auto"
            >
              {mutationPending ? vi.common.saving : editingLocation ? vi.common.save : vi.locations.addLocation}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};