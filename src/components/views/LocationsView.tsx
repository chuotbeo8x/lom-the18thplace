import { useMutation } from '../../hooks/useMutation';
import { hasCapabilityWithLocation, hasCapability } from '../../services/permissionService';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { Modal } from '../common/Modal';
import { vi, getLocalizedStatus } from '../../locales/vi';
import {
  Building2,
  Plus,
  Search,
  MapPin,
  Clock,
  ArrowRight,
  Edit2,
  Users,
  Layers,
  Phone,
  Mail,
} from 'lucide-react';
import { Location } from '../../types';

export const LocationsView: React.FC<{
  onOpenWorkspace: (locationId: string) => void;
}> = ({ onOpenWorkspace }) => {
  const { organization, currentUser, locations, spaces, people, addLocation, updateLocation } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();


  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<Location | null>(null);

  // Form State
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
    setEditingLocation(null);
    setFormData({
      name: '',
      code: '',
      type: 'Villa / Homestay',
      description: '',
      address: '',
      contactPhone: '',
      contactEmail: '',
      coverImage: 'https://images.unsplash.com/photo-1580587771525-78b9dba3b914?w=800&auto=format&fit=crop&q=80',
      timezone: 'Asia/Ho_Chi_Minh',
      defaultCheckInTime: '14:00',
      defaultCheckOutTime: '12:00',
      status: 'active',
      managerIds: [],
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (loc: Location) => {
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
    });
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => runMutation(async () => {
    e.preventDefault();
    if (!formData.name || !formData.code) return;

    if (editingLocation) {
      await updateLocation({
        ...editingLocation,
        ...formData,
      });
    } else {
      await addLocation({
      organizationId: organization.id,
        ...formData,
      });
    }
    setIsModalOpen(false);
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{vi.locations.title}</h1>
          <p className="text-xs text-slate-500 mt-1">
            Quản lý cơ sở vật chất, villa, văn phòng, nhà chung và địa điểm sự kiện (Tổng cộng {locations.length} địa điểm)
          </p>
        </div>
        <button
          disabled={mutationPending || !(hasCapability(currentUser, 'manageOrganization'))} onClick={handleOpenCreateModal}
          className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" /> {vi.locations.addLocation}
        </button>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder={vi.locations.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-slate-50/50"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <span className="text-xs font-medium text-slate-500">Trạng thái:</span>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-white"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang hoạt động</option>
            <option value="maintenance">Đang bảo trì</option>
            <option value="inactive">Tạm ngưng</option>
          </select>
        </div>
      </div>

      {/* Locations Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredLocations.map((loc) => {
          const locSpaces = spaces.filter((s) => s.locationId === loc.id);
          const managers = people.filter((p) => loc.managerIds.includes(p.id));

          return (
            <div
              key={loc.id}
              className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col hover:border-slate-300 transition-all group"
            >
              {/* Cover Image Header */}
              <div className="relative h-40 bg-slate-100 overflow-hidden">
                <img
                  src={loc.coverImage || 'https://images.unsplash.com/photo-1580587771525-78b9dba3b914?w=800&auto=format&fit=crop&q=80'}
                  alt={loc.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-900/70 via-slate-900/20 to-transparent" />
                <div className="absolute top-3 right-3 flex items-center gap-2">
                  <Badge status={loc.status} size="sm" />
                </div>
                <div className="absolute bottom-3 left-3 right-3 text-white">
                  <span className="text-[10px] font-mono uppercase tracking-wider bg-black/40 px-2 py-0.5 rounded backdrop-blur-xs">
                    {loc.code}
                  </span>
                  <h3 className="text-base font-bold text-white mt-1 leading-snug drop-shadow-xs">
                    {loc.name}
                  </h3>
                </div>
              </div>

              {/* Body */}
              <div className="p-4 flex-1 space-y-3">
                <p className="text-xs text-slate-500 line-clamp-2">{loc.description}</p>

                <div className="space-y-1 text-xs text-slate-600">
                  <div className="flex items-center gap-1.5 text-slate-500">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{loc.address}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-500">
                    <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>
                      Nhận phòng {loc.defaultCheckInTime} • Trả phòng {loc.defaultCheckOutTime} ({loc.timezone})
                    </span>
                  </div>
                </div>

                {/* Metrics Bar */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                  <div className="flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-indigo-600" />
                    <span className="font-semibold text-slate-900">{locSpaces.length}</span>
                    <span className="text-slate-500">Không gian</span>
                  </div>

                  <div className="flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-[11px] text-slate-500">
                      {managers.length > 0 ? managers.map((m) => m.name.split(' ')[0]).join(', ') : 'Chưa có quản lý'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  disabled={mutationPending || !(hasCapabilityWithLocation(currentUser, 'manageLocations', loc.id))} onClick={() => handleOpenEditModal(loc)}
                  className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg flex items-center gap-1 transition-colors"
                >
                  <Edit2 className="w-3.5 h-3.5" /> Chỉnh sửa
                </button>
                <button
                  onClick={() => onOpenWorkspace(loc.id)}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 shadow-2xs transition-colors"
                >
                  Mở workspace <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal: Create or Edit Location */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingLocation ? 'Chỉnh sửa địa điểm' : vi.locations.addLocation}
        subtitle="Cấu hình thông tin địa điểm, múi giờ và thời gian nhận/trả phòng"
        maxWidth="2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.locations.modal.name}</label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Ví dụ: Villa Pinecrest Hill"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.locations.modal.code}</label>
              <input
                type="text"
                required
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                placeholder="Ví dụ: PIN-VILLA"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden font-mono uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.locations.modal.type}</label>
              <select
                value={formData.type}
                onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="Villa / Homestay">Villa / Homestay</option>
                <option value="Shared Workspace & Event Space">Không gian làm việc & Sự kiện</option>
                <option value="Shared House / Co-Living">Nhà chia sẻ / Co-Living</option>
                <option value="Private Property & Grounds">Bất động sản tư nhân</option>
                <option value="Commercial Facility">Cơ sở thương mại</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Trạng thái vận hành</label>
              <select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="active">Đang hoạt động</option>
                <option value="maintenance">Bảo trì</option>
                <option value="inactive">Tạm ngưng</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.locations.modal.address}</label>
            <input
              type="text"
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              placeholder="Địa chỉ chi tiết, phường/xa, quận/huyện, tỉnh/thành phố"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Mô tả địa điểm</label>
            <textarea
              rows={2}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Tổng quan về bất động sản hoặc cơ sở vật chất..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Múi giờ</label>
              <input
                type="text"
                value={formData.timezone}
                onChange={(e) => setFormData({ ...formData, timezone: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.locations.modal.checkInTime}</label>
              <input
                type="time"
                value={formData.defaultCheckInTime}
                onChange={(e) => setFormData({ ...formData, defaultCheckInTime: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.locations.modal.checkOutTime}</label>
              <input
                type="time"
                value={formData.defaultCheckOutTime}
                onChange={(e) => setFormData({ ...formData, defaultCheckOutTime: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">URL Hình ảnh ảnh bìa</label>
            <input
              type="text"
              value={formData.coverImage}
              onChange={(e) => setFormData({ ...formData, coverImage: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
            />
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
              {editingLocation ? vi.common.save : vi.locations.addLocation}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

