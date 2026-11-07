import { vi } from '../../locales/vi';
import { useMutation } from '../../hooks/useMutation';
import {
  canManageInventoryCatalog,
  canManageStockLocationsAtLocation,
  canRecordStockMovementType,
} from '../../services/permissionService';
import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { InventoryItem, StockMovementType } from '../../types';
import { InventoryService } from '../../services/inventoryService';
import {
  getActiveInventoryCategories,
  getActiveInventoryItems,
} from '../../services/inventoryAggregatePresentation';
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
  const [isSubmittingMovement, setIsSubmittingMovement] = useState(false);
  const [minimumStockDrafts, setMinimumStockDrafts] = useState<MinimumStockDrafts>({});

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
        throw new Error(vi.screens.inventory.dinhMucDaThayDoi);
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
      setMovementError(vi.screens.inventory.khongTimThayVatTu);
      setIsSubmittingMovement(false);
      return;
    }

    const locId = currentLocationId || locations[0]?.id || '';
    if (!locId || !canRecordStockMovementType(currentUser, locId, movementForm.type)) {
      setMovementError(vi.screens.inventory.banKhongCoQuyenThuc);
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
      setMovementSuccess(vi.screens.inventory.thucHienGiaoDichKho);
      setTimeout(() => {
        setIsMovementModalOpen(false);
        setMovementSuccess(null);
      }, 1000);
    } else {
      setMovementError(result.error || vi.screens.inventory.thaoTacThatBai);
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
      <InventoryHeader
        currentLocationId={currentLocationId}
        locations={locations}
        canRecordMovement={canRecordMovement}
        canRecordPrivilegedMovement={canRecordPrivilegedMovement}
        canManageItems={canManageItems}
        handleOpenMovementModal={handleOpenMovementModal}
        setIsNewItemModalOpen={setIsNewItemModalOpen}
      />

      {/* Metric Cards */}
      <InventoryMetrics metrics={metrics} activeInventoryCategories={activeInventoryCategories} />

      {/* Tabs Bar */}
      <InventoryTabs
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        filteredItemSummaries={filteredItemSummaries}
        relevantStockLocations={relevantStockLocations}
        stockMovements={stockMovements}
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
          setIsNewCategoryModalOpen={setIsNewCategoryModalOpen}
          filteredItemSummaries={filteredItemSummaries}
          inventoryCategories={inventoryCategories}
          stockBalances={stockBalances}
          relevantStockLocations={relevantStockLocations}
          canRecordMovement={canRecordMovement}
          movementLocationId={movementLocationId}
          handleOpenMovementModal={handleOpenMovementModal}
        />
      )}

      {/* TAB 2: STOCK LOCATIONS */}
      {activeTab === 'locations' && (
        <StockLocationsTab
          canManageStockLocs={canManageStockLocs}
          setIsNewStockLocationModalOpen={setIsNewStockLocationModalOpen}
          relevantStockLocations={relevantStockLocations}
          locations={locations}
          stockBalances={stockBalances}
          inventoryItems={inventoryItems}
        />
      )}

      {/* TAB 3: STOCK MOVEMENTS LEDGER */}
      {activeTab === 'movements' && (
        <StockMovementsTab
          stockMovements={stockMovements}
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
          currentUser={currentUser}
          commitMinimumStockDraft={commitMinimumStockDraft}
        />
      )}

      {/* MODAL 1: STOCK MOVEMENT */}
      {isMovementModalOpen && (
        <StockMovementModal
          setIsMovementModalOpen={setIsMovementModalOpen}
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
          isSubmittingMovement={isSubmittingMovement}
        />
      )}

      {/* MODAL 2: NEW ITEM */}
      {isNewItemModalOpen && (
        <NewItemModal
          setIsNewItemModalOpen={setIsNewItemModalOpen}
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
          setIsNewCategoryModalOpen={setIsNewCategoryModalOpen}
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
          setIsNewStockLocationModalOpen={setIsNewStockLocationModalOpen}
          handleCreateStockLocation={handleCreateStockLocation}
          mutationError={mutationError}
          newStockLocData={newStockLocData}
          setNewStockLocData={setNewStockLocData}
          currentLocationId={currentLocationId}
          activeLocationsList={activeLocationsList}
          mutationPending={mutationPending}
        />
      )}
    </div>
  );
};
