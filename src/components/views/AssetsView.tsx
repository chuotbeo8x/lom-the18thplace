import { useMutation } from '../../hooks/useMutation';
import {
  canManageAssetFinancials,
  hasCapabilityWithLocation,
} from '../../services/permissionService';
import { assertEditSnapshotCurrent } from '../../services/editSnapshotGuard';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { EmptyState } from '../common/EmptyState';
import { Modal } from '../common/Modal';
import { Notice, type NoticeMessage } from '../common/Notice';
import { SearchableSelect } from '../common/SearchableSelect';
import { vi, formatCurrency, getLocalizedStatus } from '../../locales/vi';
import { Plus, Search, Edit2, Box } from 'lucide-react';
import { Asset, AssetCondition } from '../../types';

type ReadScopedAsset = Asset & { readAccess?: 'full' | 'operational' };

export const AssetsView: React.FC = () => {
  const { organization, currentUser, assets, locations, spaces, currentLocationId, addAsset, updateAsset } = useApp();
  const { runMutation, mutationPending, mutationError, clearError } = useMutation();

  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCondition, setFilterCondition] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [pendingDisposeConfirm, setPendingDisposeConfirm] = useState<{
    parsedPrice: number | undefined;
    isEdit: boolean;
  } | null>(null);

  const availableLocations = currentLocationId
    ? locations.filter((location) => location.id === currentLocationId)
    : locations;
  const creatableLocations = availableLocations.filter((l) =>
    hasCapabilityWithLocation(currentUser, 'manageAssets', l.id),
  );

  const [formData, setFormData] = useState({
    locationId: creatableLocations[0]?.id || currentLocationId || (locations[0]?.id || ''),
    spaceId: '',
    code: '',
    name: '',
    category: vi.screens.assets.dienTuGiaiTri,
    description: '',
    condition: 'good' as AssetCondition,
    purchaseDate: '',
    purchasePrice: '',
    warrantyUntil: '',
    supplier: '',
    notes: '',
  });

  const scopeAssets = currentLocationId
    ? assets.filter((a) => a.locationId === currentLocationId)
    : assets;
  const categories = Array.from(new Set(scopeAssets.map((a) => a.category).filter(Boolean)));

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
  const canEditFinancials = canManageAssetFinancials(
    currentUser,
    formData.locationId,
    editingAsset?.condition === 'disposed',
  );

  const handleOpenCreateModal = () => {
    clearError();
    setEditingAsset(null);
    const locId = creatableLocations[0]?.id || currentLocationId || (locations[0]?.id || '');
    setFormData({
      locationId: locId,
      spaceId: '',
      code: `AST-${Math.floor(100 + Math.random() * 900)}`,
      name: '',
      category: vi.screens.assets.dienTuGiaiTri,
      description: '',
      condition: 'good',
      purchaseDate: '',
      purchasePrice: '',
      warrantyUntil: '',
      supplier: '',
      notes: '',
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (asset: Asset) => {
    clearError();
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
      purchasePrice: asset.purchasePrice != null ? String(asset.purchasePrice) : '',
      warrantyUntil: asset.warrantyUntil || '',
      supplier: asset.supplier || '',
      notes: asset.notes || '',
    });
    setIsModalOpen(true);
  };

  const executeAssetSave = async (parsedPrice: number | undefined, isEdit: boolean) => {
    let saved = false;
    const ok = await runMutation(async () => {
      if (isEdit && editingAsset) {
        assertEditSnapshotCurrent(editingAsset, assets.find((asset) => asset.id === editingAsset.id), vi.screens.assets.taiSan);
        await updateAsset({
          ...editingAsset,
          locationId: formData.locationId,
          spaceId: formData.spaceId || undefined,
          code: formData.code,
          name: formData.name,
          category: formData.category,
          description: formData.description,
          condition: formData.condition,
          purchaseDate: canEditFinancials ? (formData.purchaseDate || undefined) : editingAsset.purchaseDate,
          purchasePrice: canEditFinancials ? parsedPrice : editingAsset.purchasePrice,
          warrantyUntil: canEditFinancials ? (formData.warrantyUntil || undefined) : editingAsset.warrantyUntil,
          supplier: canEditFinancials ? (formData.supplier || undefined) : editingAsset.supplier,
          notes: formData.notes || undefined,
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
          purchaseDate: canEditFinancials ? (formData.purchaseDate || undefined) : undefined,
          purchasePrice: canEditFinancials ? parsedPrice : undefined,
          warrantyUntil: canEditFinancials ? (formData.warrantyUntil || undefined) : undefined,
          supplier: canEditFinancials ? (formData.supplier || undefined) : undefined,
          notes: formData.notes || undefined,
        });
      }
      saved = true;
      setPendingDisposeConfirm(null);
      setIsModalOpen(false);
    });
    if (ok && saved) {
      setNotice({
        tone: 'success',
        text: isEdit ? vi.screens.assets.taiSanUpdatedSuccess : vi.screens.assets.taiSanCreatedSuccess,
      });
    } else if (!ok) {
      setPendingDisposeConfirm(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.code) return;

    const trimmedPrice = formData.purchasePrice.trim();
    let parsedPrice: number | undefined;
    if (trimmedPrice !== '') {
      const numeric = Number(trimmedPrice);
      if (!Number.isFinite(numeric) || numeric < 0) {
        void runMutation(async () => {
          throw new Error(vi.messages.invalidInputData);
        });
        return;
      }
      parsedPrice = numeric;
    }

    const severe = formData.condition === 'damaged' || formData.condition === 'lost' || formData.condition === 'disposed';
    const conditionEscalated = severe && (!editingAsset || editingAsset.condition !== formData.condition);
    if (conditionEscalated) {
      clearError();
      setPendingDisposeConfirm({ parsedPrice, isEdit: Boolean(editingAsset) });
      return;
    }

    void executeAssetSave(parsedPrice, Boolean(editingAsset));
  };

  const fieldClass = 'min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs';
  const hasOpenModal = isModalOpen || Boolean(pendingDisposeConfirm);
  const isFiltered = Boolean(searchQuery.trim() || filterCondition !== 'all' || filterCategory !== 'all');

  return (
    <div className="space-y-6 pb-12">
      {mutationError && !hasOpenModal && <p role="alert" className="break-words text-sm text-rose-700">{mutationError}</p>}
      <Notice notice={notice} onDismiss={() => setNotice(null)} />

      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
            <Box aria-hidden="true" className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">{vi.assets.title}</h1>
            <p className="mt-0.5 break-words text-xs tabular-nums text-slate-600">{vi.screens.assets.theoDoiChiTietThiet}{filteredAssets.length}{vi.screens.assets.taiSan2}</p>
          </div>
        </div>
        {creatableLocations.length > 0 && (
          <button
            type="button"
            disabled={mutationPending}
            onClick={handleOpenCreateModal}
            className="flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 disabled:opacity-50 sm:w-auto cursor-pointer"
          >
            <Plus aria-hidden="true" className="h-4 w-4" /> {vi.assets.addAsset}
          </button>
        )}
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

          <div className="grid w-full grid-cols-1 gap-2 min-[430px]:grid-cols-2 sm:w-auto">
            <SearchableSelect
              aria-label={vi.assets.category}
              value={filterCategory}
              onChange={(val) => setFilterCategory(val)}
              options={[
                { value: 'all', label: vi.screens.assets.tatCaDanhMuc },
                ...categories.map((cat) => ({ value: cat, label: cat })),
              ]}
              className="min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:w-auto sm:text-xs"
            />

            <SearchableSelect
              aria-label={vi.screens.assets.locTheoTinhTrang}
              value={filterCondition}
              onChange={(val) => setFilterCondition(val)}
              options={[
                { value: 'all', label: vi.filters.allConditions },
                { value: 'good', label: vi.statuses.good },
                { value: 'needs_attention', label: vi.statuses.needs_attention },
                { value: 'damaged', label: vi.statuses.damaged },
                { value: 'lost', label: vi.statuses.lost },
                { value: 'disposed', label: vi.statuses.disposed },
              ]}
              className="min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:w-auto sm:text-xs"
            />
          </div>
        </div>
      </div>

      {filteredAssets.length === 0 ? (
        <EmptyState
          title={vi.empty.noAssets}
          isFiltered={scopeAssets.length > 0 && isFiltered}
          onClearFilters={() => {
            setSearchQuery('');
            setFilterCondition('all');
            setFilterCategory('all');
          }}
          actionLabel={creatableLocations.length > 0 ? vi.assets.addAsset : undefined}
          onAction={creatableLocations.length > 0 ? handleOpenCreateModal : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 lg:gap-6">
          {filteredAssets.map((asset) => {
            const loc = locations.find((l) => l.id === asset.locationId);
            const space = spaces.find((s) => s.id === asset.spaceId);
            const hasFullRead = ((asset as ReadScopedAsset).readAccess ?? 'full') === 'full';
            const canEditAsset = hasCapabilityWithLocation(currentUser, 'manageAssets', asset.locationId);

            return (
              <div
                key={asset.id}
                className="flex min-w-0 flex-col justify-between space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs transition-all hover:border-slate-300"
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-block max-w-full break-all rounded bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700">
                        {asset.code}
                      </span>
                      <h2 className="mt-1 break-words text-sm font-bold text-slate-900">{asset.name}</h2>
                    </div>
                    <div className="shrink-0"><Badge status={asset.condition} size="sm" /></div>
                  </div>

                  <div className="break-words text-xs font-medium text-slate-600">{vi.screens.assets.danhMuc}{asset.category}</div>
                  <p className="break-words text-xs text-slate-600 line-clamp-2">{asset.description}</p>
                </div>

                <div className="space-y-2 rounded-lg border border-slate-200/80 bg-slate-50 p-2.5 text-xs">
                  <div className="grid min-w-0 grid-cols-1 gap-0.5 text-slate-600 min-[430px]:grid-cols-[auto_minmax(0,1fr)] min-[430px]:gap-2">
                    <span className="text-slate-600">{vi.screens.assets.diaDiem}</span>
                    <span className="min-w-0 break-words font-semibold text-slate-900 min-[430px]:text-right">{loc?.name}</span>
                  </div>
                  <div className="grid min-w-0 grid-cols-1 gap-0.5 text-slate-600 min-[430px]:grid-cols-[auto_minmax(0,1fr)] min-[430px]:gap-2">
                    <span className="text-slate-600">{vi.screens.assets.khuVucPhong}</span>
                    <span className="min-w-0 break-words font-semibold text-slate-900 min-[430px]:text-right">{space?.name || vi.screens.assets.chuaPhanBo}</span>
                  </div>
                </div>

                <div className="flex min-w-0 flex-col gap-2 border-t border-slate-100 pt-2 text-xs text-slate-600 min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between">
                  <span className="break-words tabular-nums">
                    {hasFullRead
                      ? (asset.purchasePrice != null ? vi.screens.assets.giaTri(formatCurrency(asset.purchasePrice)) : '—')
                      : vi.screens.assets.giaTriGioiHanQuyen}
                  </span>
                  {canEditAsset && (
                    <button
                      type="button"
                      disabled={mutationPending}
                      onClick={() => handleOpenEditModal(asset)}
                      className="flex min-h-11 w-full items-center justify-center gap-1 rounded-lg text-xs font-semibold text-indigo-700 hover:bg-indigo-50 min-[430px]:w-auto min-[430px]:px-3 cursor-pointer"
                    >
                      <Edit2 aria-hidden="true" className="h-3 w-3" /> {vi.common.edit}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          clearError();
          setIsModalOpen(false);
        }}
        title={editingAsset ? vi.screens.assets.chinhSuaTaiSan : vi.assets.addAsset}
        subtitle={vi.screens.assets.quanLyVaCapNhat}
        maxWidth="lg"
        error={mutationError}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {!canEditFinancials && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              {vi.screens.assets.chiQuanLyMoiSuaTaiChinh}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="assets-view-field-1" className="mb-1 block text-xs font-semibold text-slate-700">{vi.assets.modal.location}</label>
              <SearchableSelect
                id="assets-view-field-1"
                required
                disabled={Boolean(editingAsset || currentLocationId)}
                value={formData.locationId}
                onChange={(locationId) => setFormData({ ...formData, locationId, spaceId: '' })}
                options={(editingAsset
                  ? availableLocations
                  : creatableLocations.length > 0
                    ? creatableLocations
                    : availableLocations
                ).map((loc) => ({
                  value: loc.id,
                  label: loc.name,
                  keywords: loc.code,
                }))}
                className={fieldClass}
              />
            </div>

            <div>
              <label htmlFor="assets-view-field-2" className="mb-1 block text-xs font-semibold text-slate-700">{vi.assets.modal.space}</label>
              <SearchableSelect
                id="assets-view-field-2"
                value={formData.spaceId}
                onChange={(spaceId) => setFormData({ ...formData, spaceId })}
                options={[
                  { value: '', label: vi.screens.assets.chuaPhanBoDungChung },
                  ...availableSpaces.map((s) => ({
                    value: s.id,
                    label: `${s.name} (${s.code})`,
                    keywords: s.code,
                  })),
                ]}
                className={fieldClass}
              />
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
              <SearchableSelect
                id="assets-view-field-6"
                value={formData.condition}
                onChange={(val) => setFormData({ ...formData, condition: val as AssetCondition })}
                options={[
                  { value: 'good', label: vi.statuses.good },
                  { value: 'needs_attention', label: vi.statuses.needs_attention },
                  { value: 'damaged', label: vi.statuses.damaged },
                  { value: 'lost', label: vi.statuses.lost },
                  {
                    value: 'disposed',
                    label: vi.statuses.disposed,
                    disabled: !canEditFinancials && formData.condition !== 'disposed',
                  },
                ]}
                className={fieldClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="assets-view-field-7" className="mb-1 block text-xs font-semibold text-slate-700">{vi.assets.modal.price}</label>
              <input id="assets-view-field-7"
                type="number"
                min={0}
                disabled={!canEditFinancials}
                value={formData.purchasePrice}
                onChange={(e) => setFormData({ ...formData, purchasePrice: e.target.value })}
                className={`${fieldClass} font-mono tabular-nums`}
              />
              {Number(formData.purchasePrice) > 0 && (
                <p className="mt-1 text-xs font-medium tabular-nums text-indigo-700">
                  {vi.screens.bookings.xemTruocSoTien(formatCurrency(Number(formData.purchasePrice)))}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="assets-view-field-8" className="mb-1 block text-xs font-semibold text-slate-700">{vi.screens.assets.nhaCungCap}</label>
              <input id="assets-view-field-8"
                type="text"
                disabled={!canEditFinancials}
                value={formData.supplier}
                onChange={(e) => setFormData({ ...formData, supplier: e.target.value })}
                className={fieldClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="assets-view-field-9" className="mb-1 block text-xs font-semibold text-slate-700">{vi.screens.assets.ngayMua}</label>
              <input id="assets-view-field-9"
                type="date"
                disabled={!canEditFinancials}
                value={formData.purchaseDate}
                onChange={(e) => setFormData({ ...formData, purchaseDate: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="assets-view-field-10" className="mb-1 block text-xs font-semibold text-slate-700">{vi.screens.assets.hanBaoHanh}</label>
              <input id="assets-view-field-10"
                type="date"
                disabled={!canEditFinancials}
                value={formData.warrantyUntil}
                onChange={(e) => setFormData({ ...formData, warrantyUntil: e.target.value })}
                className={fieldClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="assets-view-field-11" className="mb-1 block text-xs font-semibold text-slate-700">{vi.screens.assets.moTaThietBi}</label>
              <textarea id="assets-view-field-11"
                rows={2}
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="assets-view-field-12" className="mb-1 block text-xs font-semibold text-slate-700">{vi.screens.assets.ghiChuTaiSan}</label>
              <textarea id="assets-view-field-12"
                rows={2}
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                className={fieldClass}
              />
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
              {mutationPending ? vi.common.saving : vi.common.save}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(pendingDisposeConfirm)}
        onClose={() => {
          if (!mutationPending) {
            clearError();
            setPendingDisposeConfirm(null);
          }
        }}
        onConfirm={async () => {
          if (!pendingDisposeConfirm) return;
          await executeAssetSave(pendingDisposeConfirm.parsedPrice, pendingDisposeConfirm.isEdit);
        }}
        title={vi.confirmActions.disposeAssetTitle(getLocalizedStatus(formData.condition))}
        message={vi.confirmActions.disposeAssetMessage(formData.name || formData.code)}
        tone="warning"
        pending={mutationPending}
        error={mutationError}
      />

      <Notice notice={notice} onDismiss={() => setNotice(null)} />
    </div>
  );
};