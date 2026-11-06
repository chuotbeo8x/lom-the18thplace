import { useMutation } from '../../hooks/useMutation';
import {
  hasCapability,
  canManageInventoryCatalog,
  canManageStockLocationsAtLocation,
  canConfigureInventoryAtLocation,
  canRecordStockMovementType,
} from '../../services/permissionService';
import React, { useState, useMemo } from 'react';
import { HistoryFooter } from '../common/HistoryFooter';
import { useApp } from '../../context/AppContext';
import {
  Package,
  Plus,
  ArrowRightLeft,
  ArrowUpRight,
  ArrowDownLeft,
  AlertTriangle,
  Boxes,
  MapPin,
  History,
  Search,
  SlidersHorizontal,
  X,
  CheckCircle2,
  TrendingDown,
  Info,
  Layers,
  Settings2,
} from 'lucide-react';
import {
  InventoryItem,
  StockLocation,
  StockMovementType,
  InventoryCategory,
} from '../../types';
import { InventoryService } from '../../services/inventoryService';
import { formatOperationalDateTime } from '../../services/operationalPresentation';
import {
  formatStockLocationQuantitySummary,
  getActiveInventoryCategories,
  getActiveInventoryItems,
} from '../../services/inventoryAggregatePresentation';
import { vi } from '../../locales/vi';

const MOVEMENT_TYPE_OPTIONS: Array<{ value: StockMovementType; label: string }> = [
  { value: 'stock_in', label: vi.inventory.movementTypes.stock_in },
  { value: 'stock_out', label: vi.inventory.movementTypes.stock_out },
  { value: 'consumption', label: vi.inventory.movementTypes.consumption },
  { value: 'transfer', label: vi.inventory.movementTypes.transfer },
  { value: 'adjustment_in', label: vi.inventory.movementTypes.adjustment_in },
  { value: 'adjustment_out', label: vi.inventory.movementTypes.adjustment_out },
  { value: 'damaged', label: vi.inventory.movementTypes.damaged },
  { value: 'lost', label: vi.inventory.movementTypes.lost },
];

export const InventoryView: React.FC = () => {
  const { organization,
    inventoryCategories,
    inventoryItems,
    stockLocations,
    stockBalances,
    stockMovements,
    locationInventorySettings,
    locations,
    currentLocationId,
    currentUser,
    hasMoreStockMovements,
    loadMoreStockMovements,
    addInventoryCategory,
    addInventoryItem,
    updateInventoryItem,
    addStockLocation,
    recordStockMovement,
    updateLocationInventorySetting,
  } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();

  const activeInventoryCategories = useMemo(
    () => getActiveInventoryCategories(inventoryCategories),
    [inventoryCategories]
  );
  const activeInventoryItems = useMemo(
    () => getActiveInventoryItems(inventoryItems),
    [inventoryItems]
  );

  // Active Sub-tab
  const [activeTab, setActiveTab] = useState<'overview' | 'locations' | 'movements' | 'settings'>('overview');

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<'all' | 'low_stock' | 'out_of_stock'>('all');
  const [selectedStockLocationFilter, setSelectedStockLocationFilter] = useState<string>('all');

  // Modals
  const [isNewItemModalOpen, setIsNewItemModalOpen] = useState(false);
  const [isNewCategoryModalOpen, setIsNewCategoryModalOpen] = useState(false);
  const [isNewStockLocationModalOpen, setIsNewStockLocationModalOpen] = useState(false);
  const [isMovementModalOpen, setIsMovementModalOpen] = useState(false);
  const [selectedMovementItem, setSelectedMovementItem] = useState<InventoryItem | null>(null);

  // Form State - New Item
  const [newItemData, setNewItemData] = useState({
    categoryId: activeInventoryCategories[0]?.id || '',
    name: '',
    code: '',
    description: '',
    baseUnit: 'chai',
    minimumStock: 10,
  });

  // Form State - New Category
  const [newCatData, setNewCatData] = useState({
    name: '',
    description: '',
  });

  // Form State - New Stock Location
  const [newStockLocData, setNewStockLocData] = useState({
    locationId: currentLocationId || locations[0]?.id || '',
    name: '',
    code: '',
    description: '',
  });

  // Form State - Stock Movement
  const [movementForm, setMovementForm] = useState<{
    inventoryItemId: string;
    type: StockMovementType;
    fromStockLocationId: string;
    toStockLocationId: string;
    quantity: number;
    reason: string;
    note: string;
  }>({
    inventoryItemId: '',
    type: 'stock_in',
    fromStockLocationId: '',
    toStockLocationId: '',
    quantity: 1,
    reason: '',
    note: '',
  });

  const [movementError, setMovementError] = useState<string | null>(null);
  const [movementSuccess, setMovementSuccess] = useState<string | null>(null);
  const [isSubmittingMovement, setIsSubmittingMovement] = useState(false);
  const [minimumStockDrafts, setMinimumStockDrafts] = useState<Record<string, { value: string; base: number }>>({});

  // Active Locations List
  const activeLocationsList = useMemo(() => {
    if (currentLocationId) {
      return locations.filter((l) => l.id === currentLocationId);
    }
    return locations;
  }, [locations, currentLocationId]);

  // Relevant Stock Locations
  const relevantStockLocations = useMemo(() => {
    if (currentLocationId) {
      return stockLocations.filter((sl) => sl.locationId === currentLocationId && sl.active);
    }
    return stockLocations.filter((sl) => sl.active);
  }, [stockLocations, currentLocationId]);

  // Compute Item Summaries for the active operational catalog only. The full
  // catalog remains in provider state for historical relationship resolution.
  const itemSummaries = useMemo(() => {
    return activeInventoryItems.map((item) => {
      const summary = InventoryService.calculateItemStockSummary(
        item.id,
        currentLocationId || undefined,
        inventoryItems,
        stockBalances,
        stockLocations,
        locationInventorySettings
      );
      return {
        item,
        summary,
      };
    });
  }, [activeInventoryItems, inventoryItems, currentLocationId, stockBalances, stockLocations, locationInventorySettings]);

  // Metrics
  const metrics = useMemo(() => {
    const total = itemSummaries.length;
    const lowStock = itemSummaries.filter((s) => s.summary.status === 'low_stock').length;
    const outOfStock = itemSummaries.filter((s) => s.summary.status === 'out_of_stock').length;
    const healthy = total - lowStock - outOfStock;
    return { total, lowStock, outOfStock, healthy };
  }, [itemSummaries]);

  // Filtered Items
  const filteredItemSummaries = useMemo(() => {
    return itemSummaries.filter(({ item, summary }) => {
      // Category filter
      if (selectedCategoryId !== 'all' && item.categoryId !== selectedCategoryId) {
        return false;
      }
      // Status filter
      if (selectedStatusFilter === 'low_stock' && summary.status !== 'low_stock') {
        return false;
      }
      if (selectedStatusFilter === 'out_of_stock' && summary.status !== 'out_of_stock') {
        return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = item.name.toLowerCase().includes(q);
        const matchesCode = item.code.toLowerCase().includes(q);
        if (!matchesName && !matchesCode) return false;
      }
      return true;
    });
  }, [itemSummaries, selectedCategoryId, selectedStatusFilter, searchQuery]);

  // Capabilities are UX projections only. The database/RPC remains authoritative.
  const movementLocationId = currentLocationId || activeLocationsList[0]?.id || '';
  const canManageItems = canManageInventoryCatalog(currentUser);
  const canManageStockLocs = activeLocationsList.some((loc) =>
    canManageStockLocationsAtLocation(currentUser, loc.id)
  );
  const allowedMovementOptions = movementLocationId
    ? MOVEMENT_TYPE_OPTIONS.filter((option) =>
        canRecordStockMovementType(currentUser, movementLocationId, option.value)
      )
    : [];
  const canRecordMovement = allowedMovementOptions.length > 0;
  const canRecordPrivilegedMovement = movementLocationId
    ? canRecordStockMovementType(currentUser, movementLocationId, 'stock_in')
    : false;

  const clearMinimumStockDraft = (key: string) => {
    setMinimumStockDrafts((previous) => {
      if (!(key in previous)) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const commitMinimumStockDraft = (key: string, locationId: string, inventoryItemId: string, canonicalValue: number) => {
    const draft = minimumStockDrafts[key];
    if (!draft) return;

    const raw = draft.value.trim();
    const nextValue = raw === '' ? Number.NaN : Number(raw);
    if (!Number.isFinite(nextValue) || nextValue < 0) {
      clearMinimumStockDraft(key);
      return;
    }

    if (draft.base !== canonicalValue) {
      clearMinimumStockDraft(key);
      void runMutation(async () => {
        throw new Error('Định mức đã thay đổi trong lúc chỉnh sửa. Dữ liệu mới nhất đã được giữ lại.');
      });
      return;
    }

    if (nextValue === canonicalValue) {
      clearMinimumStockDraft(key);
      return;
    }

    void runMutation(async () => {
      await updateLocationInventorySetting({
        organizationId: organization.id,
        locationId,
        inventoryItemId,
        minimumStock: nextValue,
        active: true,
      });
      clearMinimumStockDraft(key);
    });
  };

  // Open Movement Modal handler
  const handleOpenMovementModal = (item?: InventoryItem, requestedType?: StockMovementType) => {
    const targetItem = item || activeInventoryItems[0];
    const defaultType = requestedType && allowedMovementOptions.some((option) => option.value === requestedType)
      ? requestedType
      : allowedMovementOptions[0]?.value;
    if (!targetItem || !defaultType || !movementLocationId) return;

    setSelectedMovementItem(targetItem);
    setMovementForm({
      inventoryItemId: targetItem.id,
      type: defaultType,
      fromStockLocationId: relevantStockLocations[0]?.id || '',
      toStockLocationId: relevantStockLocations[1]?.id || relevantStockLocations[0]?.id || '',
      quantity: 1,
      reason: '',
      note: '',
    });
    setMovementError(null);
    setMovementSuccess(null);
    setIsMovementModalOpen(true);
  };

  // Submit Stock Movement
  const handleSubmitMovement = (e: React.FormEvent) => runMutation(async () => {
    e.preventDefault();
    setMovementError(null);
    setMovementSuccess(null);
    setIsSubmittingMovement(true);

    const targetItem = activeInventoryItems.find((i) => i.id === movementForm.inventoryItemId);
    if (!targetItem) {
      setMovementError('Không tìm thấy vật tư đang hoạt động.');
      setIsSubmittingMovement(false);
      return;
    }

    const locId = currentLocationId || locations[0]?.id || '';
    if (!locId || !canRecordStockMovementType(currentUser, locId, movementForm.type)) {
      setMovementError('Bạn không có quyền thực hiện loại biến động kho này.');
      setIsSubmittingMovement(false);
      return;
    }

    const result = await recordStockMovement({
      locationId: locId,
      inventoryItemId: movementForm.inventoryItemId,
      type: movementForm.type,
      fromStockLocationId: movementForm.type === 'stock_in' || movementForm.type === 'adjustment_in' ? undefined : movementForm.fromStockLocationId,
      toStockLocationId: movementForm.type === 'stock_out' || movementForm.type === 'consumption' || movementForm.type === 'adjustment_out' || movementForm.type === 'damaged' || movementForm.type === 'lost' ? undefined : movementForm.toStockLocationId,
      quantity: Number(movementForm.quantity),
      unit: targetItem.baseUnit,
      reason: movementForm.reason.trim() || undefined,
      note: movementForm.note.trim() || undefined,
      referenceType: 'manual',
    });

    setIsSubmittingMovement(false);

    if (result.success) {
      setMovementSuccess('Thực hiện giao dịch kho thành công!');
      setTimeout(() => {
        setIsMovementModalOpen(false);
        setMovementSuccess(null);
      }, 1000);
    } else {
      setMovementError(result.error || 'Thao tác thất bại.');
    }
  });

  // Submit New Item
  const handleCreateItem = (e: React.FormEvent) => runMutation(async () => {
    e.preventDefault();
    if (!newItemData.name || !newItemData.code) return;

    await addInventoryItem({
      organizationId: organization.id,
      categoryId: newItemData.categoryId || activeInventoryCategories[0]?.id || 'cat-other',
      name: newItemData.name.trim(),
      code: newItemData.code.trim().toUpperCase(),
      description: newItemData.description.trim(),
      baseUnit: newItemData.baseUnit.trim(),
      minimumStock: Number(newItemData.minimumStock) || 0,
      active: true,
    });

    setIsNewItemModalOpen(false);
    setNewItemData({
      categoryId: activeInventoryCategories[0]?.id || '',
      name: '',
      code: '',
      description: '',
      baseUnit: 'chai',
      minimumStock: 10,
    });
  });

  // Submit New Category
  const handleCreateCategory = (e: React.FormEvent) => runMutation(async () => {
    e.preventDefault();
    if (!newCatData.name) return;

    await addInventoryCategory({
      organizationId: organization.id,
      name: newCatData.name.trim(),
      description: newCatData.description.trim(),
      active: true,
    });

    setIsNewCategoryModalOpen(false);
    setNewCatData({ name: '', description: '' });
  });

  // Submit New Stock Location
  const handleCreateStockLocation = (e: React.FormEvent) => runMutation(async () => {
    e.preventDefault();
    if (!newStockLocData.name || !newStockLocData.code) return;

    await addStockLocation({
      organizationId: organization.id,
      locationId: newStockLocData.locationId,
      name: newStockLocData.name.trim(),
      code: newStockLocData.code.trim().toUpperCase(),
      description: newStockLocData.description.trim(),
      active: true,
    });

    setIsNewStockLocationModalOpen(false);
    setNewStockLocData({
      locationId: currentLocationId || locations[0]?.id || '',
      name: '',
      code: '',
      description: '',
    });
  });

  return (
    <div className="space-y-6 pb-12">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-2xs">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              {vi.inventory.title}
            </h1>
            <p className="text-sm text-slate-500">
              {currentLocationId
                ? vi.inventory.subtitleLocation(locations.find((l) => l.id === currentLocationId)?.name || '')
                : vi.inventory.subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {canRecordMovement && (
            <button
              onClick={() => handleOpenMovementModal()}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm rounded-xl transition-colors shadow-2xs cursor-pointer"
            >
              <ArrowRightLeft className="w-4 h-4" />
              <span>{canRecordPrivilegedMovement ? vi.inventory.actions.recordMovement : vi.inventory.actions.recordConsumption}</span>
            </button>
          )}

          {canManageItems && (
            <button
              onClick={() => setIsNewItemModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm rounded-xl transition-colors shadow-2xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{vi.inventory.actions.addItem}</span>
            </button>
          )}
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Tổng mặt hàng tiêu hao
            </span>
            <div className="text-2xl font-bold text-slate-900 mt-1">{metrics.total}</div>
            <div className="text-xs text-slate-500 mt-0.5">{activeInventoryCategories.length} danh mục quản lý</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center">
            <Boxes className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
              {vi.inventory.levels.optimal}
            </span>
            <div className="text-2xl font-bold text-emerald-700 mt-1">{metrics.healthy}</div>
            <div className="text-xs text-emerald-600/80 mt-0.5">Trên định mức tối thiểu</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-600">
              {vi.inventory.levels.low}
            </span>
            <div className="text-2xl font-bold text-amber-700 mt-1">{metrics.lowStock}</div>
            <div className="text-xs text-amber-600/80 mt-0.5">Cần bổ sung kho sớm</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <TrendingDown className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-rose-600">
              {vi.inventory.levels.out_of_stock}
            </span>
            <div className="text-2xl font-bold text-rose-700 mt-1">{metrics.outOfStock}</div>
            <div className="text-xs text-rose-600/80 mt-0.5">Khẩn cấp cần nhập hàng</div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Tabs Bar */}
      <div className="flex border-b border-slate-200 bg-white px-4 rounded-xl shadow-2xs overflow-x-auto">
        <button
          onClick={() => setActiveTab('overview')}
          className={`flex items-center gap-2 px-4 py-3.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'overview'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Boxes className="w-4 h-4" />
          <span>{vi.inventory.tabs.items} ({filteredItemSummaries.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('locations')}
          className={`flex items-center gap-2 px-4 py-3.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'locations'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <MapPin className="w-4 h-4" />
          <span>{vi.inventory.tabs.stockLocations} ({relevantStockLocations.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('movements')}
          className={`flex items-center gap-2 px-4 py-3.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'movements'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <History className="w-4 h-4" />
          <span>{vi.inventory.tabs.movements} ({stockMovements.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('settings')}
          className={`flex items-center gap-2 px-4 py-3.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'settings'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Settings2 className="w-4 h-4" />
          <span>{vi.inventory.actions.configureParLevels}</span>
        </button>
      </div>

      {/* TAB 1: OVERVIEW & ITEMS LIST */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="flex-1 relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Tìm kiếm vật tư theo tên hoặc mã (code)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto">
              <select
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="all">{vi.filters.allCategories}</option>
                {activeInventoryCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={selectedStatusFilter}
                onChange={(e) => setSelectedStatusFilter(e.target.value as any)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="all">{vi.filters.allStatuses}</option>
                <option value="low_stock">⚠️ {vi.inventory.levels.low}</option>
                <option value="out_of_stock">🚨 {vi.inventory.levels.out_of_stock}</option>
              </select>

              {hasCapability(currentUser, 'manageOrganization') && (
                <button
                  onClick={() => setIsNewCategoryModalOpen(true)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  + {vi.inventory.actions.addCategory}
                </button>
              )}
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-3.5 px-4">{vi.inventory.fields.name}</th>
                    <th className="py-3.5 px-4">{vi.inventory.fields.category}</th>
                    <th className="py-3.5 px-4">{vi.inventory.fields.unit}</th>
                    <th className="py-3.5 px-4 text-center">{vi.inventory.fields.alertThreshold}</th>
                    <th className="py-3.5 px-4 text-center">{vi.inventory.fields.currentStock}</th>
                    <th className="py-3.5 px-4">{vi.inventory.fields.stockLocation}</th>
                    <th className="py-3.5 px-4">{vi.common.status}</th>
                    <th className="py-3.5 px-4 text-right">{vi.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItemSummaries.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        {vi.inventory.empty.noItems}
                      </td>
                    </tr>
                  ) : (
                    filteredItemSummaries.map(({ item, summary }) => {
                      const category = inventoryCategories.find((c) => c.id === item.categoryId);

                      // Break down item stock by stock location
                      const itemBalances = stockBalances.filter((b) => b.inventoryItemId === item.id);

                      return (
                        <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-900">{item.name}</div>
                            <div className="text-xs font-mono text-slate-400 mt-0.5">{item.code}</div>
                          </td>

                          <td className="py-3.5 px-4 text-slate-600">
                            <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-slate-100 text-xs font-medium text-slate-700">
                              {category?.name || 'Khác'}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-slate-600 font-medium">
                            {item.baseUnit}
                          </td>

                          <td className="py-3.5 px-4 text-center font-mono font-medium text-slate-600">
                            {summary.minimumStock}
                          </td>

                          <td className="py-3.5 px-4 text-center">
                            <span
                              className={`font-bold font-mono text-base ${
                                summary.status === 'out_of_stock'
                                  ? 'text-rose-600'
                                  : summary.status === 'low_stock'
                                  ? 'text-amber-600'
                                  : 'text-slate-900'
                              }`}
                            >
                              {summary.totalQuantity}
                            </span>
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="flex flex-wrap gap-1.5 max-w-xs">
                              {relevantStockLocations.map((sl) => {
                                const bal = itemBalances.find((b) => b.stockLocationId === sl.id);
                                const qty = bal?.quantity || 0;
                                return (
                                  <span
                                    key={sl.id}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono ${
                                      qty === 0
                                        ? 'bg-slate-100 text-slate-400'
                                        : 'bg-blue-50 text-blue-700 font-medium'
                                    }`}
                                  >
                                    <span className="truncate max-w-[90px]">{sl.name}:</span>
                                    <span>{qty}</span>
                                  </span>
                                );
                              })}
                            </div>
                          </td>

                          <td className="py-3.5 px-4">
                            {summary.status === 'out_of_stock' && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200/60">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse"></span>
                                {vi.inventory.levels.out_of_stock}
                              </span>
                            )}
                            {summary.status === 'low_stock' && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200/60">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                {vi.inventory.levels.low}
                              </span>
                            )}
                            {summary.status === 'healthy' && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                {vi.inventory.levels.optimal}
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-4 text-right">
                            {canRecordMovement && (
                              <div className="flex items-center justify-end gap-1.5">
                                {movementLocationId && canRecordStockMovementType(currentUser, movementLocationId, 'stock_in') && (
                                  <button
                                    onClick={() => handleOpenMovementModal(item, 'stock_in')}
                                    title={vi.inventory.movementTypes.stock_in}
                                    className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <ArrowDownLeft className="w-4 h-4" />
                                  </button>
                                )}
                                {movementLocationId && canRecordStockMovementType(currentUser, movementLocationId, 'consumption') && (
                                  <button
                                    onClick={() => handleOpenMovementModal(item, 'consumption')}
                                    title={vi.inventory.movementTypes.consumption}
                                    className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <ArrowUpRight className="w-4 h-4" />
                                  </button>
                                )}
                                {movementLocationId && canRecordStockMovementType(currentUser, movementLocationId, 'transfer') && (
                                  <button
                                    onClick={() => handleOpenMovementModal(item, 'transfer')}
                                    title={vi.inventory.movementTypes.transfer}
                                    className="p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <ArrowRightLeft className="w-4 h-4" />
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
        </div>
      )}

      {/* TAB 2: STOCK LOCATIONS */}
      {activeTab === 'locations' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs">
            <div>
              <h2 className="font-bold text-slate-900">{vi.inventory.tabs.stockLocations}</h2>
              <p className="text-xs text-slate-500">Quản lý các kho tổng, quầy lễ tân, tủ buồng phòng và kho kỹ thuật</p>
            </div>
            {canManageStockLocs && (
              <button
                onClick={() => setIsNewStockLocationModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs rounded-xl transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{vi.inventory.actions.addStockLocation}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {relevantStockLocations.map((sl) => {
              const loc = locations.find((l) => l.id === sl.locationId);
              const balances = stockBalances.filter((b) => b.stockLocationId === sl.id);
              const totalItemsInLoc = balances.filter((b) => b.quantity > 0).length;
              const quantitySummary = formatStockLocationQuantitySummary(balances, inventoryItems);

              return (
                <div key={sl.id} className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-2xs flex flex-col justify-between space-y-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 bg-slate-100 px-2 py-0.5 rounded">
                          {sl.code}
                        </span>
                        <h3 className="font-bold text-slate-900 text-base mt-1.5">{sl.name}</h3>
                      </div>
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 text-blue-700">
                        {loc?.name || 'Chưa gán'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-500 mt-2 line-clamp-2">{sl.description || 'Không có mô tả'}</p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                    <div>
                      <span className="font-bold font-mono text-slate-900 text-sm">{totalItemsInLoc}</span> mặt hàng có sẵn
                    </div>
                    <div className="text-right">
                      <span className="font-bold font-mono text-slate-900 text-sm">{quantitySummary}</span> tổng tồn theo đơn vị
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: STOCK MOVEMENTS LEDGER */}
      {activeTab === 'movements' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-200/80 flex items-center justify-between">
            <h2 className="font-bold text-slate-900">{vi.inventory.tabs.movements}</h2>
            <span className="text-xs font-mono text-slate-500">{stockMovements.length} giao dịch</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4">{vi.common.createdAt}</th>
                  <th className="py-3.5 px-4">{vi.inventory.fields.name}</th>
                  <th className="py-3.5 px-4">{vi.common.type}</th>
                  <th className="py-3.5 px-4">{vi.inventory.fields.sourceLocation}</th>
                  <th className="py-3.5 px-4">{vi.inventory.fields.destinationLocation}</th>
                  <th className="py-3.5 px-4 text-center">{vi.inventory.fields.quantity}</th>
                  <th className="py-3.5 px-4">{vi.common.assignee}</th>
                  <th className="py-3.5 px-4">{vi.inventory.fields.reason}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stockMovements.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      {vi.inventory.empty.noMovements}
                    </td>
                  </tr>
                ) : (
                  stockMovements.map((mov) => {
                    const item = inventoryItems.find((i) => i.id === mov.inventoryItemId);
                    const fromLoc = stockLocations.find((sl) => sl.id === mov.fromStockLocationId);
                    const toLoc = stockLocations.find((sl) => sl.id === mov.toStockLocationId);
                    const movementLocation = locations.find((l) => l.id === mov.locationId);

                    const movementLabels: Record<StockMovementType, { label: string; style: string }> = {
                      stock_in: { label: vi.statuses.stock_in, style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                      stock_out: { label: vi.statuses.stock_out, style: 'bg-blue-50 text-blue-700 border-blue-200' },
                      transfer: { label: vi.statuses.transfer, style: 'bg-purple-50 text-purple-700 border-purple-200' },
                      consumption: { label: vi.statuses.consumption, style: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
                      adjustment_in: { label: vi.statuses.adjustment_in, style: 'bg-teal-50 text-teal-700 border-teal-200' },
                      adjustment_out: { label: vi.statuses.adjustment_out, style: 'bg-amber-50 text-amber-700 border-amber-200' },
                      damaged: { label: vi.statuses.damaged, style: 'bg-rose-50 text-rose-700 border-rose-200' },
                      lost: { label: vi.statuses.lost, style: 'bg-slate-100 text-slate-700 border-slate-300' },
                    };

                    const meta = movementLabels[mov.type] || { label: mov.type, style: 'bg-slate-100 text-slate-700' };

                    return (
                      <tr key={mov.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                          {formatOperationalDateTime(mov.createdAt, movementLocation?.timezone)}
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{item?.name || 'Vật tư'}</div>
                          <div className="text-[11px] font-mono text-slate-400">{item?.code}</div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.style}`}>
                            {meta.label}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-xs text-slate-600">
                          {fromLoc ? fromLoc.name : '—'}
                        </td>

                        <td className="py-3 px-4 text-xs text-slate-600">
                          {toLoc ? toLoc.name : '—'}
                        </td>

                        <td className="py-3 px-4 text-center font-bold font-mono text-slate-900">
                          {mov.quantity} {mov.unit}
                        </td>

                        <td className="py-3 px-4 text-xs text-slate-700 font-medium whitespace-nowrap">
                          {mov.performedBy}
                        </td>

                        <td className="py-3 px-4 text-xs text-slate-500 max-w-xs truncate">
                          {mov.reason || mov.note || '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100">
            <HistoryFooter
              note={vi.history.stockMovementNote(stockMovements.length)}
              onLoadMore={hasMoreStockMovements ? loadMoreStockMovements : undefined}
            />
          </div>
        </div>
      )}

      {/* TAB 4: LOCATION SETTINGS */}
      {activeTab === 'settings' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-6 space-y-4">
          <div>
            <h2 className="font-bold text-slate-900 text-lg">Định mức Tồn kho Tối thiểu Theo Địa điểm</h2>
            <p className="text-sm text-slate-500">Thiết lập ngưỡng cảnh báo sắp hết hàng cho từng cơ sở cụ thể</p>
          </div>

          <div className="space-y-3">
            {activeInventoryItems.map((item) => {
              return (
                <div key={item.id} className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <span className="text-xs font-mono text-slate-400">{item.code}</span>
                    <h3 className="font-bold text-slate-900 text-sm">{item.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Mặc định hệ thống: {item.minimumStock} {item.baseUnit}</p>
                  </div>

                  <div className="flex items-center gap-3 flex-wrap">
                    {activeLocationsList.map((loc) => {
                      const setting = locationInventorySettings.find(
                        (s) => s.locationId === loc.id && s.inventoryItemId === item.id
                      );
                      const minVal = setting?.minimumStock ?? item.minimumStock;
                      const draftKey = `${loc.id}:${item.id}`;
                      const draft = minimumStockDrafts[draftKey];

                      return (
                        <div key={loc.id} className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200">
                          <span className="text-xs font-medium text-slate-600">{loc.name.split(' ')[0]}:</span>
                          <input
                            type="number"
                            min="0"
                            disabled={mutationPending || !canConfigureInventoryAtLocation(currentUser, loc.id)}
                            value={draft?.value ?? minVal}
                            onChange={(e) => {
                              const value = e.target.value;
                              setMinimumStockDrafts((previous) => ({
                                ...previous,
                                [draftKey]: {
                                  value,
                                  base: previous[draftKey]?.base ?? minVal,
                                },
                              }));
                            }}
                            onBlur={() => commitMinimumStockDraft(draftKey, loc.id, item.id, minVal)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') e.currentTarget.blur();
                            }}
                            className="w-16 px-2 py-0.5 text-center font-mono text-xs font-bold border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                          <span className="text-xs text-slate-400">{item.baseUnit}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MODAL 1: STOCK MOVEMENT */}
      {isMovementModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 relative">
            <button
              onClick={() => setIsMovementModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                <ArrowRightLeft className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-lg">{vi.inventory.modals.movementTitle}</h3>
                <p className="text-xs text-slate-500">{vi.inventory.modals.movementSubtitle}</p>
              </div>
            </div>

            <form onSubmit={handleSubmitMovement} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
              {movementError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-medium">
                  {movementError}
                </div>
              )}

              {movementSuccess && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-700 text-xs font-medium">
                  {movementSuccess}
                </div>
              )}

              {/* Select Item */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {vi.inventory.fields.name} <span className="text-rose-500">*</span>
                </label>
                <select
                  value={movementForm.inventoryItemId}
                  onChange={(e) => {
                    const id = e.target.value;
                    const item = activeInventoryItems.find((i) => i.id === id) || null;
                    setSelectedMovementItem(item);
                    setMovementForm((prev) => ({ ...prev, inventoryItemId: id }));
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  {activeInventoryItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.code}) — {item.baseUnit}
                    </option>
                  ))}
                </select>
              </div>

              {/* Select Movement Type */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {vi.common.type} <span className="text-rose-500">*</span>
                </label>
                <select
                  value={movementForm.type}
                  onChange={(e) =>
                    setMovementForm((prev) => ({ ...prev, type: e.target.value as StockMovementType }))
                  }
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  {allowedMovementOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>

              {/* Conditional Source Stock Location */}
              {(movementForm.type === 'stock_out' ||
                movementForm.type === 'consumption' ||
                movementForm.type === 'transfer' ||
                movementForm.type === 'adjustment_out' ||
                movementForm.type === 'damaged' ||
                movementForm.type === 'lost') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {vi.inventory.fields.sourceLocation} <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={movementForm.fromStockLocationId}
                    onChange={(e) => setMovementForm((prev) => ({ ...prev, fromStockLocationId: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    {relevantStockLocations.map((sl) => {
                      const bal = stockBalances.find(
                        (b) => b.inventoryItemId === movementForm.inventoryItemId && b.stockLocationId === sl.id
                      );
                      const currentQty = bal?.quantity || 0;

                      return (
                        <option key={sl.id} value={sl.id}>
                          {sl.name} (Hiện có: {currentQty})
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {/* Conditional Destination Stock Location */}
              {(movementForm.type === 'stock_in' ||
                movementForm.type === 'transfer' ||
                movementForm.type === 'adjustment_in') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {vi.inventory.fields.destinationLocation} <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={movementForm.toStockLocationId}
                    onChange={(e) => setMovementForm((prev) => ({ ...prev, toStockLocationId: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    {relevantStockLocations.map((sl) => (
                      <option key={sl.id} value={sl.id}>
                        {sl.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Quantity */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {vi.inventory.fields.quantity} ({selectedMovementItem?.baseUnit || 'đơn vị'}) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  value={movementForm.quantity}
                  onChange={(e) => setMovementForm((prev) => ({ ...prev, quantity: Math.max(1, Number(e.target.value)) }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              {/* Reason / Note */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.reason}</label>
                <input
                  type="text"
                  placeholder="VD: Cấp phát định kỳ buồng phòng / Hóa đơn GTGT #88210..."
                  value={movementForm.reason}
                  onChange={(e) => setMovementForm((prev) => ({ ...prev, reason: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsMovementModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-xl transition-colors cursor-pointer"
                >
                  {vi.common.cancel}
                </button>

                <button
                  disabled={mutationPending || isSubmittingMovement} type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-medium text-sm rounded-xl transition-colors cursor-pointer shadow-2xs"
                >
                  {isSubmittingMovement ? vi.common.loading : vi.inventory.actions.confirmMovement}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: NEW ITEM */}
      {isNewItemModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 relative">
            <button
              onClick={() => setIsNewItemModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="font-bold text-slate-900 text-lg mb-4">{vi.inventory.modals.newItemTitle}</h3>

            <form onSubmit={handleCreateItem} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.name} <span className="text-rose-500">*</span></label>
                <input
                  type="text"
                  required
                  placeholder="VD: Dầu gội thảo mộc 30ml / Nước lau sàn"
                  value={newItemData.name}
                  onChange={(e) => setNewItemData((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.code} <span className="text-rose-500">*</span></label>
                  <input
                    type="text"
                    required
                    placeholder="VD: SHAMPOO-30ML"
                    value={newItemData.code}
                    onChange={(e) => setNewItemData((prev) => ({ ...prev, code: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.category} <span className="text-rose-500">*</span></label>
                  <select
                    value={newItemData.categoryId}
                    onChange={(e) => setNewItemData((prev) => ({ ...prev, categoryId: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    {activeInventoryCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.unit} <span className="text-rose-500">*</span></label>
                  <input
                    type="text"
                    required
                    placeholder="chai, cuộn, lít, cái..."
                    value={newItemData.baseUnit}
                    onChange={(e) => setNewItemData((prev) => ({ ...prev, baseUnit: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.alertThreshold}</label>
                  <input
                    type="number"
                    min="0"
                    value={newItemData.minimumStock}
                    onChange={(e) => setNewItemData((prev) => ({ ...prev, minimumStock: Number(e.target.value) }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.description}</label>
                <textarea
                  rows={2}
                  placeholder="Quy cách đóng gói, thương hiệu, hướng dẫn bảo quản..."
                  value={newItemData.description}
                  onChange={(e) => setNewItemData((prev) => ({ ...prev, description: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsNewItemModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-xl transition-colors cursor-pointer"
                >
                  {vi.common.cancel}
                </button>

                <button
                  disabled={mutationPending} type="submit"
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm rounded-xl transition-colors cursor-pointer shadow-2xs"
                >
                  {vi.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: NEW CATEGORY */}
      {isNewCategoryModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative">
            <button
              onClick={() => setIsNewCategoryModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="font-bold text-slate-900 text-lg mb-4">{vi.inventory.modals.newCategoryTitle}</h3>

            <form onSubmit={handleCreateCategory} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.name} <span className="text-rose-500">*</span></label>
                <input
                  type="text"
                  required
                  placeholder="VD: Hóa chất sinh học / Đồ dùng nhà bếp"
                  value={newCatData.name}
                  onChange={(e) => setNewCatData((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.description}</label>
                <input
                  type="text"
                  placeholder="Ghi chú thêm về phạm vi nhóm vật tư..."
                  value={newCatData.description}
                  onChange={(e) => setNewCatData((prev) => ({ ...prev, description: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsNewCategoryModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-xl transition-colors cursor-pointer"
                >
                  {vi.common.cancel}
                </button>

                <button
                  disabled={mutationPending} type="submit"
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm rounded-xl transition-colors cursor-pointer shadow-2xs"
                >
                  {vi.inventory.actions.addCategory}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: NEW STOCK LOCATION */}
      {isNewStockLocationModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative">
            <button
              onClick={() => setIsNewStockLocationModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="font-bold text-slate-900 text-lg mb-4">{vi.inventory.modals.newStockLocationTitle}</h3>

            <form onSubmit={handleCreateStockLocation} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.common.location} <span className="text-rose-500">*</span></label>
                <select
                  value={newStockLocData.locationId}
                  disabled={Boolean(currentLocationId)}
                  onChange={(e) => setNewStockLocData((prev) => ({ ...prev, locationId: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  {activeLocationsList.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.name} <span className="text-rose-500">*</span></label>
                <input
                  type="text"
                  required
                  placeholder="VD: Tủ buồng phòng Tầng 3 / Tủ lễ tân"
                  value={newStockLocData.name}
                  onChange={(e) => setNewStockLocData((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.code} <span className="text-rose-500">*</span></label>
                <input
                  type="text"
                  required
                  placeholder="VD: SGN-WH-HK3"
                  value={newStockLocData.code}
                  onChange={(e) => setNewStockLocData((prev) => ({ ...prev, code: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.description}</label>
                <input
                  type="text"
                  placeholder="Mô tả vị trí đặt tủ/kho để nhân sự dễ nhận biết..."
                  value={newStockLocData.description}
                  onChange={(e) => setNewStockLocData((prev) => ({ ...prev, description: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsNewStockLocationModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-xl transition-colors cursor-pointer"
                >
                  {vi.common.cancel}
                </button>

                <button
                  disabled={mutationPending} type="submit"
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm rounded-xl transition-colors cursor-pointer shadow-2xs"
                >
                  {vi.inventory.actions.addStockLocation}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};