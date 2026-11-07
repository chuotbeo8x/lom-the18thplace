import { useMutation } from '../../hooks/useMutation';
import { hasCapabilityWithLocation } from '../../services/permissionService';
import { assertEditSnapshotCurrent } from '../../services/editSnapshotGuard';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { Modal } from '../common/Modal';
import { vi, formatCurrency } from '../../locales/vi';
import { Plus, Search, Edit2, Box } from 'lucide-react';
import { Asset, AssetCondition } from '../../types';

type ReadScopedAsset = Asset & { readAccess?: 'full' | 'operational' };

export const AssetsView: React.FC = () => {
  const { organization, currentUser, assets, locations, spaces, currentLocationId, addAsset, updateAsset } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCondition, setFilterCondition] = useState<string>('all');
  const [filterCategory] = useState<string>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);

  const [formData, setFormData] = useState({
    locationId: currentLocationId || (locations[0]?.id || ''),
    spaceId: '',
    code: '',
    name: '',
    category: vi.screens.assets.dienTuGiaiTri,
    description: '',
    condition: 'good' as AssetCondition,
    purchaseDate: '2025-01-15',
    purchasePrice: 15000000,
    warrantyUntil: '2027-01-15',
    supplier: vi.screens.assets.congTyThietBiThuong,
    notes: '',
  });

  const scopeAssets = currentLocationId
    ? assets.filter((a) => a.locationId === currentLocationId)
    : assets;
  const availableLocations = currentLocationId
    ? locations.filter((location) => location.id === currentLocationId)
    : locations;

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
      category: vi.screens.assets.dienTuGiaiTri,
      description: '',
      condition: 'good',
      purchaseDate: '2025-01-15',
      purchasePrice: 15000000,
      warrantyUntil: '2027-01-15',
      supplier: vi.screens.assets.congTyThietBiThuong,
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
      assertEditSnapshotCurrent(editingAsset, assets.find((asset) => asset.id === editingAsset.id), vi.screens.assets.taiSan);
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

  const fieldClass = 'min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs';

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {mutationError && <p role="alert" className="break-words text-sm text-red-600">{mutationError}</p>}

      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-teal-500/10 text-teal-600 flex items-center justify-center shrink-0 font-bold">
            <Box className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">{vi.assets.title}</h1>
            <p className="mt-0.5 break-words text-xs text-slate-500">{vi.screens.assets.theoDoiChiTietThiet}{filteredAssets.length}{vi.screens.assets.taiSan2}</p>
          </div>
        </div>
        <button
          disabled={mutationPending || !availableLocations.some((l) => hasCapabilityWithLocation(currentUser, 'manageAssets', l.id))}
          onClick={handleOpenCreateModal}
          className="flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 sm:w-auto"
        >
          <Plus className="h-4 w-4" /> {vi.assets.addAsset}
        </button>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
            <input aria-label={vi.assets.searchPlaceholder}
              type="text"
              placeholder={vi.assets.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
            />
          </div>

          <select
            aria-label={vi.screens.assets.locTheoTinhTrang}
            value={filterCondition}
            onChange={(e) => setFilterCondition(e.target.value)}
            className="min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:w-auto sm:text-xs"
          >
            <option value="all">{vi.filters.allConditions}</option>
            <option value="good">{vi.statuses.good}</option>
            <option value="needs_attention">{vi.statuses.needs_attention}</option>
            <option value="damaged">{vi.statuses.damaged}</option>
            <option value="lost">{vi.statuses.lost}</option>
            <option value="disposed">{vi.statuses.disposed}</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
        {filteredAssets.map((asset) => {
          const loc = locations.find((l) => l.id === asset.locationId);
          const space = spaces.find((s) => s.id === asset.spaceId);
          const hasFullRead = ((asset as ReadScopedAsset).readAccess ?? 'full') === 'full';

          return (
            <div
              key={asset.id}
              className="flex min-w-0 flex-col justify-between space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs transition-all hover:border-slate-300"
            >
              <div className="min-w-0 space-y-2">
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="inline-block max-w-full break-all rounded bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-600">
                      {asset.code}
                    </span>
                    <h3 className="mt-1 break-words text-sm font-bold text-slate-900">{asset.name}</h3>
                  </div>
                  <div className="shrink-0"><Badge status={asset.condition} size="sm" /></div>
                </div>

                <div className="break-words text-xs font-medium text-slate-500">{vi.screens.assets.danhMuc}{asset.category}</div>
                <p className="break-words text-xs text-slate-600 line-clamp-2">{asset.description}</p>
              </div>

              <div className="space-y-2 rounded-lg border border-slate-200/80 bg-slate-50 p-2.5 text-xs">
                <div className="grid min-w-0 grid-cols-1 gap-0.5 text-slate-600 min-[430px]:grid-cols-[auto_minmax(0,1fr)] min-[430px]:gap-2">
                  <span className="text-slate-500">{vi.screens.assets.diaDiem}</span>
                  <span className="min-w-0 break-words font-semibold text-slate-900 min-[430px]:text-right">{loc?.name}</span>
                </div>
                <div className="grid min-w-0 grid-cols-1 gap-0.5 text-slate-600 min-[430px]:grid-cols-[auto_minmax(0,1fr)] min-[430px]:gap-2">
                  <span className="text-slate-500">{vi.screens.assets.khuVucPhong}</span>
                  <span className="min-w-0 break-words font-semibold text-slate-900 min-[430px]:text-right">{space?.name || vi.screens.assets.chuaPhanBo}</span>
                </div>
              </div>

              <div className="flex min-w-0 flex-col gap-2 border-t border-slate-100 pt-2 text-xs text-slate-500 min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between">
                <span className="break-words">
                  {hasFullRead ? vi.screens.assets.giaTri(formatCurrency(asset.purchasePrice || 0)) : vi.screens.assets.giaTriGioiHanQuyen}
                </span>
                <button
                  disabled={mutationPending || !hasCapabilityWithLocation(currentUser, 'manageAssets', asset.locationId)}
                  onClick={() => handleOpenEditModal(asset)}
                  className="flex min-h-11 w-full items-center justify-center gap-1 rounded-lg text-xs font-semibold text-indigo-600 hover:bg-indigo-50 min-[430px]:w-auto min-[430px]:px-3"
                >
                  <Edit2 className="h-3 w-3" /> {vi.common.edit}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingAsset ? vi.screens.assets.chinhSuaTaiSan : vi.assets.addAsset}
        subtitle={vi.screens.assets.quanLyVaCapNhat}
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {mutationError && <p role="alert" className="break-words text-sm text-red-600">{mutationError}</p>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="assets-view-field-1" className="mb-1 block text-xs font-semibold text-slate-700">{vi.assets.modal.location}</label>
              <select id="assets-view-field-1"
                required
                disabled={Boolean(editingAsset || currentLocationId)}
                value={formData.locationId}
                onChange={(e) => setFormData({ ...formData, locationId: e.target.value, spaceId: '' })}
                className={fieldClass}
              >
                {availableLocations.map((loc) => (
                  <option key={loc.id} value={loc.id}>{loc.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="assets-view-field-2" className="mb-1 block text-xs font-semibold text-slate-700">{vi.assets.modal.space}</label>
              <select id="assets-view-field-2"
                value={formData.spaceId}
                onChange={(e) => setFormData({ ...formData, spaceId: e.target.value })}
                className={fieldClass}
              >
                <option value="">{vi.screens.assets.chuaPhanBoDungChung}</option>
                {availableSpaces.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="assets-view-field-3" className="mb-1 block text-xs font-semibold text-slate-700">{vi.assets.modal.name}</label>
              <input id="assets-view-field-3"
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder={vi.screens.assets.viDuSmartTvSamsung}
                className={fieldClass}
              />
            </div>

            <div>
              <label htmlFor="assets-view-field-4" className="mb-1 block text-xs font-semibold text-slate-700">{vi.assets.modal.code}</label>
              <input id="assets-view-field-4"
                type="text"
                required
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                className={`${fieldClass} font-mono uppercase`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="assets-view-field-5" className="mb-1 block text-xs font-semibold text-slate-700">{vi.assets.modal.category}</label>
              <input id="assets-view-field-5"
                type="text"
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                placeholder={vi.screens.assets.dienTuCoKhiNoi}
                className={fieldClass}
              />
            </div>

            <div>
              <label htmlFor="assets-view-field-6" className="mb-1 block text-xs font-semibold text-slate-700">{vi.assets.modal.condition}</label>
              <select id="assets-view-field-6"
                value={formData.condition}
                onChange={(e) => setFormData({ ...formData, condition: e.target.value as AssetCondition })}
                className={fieldClass}
              >
                <option value="good">{vi.statuses.good}</option>
                <option value="needs_attention">{vi.statuses.needs_attention}</option>
                <option value="damaged">{vi.statuses.damaged}</option>
                <option value="lost">{vi.statuses.lost}</option>
                <option value="disposed">{vi.statuses.disposed}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="assets-view-field-7" className="mb-1 block text-xs font-semibold text-slate-700">{vi.assets.modal.price}</label>
              <input id="assets-view-field-7"
                type="number"
                value={formData.purchasePrice}
                onChange={(e) => setFormData({ ...formData, purchasePrice: Number(e.target.value) })}
                className={fieldClass}
              />
            </div>

            <div>
              <label htmlFor="assets-view-field-8" className="mb-1 block text-xs font-semibold text-slate-700">{vi.screens.assets.nhaCungCap}</label>
              <input id="assets-view-field-8"
                type="text"
                value={formData.supplier}
                onChange={(e) => setFormData({ ...formData, supplier: e.target.value })}
                className={fieldClass}
              />
            </div>
          </div>

          <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-sm sm:static sm:mx-0 sm:flex-row sm:justify-end sm:bg-white sm:p-0 sm:pt-4 sm:backdrop-blur-none">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="min-h-11 w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 sm:w-auto"
            >
              {vi.common.cancel}
            </button>
            <button
              disabled={mutationPending}
              type="submit"
              className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 sm:w-auto"
            >
              {vi.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};