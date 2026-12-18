import { vi } from '../../locales/vi';
import { useMutation } from '../../hooks/useMutation';
import {
  canManageInventoryCatalog,
  canManageStockLocationsAtLocation,
  canRecordStockMovementType,
} from '../../services/permissionService';
import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { InventoryItem, StockMovementType } from '../../types';
import { InventoryService } from '../../services/inventoryService';
import {
  getActiveInventoryCategories,
  getActiveInventoryItems,
} from '../../services/inventoryAggregatePresentation';
import { Notice, type NoticeMessage } from '../common/Notice';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { InventoryHeader } from './inventory/InventoryHeader';
import { InventoryMetrics } from './inventory/InventoryMetrics';
import { InventoryTabs } from './inventory/InventoryTabs';
import { InventoryItemsTab } from './inventory/InventoryItemsTab';
import { StockLocationsTab } from './inventory/StockLocationsTab';
import { StockMovementsTab } from './inventory/StockMovementsTab';
import { MinimumStockSettingsTab } from './inventory/MinimumStockSettingsTab';
import { StockMovementModal } from './inventory/StockMovementModal';
import { NewItemModal } from './inventory/NewItemModal';
import { NewCategoryModal } from './inventory/NewCategoryModal';
import { NewStockLocationModal } from './inventory/NewStockLocationModal';
import {
  MOVEMENT_TYPE_OPTIONS,
  type InventoryTab,
  type MinimumStockDrafts,
  type MovementFormState,
  type NewCategoryFormState,
  type NewItemFormState,
  type NewStockLocationFormState,
  type StatusFilter,
} from './inventory/types';

/**
 * Consumable inventory screen. This container owns all state, derived data and
 * mutation handlers; the components in ./inventory only render what they are given.
 */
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
  const { runMutation, requestOptions, mutationPending, mutationError, clearError } = useMutation();

  const activeInventoryCategories = useMemo(
    () => getActiveInventoryCategories(inventoryCategories),
    [inventoryCategories]
  );
  const activeInventoryItems = useMemo(
    () => getActiveInventoryItems(inventoryItems),
    [inventoryItems]
  );

  // Active Sub-tab
  const [activeTab, setActiveTab] = useState<InventoryTab>('overview');

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<StatusFilter>('all');
  const [selectedStockLocationFilter, setSelectedStockLocationFilter] = useState<string>('all');

  // Modals
  const [isNewItemModalOpen, setIsNewItemModalOpen] = useState(false);
  const [isNewCategoryModalOpen, setIsNewCategoryModalOpen] = useState(false);
  const [isNewStockLocationModalOpen, setIsNewStockLocationModalOpen] = useState(false);
  const [isMovementModalOpen, setIsMovementModalOpen] = useState(false);
  const [selectedMovementItem, setSelectedMovementItem] = useState<InventoryItem | null>(null);

  // Form State - New Item
  const [newItemData, setNewItemData] = useState<NewItemFormState>({
    categoryId: activeInventoryCategories[0]?.id || '',
    name: '',
    code: '',
    description: '',
    baseUnit: 'chai',
    minimumStock: 10,
  });

  // Form State - New Category
  const [newCatData, setNewCatData] = useState<NewCategoryFormState>({
    name: '',
    description: '',
  });

  // Form State - New Stock Location
  const [newStockLocData, setNewStockLocData] = useState<NewStockLocationFormState>({
    locationId: currentLocationId || locations[0]?.id || '',
    name: '',
    code: '',
    description: '',
  });

  // Form State - Stock Movement
  const [movementForm, setMovementForm] = useState<MovementFormState>({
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
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [savedSettingKey, setSavedSettingKey] = useState<string | null>(null);
  const [minimumStockDrafts, setMinimumStockDrafts] = useState<MinimumStockDrafts>({});
  const [pendingWriteOffConfirm, setPendingWriteOffConfirm] = useState<{
    item: InventoryItem;
    type: StockMovementType;
    locId: string;
    fromStockLocationId?: string;
    toStockLocationId?: string;
    qty: number;
    reason?: string;
    note?: string;
  } | null>(null);

  useEffect(() => {
    if (!savedSettingKey) return;
    const timer = setTimeout(() => setSavedSettingKey(null), 2500);
    return () => clearTimeout(timer);
  }, [savedSettingKey]);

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

  const scopedStockMovements = useMemo(() => {
    if (currentLocationId) {
      return stockMovements.filter((movement) => movement.locationId === currentLocationId);
    }
    return stockMovements;
  }, [stockMovements, currentLocationId]);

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
        throw new Error(vi.screens.inventory.dinhMucDaThayDoi);
      });
      return;
    }

    if (nextValue === canonicalValue) {
      clearMinimumStockDraft(key);
      return;
    }

    void (async () => {
      const ok = await runMutation(async () => {
        await updateLocationInventorySetting({
          organizationId: organization.id,
          locationId,
          inventoryItemId,
          minimumStock: nextValue,
          active: true,
        });
        clearMinimumStockDraft(key);
      });
      if (ok) {
        setSavedSettingKey(key);
        setNotice({ tone: 'success', text: vi.screens.inventory.daLuuDinhMuc });
      }
    })();
  };

  // Open Movement Modal handler
  const handleOpenMovementModal = (item?: InventoryItem, requestedType?: StockMovementType) => {
    clearError();
    const targetItem = item || activeInventoryItems[0];
    const defaultType = requestedType && allowedMovementOptions.some((option) => option.value === requestedType)
      ? requestedType
      : allowedMovementOptions[0]?.value;
    if (!targetItem || !defaultType || !movementLocationId) {
      setNotice({ tone: 'warning', text: vi.screens.inventory.chuaCoVatTuDeGiaoDich });
      return;
    }

    setSelectedMovementItem(targetItem);
    const defaultFrom = relevantStockLocations[0];
    const sameLocTarget = defaultFrom
      ? relevantStockLocations.find((sl) => sl.locationId === defaultFrom.locationId && sl.id !== defaultFrom.id)
      : undefined;
    setMovementForm({
      inventoryItemId: targetItem.id,
      type: defaultType,
      fromStockLocationId: defaultFrom?.id || '',
      toStockLocationId: defaultType === 'transfer' ? (sameLocTarget?.id || '') : (defaultFrom?.id || ''),
      quantity: 1,
      reason: '',
      note: '',
    });
    setMovementError(null);
    setMovementSuccess(null);
    setIsMovementModalOpen(true);
  };

  const executeMovement = async (payload: {
    locId: string;
    inventoryItemId: string;
    type: StockMovementType;
    fromStockLocationId?: string;
    toStockLocationId?: string;
    qty: number;
    unit: string;
    reason?: string;
    note?: string;
  }) => {
    const ok = await runMutation(async () => {
      setMovementError(null);
      setMovementSuccess(null);

      const movement = {
        locationId: payload.locId,
        inventoryItemId: payload.inventoryItemId,
        type: payload.type,
        fromStockLocationId: payload.fromStockLocationId,
        toStockLocationId: payload.toStockLocationId,
        quantity: payload.qty,
        unit: payload.unit,
        reason: payload.reason,
        note: payload.note,
        referenceType: 'manual' as const,
      };
      const result = await recordStockMovement(movement, requestOptions(movement));

      if (result.success) {
        setPendingWriteOffConfirm(null);
        setIsMovementModalOpen(false);
        setMovementSuccess(null);
        setNotice({ tone: 'success', text: vi.screens.inventory.thucHienGiaoDichKho });
      } else {
        setMovementError(result.error || vi.screens.inventory.thaoTacThatBai);
        return false;
      }
      return true;
    });
    if (!ok) {
      setPendingWriteOffConfirm(null);
    }
  };

  // Submit Stock Movement
  const handleSubmitMovement = (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    setMovementError(null);
    setMovementSuccess(null);

    const targetItem = activeInventoryItems.find((i) => i.id === movementForm.inventoryItemId);
    if (!targetItem) {
      setMovementError(vi.screens.inventory.khongTimThayVatTu);
      return;
    }

    const incoming = movementForm.type === 'stock_in' || movementForm.type === 'adjustment_in';
    const outgoing =
      movementForm.type === 'stock_out' ||
      movementForm.type === 'consumption' ||
      movementForm.type === 'adjustment_out' ||
      movementForm.type === 'damaged' ||
      movementForm.type === 'lost';
    const fromStockLoc = incoming ? undefined : relevantStockLocations.find((sl) => sl.id === movementForm.fromStockLocationId);
    const toStockLoc = outgoing ? undefined : relevantStockLocations.find((sl) => sl.id === movementForm.toStockLocationId);

    const locId = currentLocationId || fromStockLoc?.locationId || toStockLoc?.locationId || locations[0]?.id || '';
    if (!locId || !canRecordStockMovementType(currentUser, locId, movementForm.type)) {
      setMovementError(vi.screens.inventory.banKhongCoQuyenThuc);
      return;
    }

    if (movementForm.type === 'transfer' && (!fromStockLoc || !toStockLoc || fromStockLoc.id === toStockLoc.id || fromStockLoc.locationId !== toStockLoc.locationId)) {
      setMovementError(vi.screens.inventory.thaoTacThatBai);
      return;
    }

    const qty = Number(movementForm.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setMovementError(vi.screens.inventory.thaoTacThatBai);
      return;
    }

    const reasonRequired = ['adjustment_in', 'adjustment_out', 'damaged', 'lost'].includes(movementForm.type);
    if (reasonRequired && !movementForm.reason.trim()) {
      setMovementError(vi.screens.inventory.lyDoBatBuocChoLoaiNay);
      return;
    }

    const fromStockLocationId = incoming ? undefined : movementForm.fromStockLocationId;
    const toStockLocationId = outgoing ? undefined : movementForm.toStockLocationId;
    const reason = movementForm.reason.trim() || undefined;
    const note = movementForm.note.trim() || undefined;

    if (['adjustment_out', 'damaged', 'lost'].includes(movementForm.type)) {
      setPendingWriteOffConfirm({
        item: targetItem,
        type: movementForm.type,
        locId,
        fromStockLocationId,
        toStockLocationId,
        qty,
        reason,
        note,
      });
      return;
    }

    void executeMovement({
      locId,
      inventoryItemId: targetItem.id,
      type: movementForm.type,
      fromStockLocationId,
      toStockLocationId,
      qty,
      unit: targetItem.baseUnit,
      reason,
      note,
    });
  };

  // Submit New Item
  const handleCreateItem = (e: React.FormEvent) => {
    e.preventDefault();
    void (async () => {
      let submitted = false;
      const ok = await runMutation(async () => {
        const categoryId = newItemData.categoryId || activeInventoryCategories[0]?.id;
        if (!newItemData.name || !newItemData.code || !categoryId) return;

        await addInventoryItem({
          organizationId: organization.id,
          categoryId,
          name: newItemData.name.trim(),
          code: newItemData.code.trim().toUpperCase(),
          description: newItemData.description.trim(),
          baseUnit: newItemData.baseUnit.trim(),
          minimumStock: Number.isFinite(Number(newItemData.minimumStock)) ? Math.max(0, Number(newItemData.minimumStock)) : 0,
          active: true,
        });

        submitted = true;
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
      if (ok && submitted) {
        setNotice({ tone: 'success', text: vi.screens.inventory.daTaoVatTu });
      }
    })();
  };

  // Submit New Category
  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    void (async () => {
      let submitted = false;
      const ok = await runMutation(async () => {
        if (!newCatData.name) return;

        await addInventoryCategory({
          organizationId: organization.id,
          name: newCatData.name.trim(),
          description: newCatData.description.trim(),
          active: true,
        });

        submitted = true;
        setIsNewCategoryModalOpen(false);
        setNewCatData({ name: '', description: '' });
      });
      if (ok && submitted) {
        setNotice({ tone: 'success', text: vi.screens.inventory.daTaoDanhMuc });
      }
    })();
  };

  // Submit New Stock Location
  const handleCreateStockLocation = (e: React.FormEvent) => {
    e.preventDefault();
    void (async () => {
      let submitted = false;
      const ok = await runMutation(async () => {
        if (!newStockLocData.name || !newStockLocData.code) return;

        await addStockLocation({
          organizationId: organization.id,
          locationId: newStockLocData.locationId,
          name: newStockLocData.name.trim(),
          code: newStockLocData.code.trim().toUpperCase(),
          description: newStockLocData.description.trim(),
          active: true,
        });

        submitted = true;
        setIsNewStockLocationModalOpen(false);
        setNewStockLocData({
          locationId: currentLocationId || locations[0]?.id || '',
          name: '',
          code: '',
          description: '',
        });
      });
      if (ok && submitted) {
        setNotice({ tone: 'success', text: vi.screens.inventory.daTaoKho });
      }
    })();
  };

  const hasOpenModal = isMovementModalOpen || isNewItemModalOpen || isNewCategoryModalOpen || isNewStockLocationModalOpen || Boolean(pendingWriteOffConfirm);

  return (
    <div className="space-y-6 pb-12">
      {mutationError && !hasOpenModal && <p role="alert" className="text-sm text-rose-700">{mutationError}</p>}
      {/* Top Header */}
      <InventoryHeader
        currentLocationId={currentLocationId}
        locations={locations}
        canRecordMovement={canRecordMovement}
        canRecordPrivilegedMovement={canRecordPrivilegedMovement}
        canManageItems={canManageItems}
        mutationPending={mutationPending}
        handleOpenMovementModal={handleOpenMovementModal}
        setIsNewItemModalOpen={(value) => {
          clearError();
          setIsNewItemModalOpen(value);
        }}
      />

      {/* Metric Cards */}
      <InventoryMetrics metrics={metrics} activeInventoryCategories={activeInventoryCategories} />

      {/* Tabs Bar */}
      <InventoryTabs
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        filteredItemSummaries={filteredItemSummaries}
        relevantStockLocations={relevantStockLocations}
        stockMovements={scopedStockMovements}
      />

      {/* TAB 1: OVERVIEW & ITEMS LIST */}
      {activeTab === 'overview' && (
        <InventoryItemsTab
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          selectedCategoryId={selectedCategoryId}
          setSelectedCategoryId={setSelectedCategoryId}
          activeInventoryCategories={activeInventoryCategories}
          selectedStatusFilter={selectedStatusFilter}
          setSelectedStatusFilter={setSelectedStatusFilter}
          currentUser={currentUser}
          setIsNewCategoryModalOpen={(value) => {
            clearError();
            setIsNewCategoryModalOpen(value);
          }}
          filteredItemSummaries={filteredItemSummaries}
          inventoryCategories={inventoryCategories}
          stockBalances={stockBalances}
          relevantStockLocations={relevantStockLocations}
          canRecordMovement={canRecordMovement}
          movementLocationId={movementLocationId}
          mutationPending={mutationPending}
          hasAnyItems={activeInventoryItems.length > 0}
          onClearFilters={() => {
            setSearchQuery('');
            setSelectedCategoryId('all');
            setSelectedStatusFilter('all');
          }}
          handleOpenMovementModal={handleOpenMovementModal}
        />
      )}

      {/* TAB 2: STOCK LOCATIONS */}
      {activeTab === 'locations' && (
        <StockLocationsTab
          canManageStockLocs={canManageStockLocs}
          mutationPending={mutationPending}
          setIsNewStockLocationModalOpen={(value) => {
            clearError();
            setIsNewStockLocationModalOpen(value);
          }}
          relevantStockLocations={relevantStockLocations}
          locations={locations}
          stockBalances={stockBalances}
          inventoryItems={inventoryItems}
        />
      )}

      {/* TAB 3: STOCK MOVEMENTS LEDGER */}
      {activeTab === 'movements' && (
        <StockMovementsTab
          stockMovements={scopedStockMovements}
          inventoryItems={inventoryItems}
          stockLocations={stockLocations}
          locations={locations}
          hasMoreStockMovements={hasMoreStockMovements}
          loadMoreStockMovements={loadMoreStockMovements}
        />
      )}

      {/* TAB 4: LOCATION SETTINGS */}
      {activeTab === 'settings' && (
        <MinimumStockSettingsTab
          activeInventoryItems={activeInventoryItems}
          activeLocationsList={activeLocationsList}
          locationInventorySettings={locationInventorySettings}
          minimumStockDrafts={minimumStockDrafts}
          setMinimumStockDrafts={setMinimumStockDrafts}
          mutationPending={mutationPending}
          savedSettingKey={savedSettingKey}
          currentUser={currentUser}
          commitMinimumStockDraft={commitMinimumStockDraft}
        />
      )}

      {/* MODAL 1: STOCK MOVEMENT */}
      {isMovementModalOpen && (
        <StockMovementModal
          setIsMovementModalOpen={(value) => {
            clearError();
            setMovementError(null);
            setIsMovementModalOpen(value);
          }}
          handleSubmitMovement={handleSubmitMovement}
          mutationError={mutationError}
          movementError={movementError}
          movementSuccess={movementSuccess}
          movementForm={movementForm}
          setMovementForm={setMovementForm}
          activeInventoryItems={activeInventoryItems}
          setSelectedMovementItem={setSelectedMovementItem}
          allowedMovementOptions={allowedMovementOptions}
          relevantStockLocations={relevantStockLocations}
          stockBalances={stockBalances}
          selectedMovementItem={selectedMovementItem}
          mutationPending={mutationPending}
          isSubmittingMovement={mutationPending}
        />
      )}

      {/* MODAL 2: NEW ITEM */}
      {isNewItemModalOpen && (
        <NewItemModal
          setIsNewItemModalOpen={(value) => {
            clearError();
            setIsNewItemModalOpen(value);
          }}
          handleCreateItem={handleCreateItem}
          mutationError={mutationError}
          newItemData={newItemData}
          setNewItemData={setNewItemData}
          activeInventoryCategories={activeInventoryCategories}
          mutationPending={mutationPending}
        />
      )}

      {/* MODAL 3: NEW CATEGORY */}
      {isNewCategoryModalOpen && (
        <NewCategoryModal
          setIsNewCategoryModalOpen={(value) => {
            clearError();
            setIsNewCategoryModalOpen(value);
          }}
          handleCreateCategory={handleCreateCategory}
          mutationError={mutationError}
          newCatData={newCatData}
          setNewCatData={setNewCatData}
          mutationPending={mutationPending}
        />
      )}

      {/* MODAL 4: NEW STOCK LOCATION */}
      {isNewStockLocationModalOpen && (
        <NewStockLocationModal
          setIsNewStockLocationModalOpen={(value) => {
            clearError();
            setIsNewStockLocationModalOpen(value);
          }}
          handleCreateStockLocation={handleCreateStockLocation}
          mutationError={mutationError}
          newStockLocData={newStockLocData}
          setNewStockLocData={setNewStockLocData}
          currentLocationId={currentLocationId}
          activeLocationsList={activeLocationsList}
          mutationPending={mutationPending}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingWriteOffConfirm)}
        onClose={() => {
          if (!mutationPending) setPendingWriteOffConfirm(null);
        }}
        onConfirm={async () => {
          if (!pendingWriteOffConfirm) return;
          await executeMovement({
            locId: pendingWriteOffConfirm.locId,
            inventoryItemId: pendingWriteOffConfirm.item.id,
            type: pendingWriteOffConfirm.type,
            fromStockLocationId: pendingWriteOffConfirm.fromStockLocationId,
            toStockLocationId: pendingWriteOffConfirm.toStockLocationId,
            qty: pendingWriteOffConfirm.qty,
            unit: pendingWriteOffConfirm.item.baseUnit,
            reason: pendingWriteOffConfirm.reason,
            note: pendingWriteOffConfirm.note,
          });
        }}
        title={vi.confirmActions.writeOffStockTitle}
        message={
          pendingWriteOffConfirm
            ? vi.confirmActions.writeOffStockMessage(
                pendingWriteOffConfirm.qty,
                pendingWriteOffConfirm.item.baseUnit,
                pendingWriteOffConfirm.item.name,
                vi.inventory.movementTypes[pendingWriteOffConfirm.type]
              )
            : ''
        }
        tone="warning"
        pending={mutationPending}
        error={movementError || mutationError}
      />

      <Notice notice={notice} onDismiss={() => setNotice(null)} />
    </div>
  );
};
