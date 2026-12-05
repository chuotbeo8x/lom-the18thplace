import { useMutation } from '../../hooks/useMutation';
import {
  canManageSpaceDefinition,
  canSetSpaceHousekeepingStatus,
  canSetSpaceOperationalStatus,
} from '../../services/permissionService';
import { assertEditSnapshotCurrent } from '../../services/editSnapshotGuard';
import { sanitizeImageUrl } from '../../services/imageUrl';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { EmptyState } from '../common/EmptyState';
import { effectiveHousekeepingStatus, getPendingBookingTurnoverForSpace } from '../../services/bookingTurnoverPresentation';
import { Modal } from '../common/Modal';
import { Notice, type NoticeMessage } from '../common/Notice';
import { vi, getLocalizedStatus } from '../../locales/vi';
import { Plus, Search, Edit2, SlidersHorizontal, Layers } from 'lucide-react';
import {
  Space,
  SpaceType,
  SpaceOperationalStatus,
  SpaceOccupancyStatus,
  SpaceHousekeepingStatus,
} from '../../types';

export const SpacesView: React.FC = () => {
  const {
    organization,
    currentUser,
    spaces,
    bookings,
    tasks,
    closedTasksSince,
    locations,
    currentLocationId,
    addSpace,
    updateSpace,
    updateSpaceStatuses,
  } = useApp();
  const { runMutation, mutationPending, mutationError, clearError } = useMutation();

  const [notice, setNotice] = useState<NoticeMessage | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterOperational, setFilterOperational] = useState<string>('all');
  const [filterOccupancy, setFilterOccupancy] = useState<string>('all');
  const [filterHousekeeping, setFilterHousekeeping] = useState<string>('all');

  const [isSpaceModalOpen, setIsSpaceModalOpen] = useState(false);
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [selectedSpaceForStatus, setSelectedSpaceForStatus] = useState<Space | null>(null);
  const [editingSpace, setEditingSpace] = useState<Space | null>(null);

  const [statusForm, setStatusForm] = useState<{
    operational: SpaceOperationalStatus;
    housekeeping: SpaceHousekeepingStatus;
  }>({
    operational: 'active',
    housekeeping: 'clean',
  });

  const [spaceFormData, setSpaceFormData] = useState({
    locationId: currentLocationId || (locations[0]?.id || ''),
    name: '',
    code: '',
    type: 'bedroom' as SpaceType,
    description: '',
    capacity: 2,
    floorZone: '',
    images: [] as string[],
    amenitiesStr: vi.screens.spaces.giuongKingDieuHoaWi,
    operationalStatus: 'active' as SpaceOperationalStatus,
    occupancyStatus: 'vacant' as SpaceOccupancyStatus,
    housekeepingStatus: 'clean' as SpaceHousekeepingStatus,
  });

  const scopeSpaces = currentLocationId
    ? spaces.filter((s) => s.locationId === currentLocationId)
    : spaces;
  const availableLocations = currentLocationId
    ? locations.filter((location) => location.id === currentLocationId)
    : locations;

  const filteredSpaces = scopeSpaces.filter((space) => {
    const matchesSearch =
      space.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      space.code.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType = filterType === 'all' || space.type === filterType;
    const matchesOp = filterOperational === 'all' || space.operationalStatus === filterOperational;
    const matchesOcc = filterOccupancy === 'all' || space.occupancyStatus === filterOccupancy;
    // Filter on the state staff see: a room awaiting post-checkout cleaning counts as dirty.
    const shownHousekeeping = effectiveHousekeepingStatus(space.housekeepingStatus, getPendingBookingTurnoverForSpace(space.id, bookings, tasks, closedTasksSince)).status;
    const matchesHk = filterHousekeeping === 'all' || shownHousekeeping === filterHousekeeping;

    return matchesSearch && matchesType && matchesOp && matchesOcc && matchesHk;
  });

  const handleOpenCreateModal = () => {
    clearError();
    setEditingSpace(null);
    setSpaceFormData({
      locationId: currentLocationId || (locations[0]?.id || ''),
      name: '',
      code: '',
      type: 'bedroom',
      description: '',
      capacity: 2,
      floorZone: vi.screens.spaces.tang1,
      images: ['https://images.unsplash.com/photo-1590490360182-c33d57733427?w=600&auto=format&fit=crop&q=80'],
      amenitiesStr: vi.screens.spaces.giuongKingDieuHoaWi,
      operationalStatus: 'active',
      occupancyStatus: 'vacant',
      housekeepingStatus: 'clean',
    });
    setIsSpaceModalOpen(true);
  };

  const handleOpenEditModal = (space: Space) => {
    clearError();
    setEditingSpace(space);
    setSpaceFormData({
      locationId: space.locationId,
      name: space.name,
      code: space.code,
      type: space.type,
      description: space.description,
      capacity: space.capacity,
      floorZone: space.floorZone || '',
      images: space.images,
      amenitiesStr: space.amenities.join(', '),
      operationalStatus: space.operationalStatus,
      occupancyStatus: space.occupancyStatus,
      housekeepingStatus: space.housekeepingStatus,
    });
    setIsSpaceModalOpen(true);
  };

  const handleOpenStatusModal = (space: Space) => {
    clearError();
    const shownHk = effectiveHousekeepingStatus(
      space.housekeepingStatus,
      getPendingBookingTurnoverForSpace(space.id, bookings, tasks, closedTasksSince),
    ).status;
    setSelectedSpaceForStatus(space);
    setStatusForm({
      operational: space.operationalStatus,
      housekeeping: shownHk,
    });
    setIsStatusModalOpen(true);
  };

  const handleSaveStatus = () =>
    void (async () => {
      let saved = false;
      const ok = await runMutation(async () => {
        if (selectedSpaceForStatus) {
          assertEditSnapshotCurrent(selectedSpaceForStatus, spaces.find((space) => space.id === selectedSpaceForStatus.id), vi.common.space);
          const canOperational = canSetSpaceOperationalStatus(currentUser, selectedSpaceForStatus.locationId);
          const canHousekeeping = canSetSpaceHousekeepingStatus(currentUser, selectedSpaceForStatus.locationId);
          const shownHk = effectiveHousekeepingStatus(
            selectedSpaceForStatus.housekeepingStatus,
            getPendingBookingTurnoverForSpace(selectedSpaceForStatus.id, bookings, tasks, closedTasksSince),
          ).status;
          const nextOperational = canOperational && statusForm.operational !== selectedSpaceForStatus.operationalStatus
            ? statusForm.operational
            : undefined;
          const nextHousekeeping = canHousekeeping && (
            statusForm.housekeeping !== selectedSpaceForStatus.housekeepingStatus ||
            statusForm.housekeeping !== shownHk
          )
            ? statusForm.housekeeping
            : undefined;
          if (nextOperational !== undefined || nextHousekeeping !== undefined) {
            await updateSpaceStatuses(
              selectedSpaceForStatus.id,
              nextOperational,
              undefined,
              nextHousekeeping,
            );
            saved = true;
          }
        }
        setIsStatusModalOpen(false);
      });
      if (ok && saved) setNotice({ tone: 'success', text: vi.messages.saveSuccess });
    })();

  const handleSpaceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void (async () => {
      let saved = false;
      const ok = await runMutation(async () => {
        if (!spaceFormData.name || !spaceFormData.code) return;

        const amenities = spaceFormData.amenitiesStr
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

        if (editingSpace) {
          assertEditSnapshotCurrent(editingSpace, spaces.find((space) => space.id === editingSpace.id), vi.common.space);
          await updateSpace({
            ...editingSpace,
            ...spaceFormData,
            amenities,
          });
        } else {
          await addSpace({
            organizationId: organization.id,
            ...spaceFormData,
            amenities,
          });
        }
        saved = true;
        setIsSpaceModalOpen(false);
      });
      if (ok && saved) setNotice({ tone: 'success', text: vi.messages.saveSuccess });
    })();
  };

  const fieldClass = 'min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs';
  const hasOpenModal = isSpaceModalOpen || isStatusModalOpen;
  const canCreateAnySpace = availableLocations.some((l) => canManageSpaceDefinition(currentUser, l.id));
  const isFiltered = Boolean(searchQuery.trim() || filterType !== 'all' || filterOperational !== 'all' || filterOccupancy !== 'all' || filterHousekeeping !== 'all');

  return (
    <div className="space-y-6 pb-12">
      {mutationError && !hasOpenModal && <p role="alert" className="break-words text-sm text-rose-700">{mutationError}</p>}
      <Notice notice={notice} onDismiss={() => setNotice(null)} />

      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
            <Layers aria-hidden="true" className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">{vi.spaces.title}</h1>
            <p className="mt-0.5 break-words text-xs tabular-nums text-slate-600">{vi.screens.spaces.danhMucCacKhongGian}{filteredSpaces.length}{vi.screens.spaces.khongGianPhuHop}</p>
          </div>
        </div>
        <button
          type="button"
          disabled={mutationPending || !canCreateAnySpace}
          onClick={handleOpenCreateModal}
          className="flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 disabled:opacity-50 sm:w-auto cursor-pointer"
        >
          <Plus aria-hidden="true" className="h-4 w-4" /> {vi.spaces.addSpace}
        </button>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full md:w-72">
            <Search className="absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
            <input aria-label={vi.spaces.searchPlaceholder}
              type="text"
              placeholder={vi.spaces.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
            />
          </div>

          <div className="grid w-full grid-cols-1 gap-2 min-[430px]:grid-cols-2 sm:grid-cols-4 md:w-auto">
            <select aria-label={vi.screens.spaces.locTheoLoai} value={filterType} onChange={(e) => setFilterType(e.target.value)} className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs">
              <option value="all">{vi.filters.allCategories}</option>
              <option value="bedroom">{vi.spaceTypes.bedroom}</option>
              <option value="living_room">{vi.spaceTypes.living_room}</option>
              <option value="kitchen">{vi.spaceTypes.kitchen}</option>
              <option value="garden">{vi.spaceTypes.garden}</option>
              <option value="swimming_pool">{vi.spaceTypes.swimming_pool}</option>
              <option value="meeting_room">{vi.spaceTypes.meeting_room}</option>
              <option value="event_area">{vi.spaceTypes.event_area}</option>
              <option value="bbq_area">{vi.spaceTypes.bbq_area}</option>
              <option value="warehouse">{vi.spaceTypes.warehouse}</option>
              <option value="parking">{vi.spaceTypes.parking}</option>
              <option value="other">{vi.spaceTypes.other}</option>
            </select>
            <select aria-label={vi.screens.spaces.locTheoVanHanh} value={filterOperational} onChange={(e) => setFilterOperational(e.target.value)} className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs">
              <option value="all">{vi.screens.spaces.vanHanh}{vi.filters.all}</option>
              <option value="active">{vi.statuses.active}</option>
              <option value="maintenance">{vi.statuses.maintenance}</option>
              <option value="unavailable">{vi.statuses.unavailable}</option>
            </select>
            <select aria-label={vi.screens.spaces.locTheoHienTrang} value={filterOccupancy} onChange={(e) => setFilterOccupancy(e.target.value)} className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs">
              <option value="all">{vi.screens.spaces.hienTrang}{vi.filters.all}</option>
              <option value="vacant">{vi.statuses.vacant}</option>
              <option value="reserved">{vi.statuses.reserved}</option>
              <option value="occupied">{vi.statuses.occupied}</option>
            </select>
            <select aria-label={vi.screens.spaces.locTheoVeSinh} value={filterHousekeeping} onChange={(e) => setFilterHousekeeping(e.target.value)} className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs">
              <option value="all">{vi.screens.spaces.veSinh}{vi.filters.all}</option>
              <option value="clean">{vi.statuses.clean}</option>
              <option value="dirty">{vi.statuses.dirty}</option>
              <option value="inspecting">{vi.statuses.inspecting}</option>
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 lg:gap-6">
        {filteredSpaces.map((space) => {
          const loc = locations.find((l) => l.id === space.locationId);
          const canDefinition = canManageSpaceDefinition(currentUser, space.locationId);
          const canOperational = canSetSpaceOperationalStatus(currentUser, space.locationId);
          const canHousekeeping = canSetSpaceHousekeepingStatus(currentUser, space.locationId);
          return (
            <div key={space.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs transition-all hover:border-slate-300">
              <div className="relative h-36 overflow-hidden bg-slate-100">
                {sanitizeImageUrl(space.images[0]) ? (
                  <img src={sanitizeImageUrl(space.images[0])} alt={space.name} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-200 to-slate-100 text-slate-500">
                    <Layers className="h-10 w-10" aria-hidden="true" />
                  </div>
                )}
                <div className="absolute left-3 top-3 max-w-[calc(100%-1.5rem)] truncate rounded bg-slate-900/80 px-2 py-0.5 font-mono text-xs text-white backdrop-blur-xs">{space.code}</div>
                <div className="absolute bottom-3 left-3 right-3 flex min-w-0 flex-col items-start gap-1.5 text-white min-[430px]:flex-row min-[430px]:items-end min-[430px]:justify-between">
                  <span className="max-w-full rounded bg-black/50 px-2 py-0.5 text-xs font-semibold backdrop-blur-xs">{vi.spaces.capacity}: {space.capacity} {vi.spaces.persons}</span>
                  <span className="max-w-full break-words rounded bg-indigo-600 px-2 py-0.5 text-xs font-bold uppercase shadow-2xs min-[430px]:text-right">{getLocalizedStatus(space.type)}</span>
                </div>
              </div>

              <div className="min-w-0 flex-1 space-y-3 p-4">
                <div className="min-w-0">
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <h3 className="min-w-0 break-words text-sm font-bold text-slate-900">{space.name}</h3>
                    {canDefinition && <button type="button" aria-label={`${vi.common.edit} ${space.name}`} disabled={mutationPending} onClick={() => handleOpenEditModal(space)} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-600 sm:min-h-8 sm:min-w-8"><Edit2 className="h-3.5 w-3.5" /></button>}
                  </div>
                  <p className="break-words text-xs text-slate-500">{loc?.name || vi.screens.spaces.chuaXacDinhDiaDiem} • {space.floorZone || vi.screens.spaces.tangTret}</p>
                </div>
                <p className="break-words text-xs text-slate-600 line-clamp-2">{space.description}</p>
                <div className="space-y-1.5 border-t border-slate-100 pt-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">{vi.spaces.card.statusTitle}</div>
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <Badge status={space.operationalStatus} label={vi.screens.spaces.vanHanh2(getLocalizedStatus(space.operationalStatus))} size="sm" />
                    <Badge status={space.occupancyStatus} label={vi.screens.spaces.hienTrang2(getLocalizedStatus(space.occupancyStatus))} size="sm" />
                    {(() => {
                      const housekeeping = effectiveHousekeepingStatus(space.housekeepingStatus, getPendingBookingTurnoverForSpace(space.id, bookings, tasks, closedTasksSince));
                      return <Badge status={housekeeping.status} label={vi.screens.spaces.veSinh2(housekeeping.awaitingTurnover ? vi.spaces.awaitingTurnover : getLocalizedStatus(housekeeping.status))} size="sm" />;
                    })()}
                  </div>
                </div>
                {space.amenities.length > 0 && <div className="flex min-w-0 flex-wrap gap-1 pt-1">{space.amenities.slice(0, 3).map((am, idx) => <span key={idx} className="max-w-full break-words rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{am}</span>)}{space.amenities.length > 3 && <span className="text-xs text-slate-500">+{space.amenities.length - 3}</span>}</div>}
              </div>

              {(canOperational || canHousekeeping) && <div className="flex items-center justify-end border-t border-slate-100 bg-slate-50 p-3">
                <button type="button" disabled={mutationPending} onClick={() => handleOpenStatusModal(space)} className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 py-1.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"><SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5" /> {vi.spaces.card.updateStatusBtn}</button>
              </div>}
            </div>
          );
        })}

        {filteredSpaces.length === 0 && (
          <div className="md:col-span-2 lg:col-span-3 2xl:col-span-4">
            <EmptyState
              title={vi.empty.noSpaces}
              isFiltered={scopeSpaces.length > 0 && isFiltered}
              onClearFilters={() => {
                setSearchQuery('');
                setFilterType('all');
                setFilterOperational('all');
                setFilterOccupancy('all');
                setFilterHousekeeping('all');
              }}
              actionLabel={canCreateAnySpace ? vi.spaces.addSpace : undefined}
              onAction={canCreateAnySpace ? handleOpenCreateModal : undefined}
            />
          </div>
        )}
      </div>

      {selectedSpaceForStatus && (
        <Modal
          isOpen={isStatusModalOpen}
          onClose={() => {
            clearError();
            setIsStatusModalOpen(false);
          }}
          error={mutationError}
          title={`${vi.spaces.modal.updateStatusTitle}: ${selectedSpaceForStatus.name}`}
          subtitle={vi.screens.spaces.chiCacTrangThaiThuoc}
        >
          <div className="space-y-4">
            {canSetSpaceOperationalStatus(currentUser, selectedSpaceForStatus.locationId) && <div>
              <label htmlFor="spaces-view-field-1" className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.operationalStatus}</label>
              <select id="spaces-view-field-1" value={statusForm.operational} onChange={(e) => setStatusForm({ ...statusForm, operational: e.target.value as SpaceOperationalStatus })} className={fieldClass}>
                <option value="active">{vi.statuses.active}</option>
                <option value="maintenance">{vi.statuses.maintenance}</option>
                <option value="unavailable">{vi.statuses.unavailable}</option>
              </select>
            </div>}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.occupancyStatus}</label>
              <div className="min-h-11 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">{getLocalizedStatus(selectedSpaceForStatus.occupancyStatus)} — {vi.spaces.modal.occupancyManagedByBooking}</div>
            </div>

            {canSetSpaceHousekeepingStatus(currentUser, selectedSpaceForStatus.locationId) && <div>
              <label htmlFor="spaces-view-field-2" className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.housekeepingStatus}</label>
              {getPendingBookingTurnoverForSpace(selectedSpaceForStatus.id, bookings, tasks, closedTasksSince) && (
                <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
                  {vi.spaces.turnoverNotice}
                </p>
              )}
              <select id="spaces-view-field-2" value={statusForm.housekeeping} onChange={(e) => setStatusForm({ ...statusForm, housekeeping: e.target.value as SpaceHousekeepingStatus })} className={fieldClass}>
                <option value="clean">{vi.statuses.clean}</option>
                <option value="dirty">{vi.statuses.dirty}</option>
                <option value="inspecting">{vi.statuses.inspecting}</option>
              </select>
            </div>}

            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={mutationPending}
                onClick={() => {
                  clearError();
                  setIsStatusModalOpen(false);
                }}
                className="min-h-11 w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:w-auto"
              >
                {vi.common.cancel}
              </button>
              <button
                type="button"
                disabled={mutationPending}
                onClick={handleSaveStatus}
                className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-50 sm:w-auto"
              >
                {mutationPending ? vi.common.saving : vi.spaces.saveStatus}
              </button>
            </div>
          </div>
        </Modal>
      )}

      <Modal
        isOpen={isSpaceModalOpen}
        onClose={() => {
          clearError();
          setIsSpaceModalOpen(false);
        }}
        error={mutationError}
        title={editingSpace ? vi.spaces.modal.editTitle : vi.spaces.addSpace}
        subtitle={vi.spaces.modal.editSubtitle}
        maxWidth="xl"
      >
        <form onSubmit={handleSpaceSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div><label htmlFor="spaces-view-field-3" className="mb-1 block text-xs font-semibold text-slate-700">{vi.locations.title} *</label><select id="spaces-view-field-3" required disabled={Boolean(editingSpace || currentLocationId)} value={spaceFormData.locationId} onChange={(e) => setSpaceFormData({ ...spaceFormData, locationId: e.target.value })} className={fieldClass}>{availableLocations.map((loc) => <option key={loc.id} value={loc.id}>{loc.name} ({loc.code})</option>)}</select></div>
            <div><label htmlFor="spaces-view-field-4" className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.spaceType} *</label><select id="spaces-view-field-4" required value={spaceFormData.type} onChange={(e) => setSpaceFormData({ ...spaceFormData, type: e.target.value as SpaceType })} className={fieldClass}><option value="bedroom">{vi.spaceTypes.bedroom}</option><option value="living_room">{vi.spaceTypes.living_room}</option><option value="kitchen">{vi.spaceTypes.kitchen}</option><option value="garden">{vi.spaceTypes.garden}</option><option value="swimming_pool">{vi.spaceTypes.swimming_pool}</option><option value="meeting_room">{vi.spaceTypes.meeting_room}</option><option value="event_area">{vi.spaceTypes.event_area}</option><option value="bbq_area">{vi.spaceTypes.bbq_area}</option><option value="warehouse">{vi.spaceTypes.warehouse}</option><option value="parking">{vi.spaceTypes.parking}</option><option value="other">{vi.spaceTypes.other}</option></select></div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2"><label htmlFor="spaces-view-field-5" className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.spaceName}</label><input id="spaces-view-field-5" type="text" required value={spaceFormData.name} onChange={(e) => setSpaceFormData({ ...spaceFormData, name: e.target.value })} placeholder={vi.screens.spaces.viDuPhongVip101} className={fieldClass} /></div>
            <div><label htmlFor="spaces-view-field-6" className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.code}</label><input id="spaces-view-field-6" type="text" required value={spaceFormData.code} onChange={(e) => setSpaceFormData({ ...spaceFormData, code: e.target.value })} placeholder={vi.screens.spaces.viDuPs101} className={`${fieldClass} font-mono uppercase`} /></div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div><label htmlFor="spaces-view-field-7" className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.capacity}</label><input id="spaces-view-field-7" type="number" min={1} value={spaceFormData.capacity} onChange={(e) => setSpaceFormData({ ...spaceFormData, capacity: Number(e.target.value) })} className={fieldClass} /></div>
            <div><label htmlFor="spaces-view-field-8" className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.floorZone}</label><input id="spaces-view-field-8" type="text" value={spaceFormData.floorZone} onChange={(e) => setSpaceFormData({ ...spaceFormData, floorZone: e.target.value })} placeholder={vi.screens.spaces.viDuTang2Khu} className={fieldClass} /></div>
          </div>
          <div><label htmlFor="spaces-view-field-9" className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.description}</label><textarea id="spaces-view-field-9" rows={2} value={spaceFormData.description} onChange={(e) => setSpaceFormData({ ...spaceFormData, description: e.target.value })} placeholder={vi.screens.spaces.dacDiemTamNhinHoac} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs" /></div>
          <div><label htmlFor="spaces-view-field-10" className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.amenities}</label><input id="spaces-view-field-10" type="text" value={spaceFormData.amenitiesStr} onChange={(e) => setSpaceFormData({ ...spaceFormData, amenitiesStr: e.target.value })} placeholder={vi.screens.spaces.giuongKingDieuHoaTv} className={fieldClass} /></div>
          <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-sm sm:static sm:mx-0 sm:flex-row sm:justify-end sm:bg-white sm:p-0 sm:pt-4 sm:backdrop-blur-none">
            <button
              type="button"
              disabled={mutationPending}
              onClick={() => {
                clearError();
                setIsSpaceModalOpen(false);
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
              {mutationPending ? vi.common.saving : editingSpace ? vi.common.save : vi.spaces.addSpace}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};