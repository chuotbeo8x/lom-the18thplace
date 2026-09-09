import { useMutation } from '../../hooks/useMutation';
import { hasCapabilityWithLocation, hasCapability } from '../../services/permissionService';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { Modal } from '../common/Modal';
import { vi, getLocalizedStatus } from '../../locales/vi';
import {
  Layers,
  Plus,
  Search,
  Users,
  Edit2,
  Sparkles,
  SlidersHorizontal,
  Home,
  CheckCircle,
} from 'lucide-react';
import {
  Space,
  SpaceType,
  SpaceOperationalStatus,
  SpaceOccupancyStatus,
  SpaceHousekeepingStatus,
} from '../../types';

export const SpacesView: React.FC = () => {
  const { organization, currentUser,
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

  // Status Change State
  const [statusForm, setStatusForm] = useState<{
    operational: SpaceOperationalStatus;
    occupancy: SpaceOccupancyStatus;
    housekeeping: SpaceHousekeepingStatus;
  }>({
    operational: 'active',
    occupancy: 'vacant',
    housekeeping: 'clean',
  });

  // Create Space Form State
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

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{vi.spaces.title}</h1>
          <p className="text-xs text-slate-500 mt-1">
            Danh mục các không gian có thể sử dụng ({filteredSpaces.length} không gian phù hợp)
          </p>
        </div>
        <button
          disabled={mutationPending || !(locations.some(l => hasCapabilityWithLocation(currentUser, 'manageSpaces', l.id)))} onClick={handleOpenCreateModal}
          className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" /> {vi.spaces.addSpace}
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder={vi.spaces.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-slate-50/50"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 w-full md:w-auto">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-white"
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
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-white"
            >
              <option value="all">Vận hành: Tất cả</option>
              <option value="active">Hoạt động</option>
              <option value="maintenance">Đang bảo trì</option>
              <option value="unavailable">Ngưng sử dụng</option>
            </select>

            <select
              value={filterOccupancy}
              onChange={(e) => setFilterOccupancy(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-white"
            >
              <option value="all">Hiện trạng: Tất cả</option>
              <option value="vacant">Trống</option>
              <option value="reserved">Đã đặt</option>
              <option value="occupied">Đang có khách</option>
            </select>

            <select
              value={filterHousekeeping}
              onChange={(e) => setFilterHousekeeping(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-white"
            >
              <option value="all">Vệ sinh: Tất cả</option>
              <option value="clean">Đã dọn</option>
              <option value="dirty">Chưa dọn</option>
              <option value="inspecting">Đang kiểm tra</option>
            </select>
          </div>
        </div>
      </div>

      {/* Spaces Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredSpaces.map((space) => {
          const loc = locations.find((l) => l.id === space.locationId);

          return (
            <div
              key={space.id}
              className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col hover:border-slate-300 transition-all"
            >
              <div className="relative h-36 bg-slate-100">
                <img
                  src={
                    space.images[0] ||
                    'https://images.unsplash.com/photo-1590490360182-c33d57733427?w=600&auto=format&fit=crop&q=80'
                  }
                  alt={space.name}
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-3 left-3 bg-slate-900/80 backdrop-blur-xs text-white px-2 py-0.5 rounded text-[10px] font-mono">
                  {space.code}
                </div>
                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-white">
                  <span className="text-xs font-semibold bg-black/50 px-2 py-0.5 rounded backdrop-blur-xs">
                    Sức chứa: {space.capacity} người
                  </span>
                  <span className="text-[10px] uppercase font-bold bg-indigo-600 px-2 py-0.5 rounded shadow-2xs">
                    {space.type === 'bedroom' ? 'Phòng ngủ' : space.type === 'living_room' ? 'Phòng khách' : space.type === 'meeting_room' ? 'Phòng họp' : space.type}
                  </span>
                </div>
              </div>

              {/* Space Body */}
              <div className="p-4 flex-1 space-y-3">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-slate-900 text-sm">{space.name}</h3>
                    <button
                      disabled={mutationPending || !(hasCapabilityWithLocation(currentUser, 'manageSpaces', space.locationId))} onClick={() => handleOpenEditModal(space)}
                      className="p-1 text-slate-400 hover:text-slate-600 rounded"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-500">{loc?.name || 'Chưa xác định địa điểm'} • {space.floorZone || 'Tầng trệt'}</p>
                </div>

                <p className="text-xs text-slate-600 line-clamp-2">{space.description}</p>

                {/* Independent Status Dimensions */}
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                    {vi.spaces.card.statusTitle}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge status={space.operationalStatus} label={`Vận hành: ${getLocalizedStatus(space.operationalStatus)}`} size="sm" />
                    <Badge status={space.occupancyStatus} label={`Hiện trạng: ${getLocalizedStatus(space.occupancyStatus)}`} size="sm" />
                    <Badge status={space.housekeepingStatus} label={`Vệ sinh: ${getLocalizedStatus(space.housekeepingStatus)}`} size="sm" />
                  </div>
                </div>

                {/* Amenities pills */}
                {space.amenities.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {space.amenities.slice(0, 3).map((am, idx) => (
                      <span key={idx} className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
                        {am}
                      </span>
                    ))}
                    {space.amenities.length > 3 && (
                      <span className="text-[10px] text-slate-400">+{space.amenities.length - 3}</span>
                    )}
                  </div>
                )}
              </div>

              {/* Action Button: Quick Status Switcher */}
              <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-end">
                <button
                  disabled={mutationPending || !hasCapabilityWithLocation(currentUser, 'manageSpaces', space.locationId)} onClick={() => handleOpenStatusModal(space)}
                  className="w-full py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-colors"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> {vi.spaces.card.updateStatusBtn}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal: Status Dimension Switcher */}
      {selectedSpaceForStatus && (
        <Modal
          isOpen={isStatusModalOpen}
          onClose={() => setIsStatusModalOpen(false)}
          title={`Cập nhật trạng thái: ${selectedSpaceForStatus.name}`}
          subtitle="Quản lý độc lập trạng thái vận hành, sử dụng và dọn dẹp"
        >
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.spaces.modal.operationalStatus}</label>
              <select
                value={statusForm.operational}
                onChange={(e) => setStatusForm({ ...statusForm, operational: e.target.value as any })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="active">Hoạt động (Sử dụng bình thường)</option>
                <option value="maintenance">Đang bảo trì (Khóa tạm thời)</option>
                <option value="unavailable">Ngưng sử dụng</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.spaces.modal.occupancyStatus}</label>
              <select
                value={statusForm.occupancy}
                onChange={(e) => setStatusForm({ ...statusForm, occupancy: e.target.value as any })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="vacant">Trống</option>
                <option value="reserved">Đã đặt trước</option>
                <option value="occupied">Đang có khách</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.spaces.modal.housekeepingStatus}</label>
              <select
                value={statusForm.housekeeping}
                onChange={(e) => setStatusForm({ ...statusForm, housekeeping: e.target.value as any })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="clean">Đã dọn dẹp (Sẵn sàng)</option>
                <option value="dirty">Chưa dọn dẹp (Cần vệ sinh)</option>
                <option value="inspecting">Đang kiểm tra chất lượng</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                onClick={() => setIsStatusModalOpen(false)}
                className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                {vi.common.cancel}
              </button>
              <button
                onClick={handleSaveStatus}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs"
              >
                Lưu trạng thái
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Create or Edit Space */}
      <Modal
        isOpen={isSpaceModalOpen}
        onClose={() => setIsSpaceModalOpen(false)}
        title={editingSpace ? 'Chỉnh sửa không gian' : vi.spaces.addSpace}
        subtitle="Thiết lập thông tin không gian vật lý trong địa điểm"
        maxWidth="xl"
      >
        <form onSubmit={handleSpaceSubmit} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Địa điểm *</label>
              <select
                required
                value={spaceFormData.locationId}
                onChange={(e) => setSpaceFormData({ ...spaceFormData, locationId: e.target.value })}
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">Loại không gian *</label>
              <select
                required
                value={spaceFormData.type}
                onChange={(e) => setSpaceFormData({ ...spaceFormData, type: e.target.value as any })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.spaces.modal.spaceName}</label>
              <input
                type="text"
                required
                value={spaceFormData.name}
                onChange={(e) => setSpaceFormData({ ...spaceFormData, name: e.target.value })}
                placeholder="Ví dụ: Phòng VIP 101 hoặc Phòng họp A"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.spaces.modal.code}</label>
              <input
                type="text"
                required
                value={spaceFormData.code}
                onChange={(e) => setSpaceFormData({ ...spaceFormData, code: e.target.value })}
                placeholder="Ví dụ: PS-101"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden font-mono uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.spaces.modal.capacity}</label>
              <input
                type="number"
                min={1}
                value={spaceFormData.capacity}
                onChange={(e) => setSpaceFormData({ ...spaceFormData, capacity: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tầng / Khu vực</label>
              <input
                type="text"
                value={spaceFormData.floorZone}
                onChange={(e) => setSpaceFormData({ ...spaceFormData, floorZone: e.target.value })}
                placeholder="Ví dụ: Tầng 2 Khu Đông"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Mô tả không gian</label>
            <textarea
              rows={2}
              value={spaceFormData.description}
              onChange={(e) => setSpaceFormData({ ...spaceFormData, description: e.target.value })}
              placeholder="Đặc điểm, tầm nhìn hoặc quy định sử dụng..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tiện nghi (Phân cách bằng dấu phẩy)</label>
            <input
              type="text"
              value={spaceFormData.amenitiesStr}
              onChange={(e) => setSpaceFormData({ ...spaceFormData, amenitiesStr: e.target.value })}
              placeholder="Giường King, Điều hòa, TV, Tủ lạnh nhỏ"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
            />
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsSpaceModalOpen(false)}
              className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              {vi.common.cancel}
            </button>
            <button
              disabled={mutationPending} type="submit"
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs"
            >
              {editingSpace ? vi.common.save : vi.spaces.addSpace}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

