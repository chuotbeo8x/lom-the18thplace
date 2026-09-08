import { useMutation } from '../../hooks/useMutation';
import { hasCapabilityWithLocation, hasCapability } from '../../services/permissionService';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { Modal } from '../common/Modal';
import { vi, formatCurrency } from '../../locales/vi';
import {
  Box,
  Plus,
  Search,
  Layers,
  Edit2,
  DollarSign,
  Shield,
  Tag,
} from 'lucide-react';
import { Asset, AssetCondition } from '../../types';

export const AssetsView: React.FC = () => {
  const { organization, currentUser, assets, locations, spaces, currentLocationId, addAsset, updateAsset } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();


  const [searchQuery, setSearchQuery] = useState('');
  const [filterCondition, setFilterCondition] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    locationId: currentLocationId || (locations[0]?.id || ''),
    spaceId: '',
    code: '',
    name: '',
    category: 'Điện tử & Giải trí',
    description: '',
    condition: 'good' as AssetCondition,
    purchaseDate: '2025-01-15',
    purchasePrice: 15000000,
    warrantyUntil: '2027-01-15',
    supplier: 'Công ty Thiết bị Thương mại',
    notes: '',
  });

  const scopeAssets = currentLocationId
    ? assets.filter((a) => a.locationId === currentLocationId)
    : assets;

  const filteredAssets = scopeAssets.filter((a) => {
    const matchesSearch =
      a.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.category.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCond = filterCondition === 'all' || a.condition === filterCondition;
    const matchesCat = filterCategory === 'all' || a.category === filterCategory;

    return matchesSearch && matchesCond && matchesCat;
  });

  const availableSpaces = spaces.filter((s) => s.locationId === formData.locationId);

  const handleOpenCreateModal = () => {
    setEditingAsset(null);
    const locId = currentLocationId || (locations[0]?.id || '');
    setFormData({
      locationId: locId,
      spaceId: '',
      code: `AST-${Math.floor(100 + Math.random() * 900)}`,
      name: '',
      category: 'Điện tử & Giải trí',
      description: '',
      condition: 'good',
      purchaseDate: '2025-01-15',
      purchasePrice: 15000000,
      warrantyUntil: '2027-01-15',
      supplier: 'Công ty Thiết bị Thương mại',
      notes: '',
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (asset: Asset) => {
    setEditingAsset(asset);
    setFormData({
      locationId: asset.locationId,
      spaceId: asset.spaceId || '',
      code: asset.code,
      name: asset.name,
      category: asset.category,
      description: asset.description || '',
      condition: asset.condition,
      purchaseDate: asset.purchaseDate || '',
      purchasePrice: asset.purchasePrice || 0,
      warrantyUntil: asset.warrantyUntil || '',
      supplier: asset.supplier || '',
      notes: asset.notes || '',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => runMutation(async () => {
    e.preventDefault();
    if (!formData.name || !formData.code) return;

    if (editingAsset) {
      await updateAsset({
        ...editingAsset,
        ...formData,
        spaceId: formData.spaceId || undefined,
      });
    } else {
      await addAsset({
        organizationId: organization.id,
        locationId: formData.locationId,
        spaceId: formData.spaceId || undefined,
        code: formData.code,
        name: formData.name,
        category: formData.category,
        description: formData.description,
        condition: formData.condition,
        purchaseDate: formData.purchaseDate,
        purchasePrice: Number(formData.purchasePrice),
        warrantyUntil: formData.warrantyUntil,
        supplier: formData.supplier,
        notes: formData.notes,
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
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{vi.assets.title}</h1>
          <p className="text-xs text-slate-500 mt-1">
            Theo dõi chi tiết thiết bị, nội thất, đồ điện tử và cơ sở hạ tầng ({filteredAssets.length} tài sản)
          </p>
        </div>
        <button
          disabled={mutationPending || !(locations.some(l => hasCapabilityWithLocation(currentUser, 'manageAssets', l.id)))} onClick={handleOpenCreateModal}
          className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" /> {vi.assets.addAsset}
        </button>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder={vi.assets.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-slate-50/50"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <select
              value={filterCondition}
              onChange={(e) => setFilterCondition(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-white"
            >
              <option value="all">Tất cả tình trạng</option>
              <option value="good">Tốt</option>
              <option value="needs_attention">Cần chú ý</option>
              <option value="damaged">Hư hỏng</option>
              <option value="lost">Thất lạc</option>
              <option value="disposed">Đã thanh lý</option>
            </select>
          </div>
        </div>
      </div>

      {/* Asset Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredAssets.map((asset) => {
          const loc = locations.find((l) => l.id === asset.locationId);
          const space = spaces.find((s) => s.id === asset.spaceId);

          return (
            <div
              key={asset.id}
              className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-col justify-between hover:border-slate-300 transition-all space-y-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                      {asset.code}
                    </span>
                    <h3 className="font-bold text-slate-900 text-sm mt-1">{asset.name}</h3>
                  </div>
                  <Badge status={asset.condition} size="sm" />
                </div>

                <div className="text-[11px] text-slate-500 font-medium">Danh mục: {asset.category}</div>

                <p className="text-xs text-slate-600 line-clamp-2">{asset.description}</p>
              </div>

              {/* Location & Space */}
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/80 text-xs space-y-1">
                <div className="flex items-center justify-between text-slate-600">
                  <span className="text-slate-400">Địa điểm:</span>
                  <span className="font-semibold text-slate-900 truncate max-w-[150px]">{loc?.name}</span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span className="text-slate-400">Khung vực / Phòng:</span>
                  <span className="font-semibold text-slate-900">{space?.name || 'Chưa phân bổ'}</span>
                </div>
              </div>

              {/* Asset Meta Footer */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>Giá trị: {formatCurrency(asset.purchasePrice || 0)}</span>
                <button
                  disabled={mutationPending || !(hasCapabilityWithLocation(currentUser, 'manageAssets', asset.locationId))} onClick={() => handleOpenEditModal(asset)}
                  className="text-xs text-indigo-600 font-semibold hover:underline flex items-center gap-1"
                >
                  <Edit2 className="w-3 h-3" /> Chỉnh sửa
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal: Register / Edit Asset */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingAsset ? 'Chỉnh sửa tài sản' : vi.assets.addAsset}
        subtitle="Quản lý và cập nhật thông tin thiết bị, tài sản cố định"
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.assets.modal.location}</label>
              <select
                required
                value={formData.locationId}
                onChange={(e) => setFormData({ ...formData, locationId: e.target.value, spaceId: '' })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.assets.modal.space}</label>
              <select
                value={formData.spaceId}
                onChange={(e) => setFormData({ ...formData, spaceId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="">Chưa phân bổ (Dùng chung)</option>
                {availableSpaces.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.assets.modal.name}</label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Ví dụ: Smart TV Samsung 65 inch 4K OLED"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.assets.modal.code}</label>
              <input
                type="text"
                required
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden font-mono uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.assets.modal.category}</label>
              <input
                type="text"
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                placeholder="Điện tử, Cơ khí, Nội thất..."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.assets.modal.condition}</label>
              <select
                value={formData.condition}
                onChange={(e) => setFormData({ ...formData, condition: e.target.value as any })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="good">Tốt</option>
                <option value="needs_attention">Cần chú ý</option>
                <option value="damaged">Hư hỏng</option>
                <option value="lost">Thất lạc</option>
                <option value="disposed">Đã thanh lý</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.assets.modal.price}</label>
              <input
                type="number"
                value={formData.purchasePrice}
                onChange={(e) => setFormData({ ...formData, purchasePrice: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nhà cung cấp</label>
              <input
                type="text"
                value={formData.supplier}
                onChange={(e) => setFormData({ ...formData, supplier: e.target.value })}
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
              {vi.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

