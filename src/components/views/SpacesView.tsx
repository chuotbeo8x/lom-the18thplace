import { useMutation } from '../../hooks/useMutation';
import { hasCapabilityWithLocation } from '../../services/permissionService';
import { assertEditSnapshotCurrent } from '../../services/editSnapshotGuard';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { Modal } from '../common/Modal';
import { vi, getLocalizedStatus } from '../../locales/vi';
import { Plus, Search, Edit2, SlidersHorizontal } from 'lucide-react';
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
    locations,
    currentLocationId,
    addSpace,
    updateSpace,
    updateSpaceStatuses,
  } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();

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
    occupancy: SpaceOccupancyStatus;
    housekeeping: SpaceHousekeepingStatus;
  }>({
    operational: 'active',
    occupancy: 'vacant',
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
    amenitiesStr: 'Giường King, Điều hòa, Wi-Fi tốc độ cao',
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
    const matchesHk = filterHousekeeping === 'all' || space.housekeepingStatus === filterHousekeeping;

    return matchesSearch && matchesType && matchesOp && matchesOcc && matchesHk;
  });

  const handleOpenCreateModal = () => {
    setEditingSpace(null);
    setSpaceFormData({
      locationId: currentLocationId || (locations[0]?.id || ''),
      name: '',
      code: '',
      type: 'bedroom',
      description: '',
      capacity: 2,
      floorZone: 'Tầng 1',
      images: ['https://images.unsplash.com/photo-1590490360182-c33d57733427?w=600&auto=format&fit=crop&q=80'],
      amenitiesStr: 'Giường King, Điều hòa, Wi-Fi tốc độ cao',
      operationalStatus: 'active',
      occupancyStatus: 'vacant',
      housekeepingStatus: 'clean',
    });
    setIsSpaceModalOpen(true);
  };

  const handleOpenEditModal = (space: Space) => {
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
    setSelectedSpaceForStatus(space);
    setStatusForm({
      operational: space.operationalStatus,
      occupancy: space.occupancyStatus,
      housekeeping: space.housekeepingStatus,
    });
    setIsStatusModalOpen(true);
  };

  const handleSaveStatus = () => runMutation(async () => {
    if (selectedSpaceForStatus) {
      assertEditSnapshotCurrent(selectedSpaceForStatus, spaces.find((space) => space.id === selectedSpaceForStatus.id), 'Không gian');
      await updateSpaceStatuses(
        selectedSpaceForStatus.id,
        statusForm.operational,
        statusForm.occupancy,
        statusForm.housekeeping
      );
    }
    setIsStatusModalOpen(false);
  });

  const handleSpaceSubmit = (e: React.FormEvent) => runMutation(async () => {
    e.preventDefault();
    if (!spaceFormData.name || !spaceFormData.code) return;

    const amenities = spaceFormData.amenitiesStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (editingSpace) {
      assertEditSnapshotCurrent(editingSpace, spaces.find((space) => space.id === editingSpace.id), 'Không gian');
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
    setIsSpaceModalOpen(false);
  });

  const fieldClass = 'min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs';

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {mutationError && <p role="alert" className="break-words text-sm text-red-600">{mutationError}</p>}

      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{vi.spaces.title}</h1>
          <p className="mt-1 break-words text-xs text-slate-500">
            Danh mục các không gian có thể sử dụng ({filteredSpaces.length} không gian phù hợp)
          </p>
        </div>
        <button
          disabled={mutationPending || !availableLocations.some((l) => hasCapabilityWithLocation(currentUser, 'manageSpaces', l.id))}
          onClick={handleOpenCreateModal}
          className="flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 sm:w-auto"
        >
          <Plus className="h-4 w-4" /> {vi.spaces.addSpace}
        </button>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full md:w-72">
            <Search className="absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder={vi.spaces.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
            />
          </div>

          <div className="grid w-full grid-cols-1 gap-2 min-[430px]:grid-cols-2 sm:grid-cols-4 md:w-auto">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
            >
              <option value="all">Tất cả loại không gian</option>
              <option value="bedroom">Phòng ngủ</option>
              <option value="living_room">Phòng khách</option>
              <option value="kitchen">Nhà bếp</option>
              <option value="meeting_room">Phòng họp</option>
              <option value="swimming_pool">Hồ bơi</option>
              <option value="event_area">Khu vực sự kiện</option>
              <option value="other">Khác</option>
            </select>

            <select
              value={filterOperational}
              onChange={(e) => setFilterOperational(e.target.value)}
              className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
            >
              <option value="all">Vận hành: Tất cả</option>
              <option value="active">Hoạt động</option>
              <option value="maintenance">Đang bảo trì</option>
              <option value="unavailable">Ngưng sử dụng</option>
            </select>

            <select
              value={filterOccupancy}
              onChange={(e) => setFilterOccupancy(e.target.value)}
              className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
            >
              <option value="all">Hiện trạng: Tất cả</option>
              <option value="vacant">Trống</option>
              <option value="reserved">Đã đặt trước</option>
              <option value="occupied">Đang có khách</option>
            </select>

            <select
              value={filterHousekeeping}
              onChange={(e) => setFilterHousekeeping(e.target.value)}
              className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
            >
              <option value="all">Vệ sinh: Tất cả</option>
              <option value="clean">Đã dọn</option>
              <option value="dirty">Chưa dọn</option>
              <option value="inspecting">Đang kiểm tra</option>
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
        {filteredSpaces.map((space) => {
          const loc = locations.find((l) => l.id === space.locationId);

          return (
            <div
              key={space.id}
              className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs transition-all hover:border-slate-300"
            >
              <div className="relative h-36 overflow-hidden bg-slate-100">
                <img
                  src={space.images[0] || 'https://images.unsplash.com/photo-1590490360182-c33d57733427?w=600&auto=format&fit=crop&q=80'}
                  alt={space.name}
                  className="h-full w-full object-cover"
                />
                <div className="absolute left-3 top-3 max-w-[calc(100%-1.5rem)] truncate rounded bg-slate-900/80 px-2 py-0.5 font-mono text-[10px] text-white backdrop-blur-xs">
                  {space.code}
                </div>
                <div className="absolute bottom-3 left-3 right-3 flex min-w-0 flex-col items-start gap-1.5 text-white min-[430px]:flex-row min-[430px]:items-end min-[430px]:justify-between">
                  <span className="max-w-full rounded bg-black/50 px-2 py-0.5 text-xs font-semibold backdrop-blur-xs">
                    Sức chứa: {space.capacity} người
                  </span>
                  <span className="max-w-full break-words rounded bg-indigo-600 px-2 py-0.5 text-[10px] font-bold uppercase shadow-2xs min-[430px]:text-right">
                    {space.type === 'bedroom' ? 'Phòng ngủ' : space.type === 'living_room' ? 'Phòng khách' : space.type === 'meeting_room' ? 'Phòng họp' : space.type}
                  </span>
                </div>
              </div>

              <div className="min-w-0 flex-1 space-y-3 p-4">
                <div className="min-w-0">
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <h3 className="min-w-0 break-words text-sm font-bold text-slate-900">{space.name}</h3>
                    <button
                      type="button"
                      aria-label={`Chỉnh sửa ${space.name}`}
                      disabled={mutationPending || !hasCapabilityWithLocation(currentUser, 'manageSpaces', space.locationId)}
                      onClick={() => handleOpenEditModal(space)}
                      className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-600 sm:min-h-8 sm:min-w-8"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="break-words text-xs text-slate-500">{loc?.name || 'Chưa xác định địa điểm'} • {space.floorZone || 'Tầng trệt'}</p>
                </div>

                <p className="break-words text-xs text-slate-600 line-clamp-2">{space.description}</p>

                <div className="space-y-1.5 border-t border-slate-100 pt-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {vi.spaces.card.statusTitle}
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <Badge status={space.operationalStatus} label={`Vận hành: ${getLocalizedStatus(space.operationalStatus)}`} size="sm" />
                    <Badge status={space.occupancyStatus} label={`Hiện trạng: ${getLocalizedStatus(space.occupancyStatus)}`} size="sm" />
                    <Badge status={space.housekeepingStatus} label={`Vệ sinh: ${getLocalizedStatus(space.housekeepingStatus)}`} size="sm" />
                  </div>
                </div>

                {space.amenities.length > 0 && (
                  <div className="flex min-w-0 flex-wrap gap-1 pt-1">
                    {space.amenities.slice(0, 3).map((am, idx) => (
                      <span key={idx} className="max-w-full break-words rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                        {am}
                      </span>
                    ))}
                    {space.amenities.length > 3 && (
                      <span className="text-[10px] text-slate-400">+{space.amenities.length - 3}</span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end border-t border-slate-100 bg-slate-50 p-3">
                <button
                  disabled={mutationPending || !hasCapabilityWithLocation(currentUser, 'manageSpaces', space.locationId)}
                  onClick={() => handleOpenStatusModal(space)}
                  className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-1.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-slate-800"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" /> {vi.spaces.card.updateStatusBtn}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {selectedSpaceForStatus && (
        <Modal
          isOpen={isStatusModalOpen}
          onClose={() => setIsStatusModalOpen(false)}
          title={`Cập nhật trạng thái: ${selectedSpaceForStatus.name}`}
          subtitle="Quản lý độc lập trạng thái vận hành, sử dụng và dọn dẹp"
        >
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.operationalStatus}</label>
              <select
                value={statusForm.operational}
                onChange={(e) => setStatusForm({ ...statusForm, operational: e.target.value as SpaceOperationalStatus })}
                className={fieldClass}
              >
                <option value="active">Hoạt động (Sử dụng bình thường)</option>
                <option value="maintenance">Đang bảo trì (Khóa tạm thời)</option>
                <option value="unavailable">Ngưng sử dụng</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.occupancyStatus}</label>
              <select
                value={statusForm.occupancy}
                onChange={(e) => setStatusForm({ ...statusForm, occupancy: e.target.value as SpaceOccupancyStatus })}
                className={fieldClass}
              >
                <option value="vacant">Trống</option>
                <option value="reserved">Đã đặt trước</option>
                <option value="occupied">Đang có khách</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.housekeepingStatus}</label>
              <select
                value={statusForm.housekeeping}
                onChange={(e) => setStatusForm({ ...statusForm, housekeeping: e.target.value as SpaceHousekeepingStatus })}
                className={fieldClass}
              >
                <option value="clean">Đã dọn dẹp (Sẵn sàng)</option>
                <option value="dirty">Chưa dọn dẹp (Cần vệ sinh)</option>
                <option value="inspecting">Đang kiểm tra chất lượng</option>
              </select>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:justify-end">
              <button
                onClick={() => setIsStatusModalOpen(false)}
                className="min-h-11 w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 sm:w-auto"
              >
                {vi.common.cancel}
              </button>
              <button
                onClick={handleSaveStatus}
                className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 sm:w-auto"
              >
                Lưu trạng thái
              </button>
            </div>
          </div>
        </Modal>
      )}

      <Modal
        isOpen={isSpaceModalOpen}
        onClose={() => setIsSpaceModalOpen(false)}
        title={editingSpace ? 'Chỉnh sửa không gian' : vi.spaces.addSpace}
        subtitle="Thiết lập thông tin không gian vật lý trong địa điểm"
        maxWidth="xl"
      >
        <form onSubmit={handleSpaceSubmit} className="space-y-4">
          {mutationError && <p role="alert" className="break-words text-sm text-red-600">{mutationError}</p>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Địa điểm *</label>
              <select
                required
                disabled={Boolean(editingSpace || currentLocationId)}
                value={spaceFormData.locationId}
                onChange={(e) => setSpaceFormData({ ...spaceFormData, locationId: e.target.value })}
                className={fieldClass}
              >
                {availableLocations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name} ({loc.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Loại không gian *</label>
              <select
                required
                value={spaceFormData.type}
                onChange={(e) => setSpaceFormData({ ...spaceFormData, type: e.target.value as SpaceType })}
                className={fieldClass}
              >
                <option value="bedroom">Phòng ngủ</option>
                <option value="living_room">Phòng khách</option>
                <option value="kitchen">Nhà bếp</option>
                <option value="garden">Sân vườn</option>
                <option value="swimming_pool">Hồ bơi</option>
                <option value="meeting_room">Phòng họp</option>
                <option value="event_area">Khu vực sự kiện</option>
                <option value="bbq_area">Khu nướng BBQ</option>
                <option value="warehouse">Kho / Lưu trữ</option>
                <option value="parking">Khu vực đỗ xe</option>
                <option value="other">Khu vực khác</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.spaceName}</label>
              <input
                type="text"
                required
                value={spaceFormData.name}
                onChange={(e) => setSpaceFormData({ ...spaceFormData, name: e.target.value })}
                placeholder="Ví dụ: Phòng VIP 101 hoặc Phòng họp A"
                className={fieldClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.code}</label>
              <input
                type="text"
                required
                value={spaceFormData.code}
                onChange={(e) => setSpaceFormData({ ...spaceFormData, code: e.target.value })}
                placeholder="Ví dụ: PS-101"
                className={`${fieldClass} font-mono uppercase`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">{vi.spaces.modal.capacity}</label>
              <input
                type="number"
                min={1}
                value={spaceFormData.capacity}
                onChange={(e) => setSpaceFormData({ ...spaceFormData, capacity: Number(e.target.value) })}
                className={fieldClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Tầng / Khu vực</label>
              <input
                type="text"
                value={spaceFormData.floorZone}
                onChange={(e) => setSpaceFormData({ ...spaceFormData, floorZone: e.target.value })}
                placeholder="Ví dụ: Tầng 2 Khu Đông"
                className={fieldClass}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Mô tả không gian</label>
            <textarea
              rows={2}
              value={spaceFormData.description}
              onChange={(e) => setSpaceFormData({ ...spaceFormData, description: e.target.value })}
              placeholder="Đặc điểm, tầm nhìn hoặc quy định sử dụng..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Tiện nghi (Phân cách bằng dấu phẩy)</label>
            <input
              type="text"
              value={spaceFormData.amenitiesStr}
              onChange={(e) => setSpaceFormData({ ...spaceFormData, amenitiesStr: e.target.value })}
              placeholder="Giường King, Điều hòa, TV, Tủ lạnh nhỏ"
              className={fieldClass}
            />
          </div>

          <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-sm sm:static sm:mx-0 sm:flex-row sm:justify-end sm:bg-white sm:p-0 sm:pt-4 sm:backdrop-blur-none">
            <button
              type="button"
              onClick={() => setIsSpaceModalOpen(false)}
              className="min-h-11 w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 sm:w-auto"
            >
              {vi.common.cancel}
            </button>
            <button
              disabled={mutationPending}
              type="submit"
              className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 sm:w-auto"
            >
              {editingSpace ? vi.common.save : vi.spaces.addSpace}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
