import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, History, Package, Search } from 'lucide-react';
import { Modal } from '../common/Modal';
import { HistoryFooter } from '../common/HistoryFooter';
import { EmptyState } from '../common/EmptyState';
import { Notice, type NoticeMessage } from '../common/Notice';
import { SearchableSelect } from '../common/SearchableSelect';
import { useApp } from '../../context/AppContext';
import { useMutation } from '../../hooks/useMutation';
import { canRecordStockMovementType } from '../../services/permissionService';
import { InventoryService } from '../../services/inventoryService';
import { formatOperationalDateTime } from '../../services/operationalPresentation';
import { getActiveInventoryItems } from '../../services/inventoryAggregatePresentation';
import { vi } from '../../locales/vi';

export const OperationalInventoryView: React.FC = () => {
  const {
    currentUser,
    locations,
    currentLocationId,
    inventoryItems,
    inventoryCategories,
    stockLocations,
    stockBalances,
    stockMovements,
    locationInventorySettings,
    hasMoreStockMovements,
    loadMoreStockMovements,
    recordStockMovement,
  } = useApp();
  const { runMutation, requestOptions, mutationPending, mutationError, clearError } = useMutation();
  const [activeTab, setActiveTab] = useState<'overview' | 'history'>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [isConsumptionOpen, setIsConsumptionOpen] = useState(false);
  const [consumptionError, setConsumptionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [form, setForm] = useState<{
    locationId: string;
    inventoryItemId: string;
    stockLocationId: string;
    quantity: number | string;
    reason: string;
  }>({
    locationId: currentLocationId || locations[0]?.id || '',
    inventoryItemId: '',
    stockLocationId: '',
    quantity: 1,
    reason: '',
  });

  const activeItems = useMemo(() => getActiveInventoryItems(inventoryItems), [inventoryItems]);
  const scopeLocations = currentLocationId
    ? locations.filter((location) => location.id === currentLocationId)
    : locations;
  const mayConsume = scopeLocations.some((location) =>
    canRecordStockMovementType(currentUser, location.id, 'consumption')
  );
  const scopedStockLocations = stockLocations.filter((stockLocation) =>
    stockLocation.active && scopeLocations.some((location) => location.id === stockLocation.locationId)
  );
  const scopedMovements = stockMovements.filter((movement) =>
    scopeLocations.some((location) => location.id === movement.locationId)
  );
  const query = searchQuery.trim().toLowerCase();

  const itemSummaries = activeItems
    .map((item) => ({
      item,
      summary: InventoryService.calculateItemStockSummary(
        item.id,
        currentLocationId || undefined,
        inventoryItems,
        stockBalances,
        stockLocations,
        locationInventorySettings
      ),
    }))
    .filter(({ item }) => !query || item.name.toLowerCase().includes(query) || item.code.toLowerCase().includes(query));

  const formLocationStockLocations = stockLocations.filter(
    (stockLocation) => stockLocation.active && stockLocation.locationId === form.locationId
  );
  const selectedItem = activeItems.find((item) => item.id === form.inventoryItemId);
  const canSubmitConsumption = activeItems.length > 0 && scopedStockLocations.length > 0;

  const openConsumption = () => {
    clearError();
    const locationId = currentLocationId && canRecordStockMovementType(currentUser, currentLocationId, 'consumption')
      ? currentLocationId
      : scopeLocations.find((location) => canRecordStockMovementType(currentUser, location.id, 'consumption'))?.id || '';
    const firstStockLocation = stockLocations.find((stockLocation) => stockLocation.active && stockLocation.locationId === locationId);
    setForm({
      locationId,
      inventoryItemId: activeItems[0]?.id || '',
      stockLocationId: firstStockLocation?.id || '',
      quantity: 1,
      reason: '',
    });
    setConsumptionError(null);
    setIsConsumptionOpen(true);
  };

  const submitConsumption = (event: React.FormEvent) => {
    event.preventDefault();
    void (async () => {
      let submitted = false;
      const ok = await runMutation(async () => {
        setConsumptionError(null);
        const item = activeItems.find((candidate) => candidate.id === form.inventoryItemId);
        const stockLocation = stockLocations.find((candidate) => candidate.id === form.stockLocationId);
        if (!item || !stockLocation || stockLocation.locationId !== form.locationId) {
          setConsumptionError(vi.screens.operationalInventory.vuiLongChonVatTu);
          return;
        }
        if (!canRecordStockMovementType(currentUser, form.locationId, 'consumption')) {
          setConsumptionError(vi.screens.operationalInventory.banKhongCoQuyenGhi);
          return;
        }
        const qty = Number(form.quantity);
        if (!Number.isFinite(qty) || qty <= 0) {
          setConsumptionError(vi.screens.operationalInventory.soLuongPhaiLonHon);
          return;
        }

        const movement = {
          locationId: form.locationId,
          inventoryItemId: item.id,
          type: 'consumption' as const,
          fromStockLocationId: stockLocation.id,
          toStockLocationId: undefined,
          quantity: qty,
          unit: item.baseUnit,
          reason: form.reason.trim() || undefined,
          note: undefined,
          referenceType: 'manual' as const,
        };
        const result = await recordStockMovement(movement, requestOptions(movement));

        if (!result.success) {
          setConsumptionError(result.error || vi.screens.operationalInventory.khongTheGhiNhanSu);
          return false;
        }
        submitted = true;
        setIsConsumptionOpen(false);
      });
      if (ok && submitted) {
        setNotice({ tone: 'success', text: vi.screens.operationalInventory.daGhiNhanSuDung });
      }
    })();
  };

  return (
    <div className="space-y-6 pb-12">
      {mutationError && !isConsumptionOpen && <p role="alert" className="text-sm text-rose-700">{mutationError}</p>}

      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
            <Package aria-hidden="true" className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="break-words text-xl font-bold tracking-tight text-slate-900">{vi.inventory.operationalTitle}</h1>
            <p className="mt-1 break-words text-xs text-slate-600">
              {vi.inventory.operationalSubtitle}{mayConsume ? vi.screens.operationalInventory.chiThaoTacSuDung : ''}
            </p>
            {mayConsume && !canSubmitConsumption && (
              <p className="mt-1 text-xs font-medium text-amber-800">{vi.screens.operationalInventory.chuaCoVatTuHoacKho}</p>
            )}
          </div>
        </div>
        {mayConsume && (
          <button
            type="button"
            disabled={mutationPending || !canSubmitConsumption}
            onClick={openConsumption}
            className="flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 sm:w-auto cursor-pointer"
          >
            <ArrowDownLeft aria-hidden="true" className="h-4 w-4" /> {vi.inventory.actions.recordConsumption}
          </button>
        )}
      </div>

      <div role="tablist" className="flex overflow-x-auto rounded-xl border border-slate-200 bg-white px-3 shadow-2xs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          onClick={() => setActiveTab('overview')}
          className={`min-h-11 whitespace-nowrap border-b-2 px-3 text-xs font-semibold cursor-pointer ${activeTab === 'overview' ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
        >
          {vi.inventory.tabs.stock}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          onClick={() => setActiveTab('history')}
          className={`flex min-h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-xs font-semibold cursor-pointer ${activeTab === 'history' ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
        >
          <History aria-hidden="true" className="h-3.5 w-3.5" /> {vi.inventory.tabs.movements}
        </button>
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="relative w-full sm:w-80">
              <Search aria-hidden="true" className="absolute left-3 top-3.5 h-4 w-4 text-slate-600" />
              <input
                aria-label={vi.screens.operationalInventory.timVatTuTheoTen}
                type="text"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder={vi.screens.operationalInventory.timVatTuTheoTen}
                className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600 sm:text-xs"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div tabIndex={0} role="region" aria-label={vi.screens.operationalInventory.bangTonKho} className="overflow-x-auto overscroll-x-contain focus-visible:outline-2 focus-visible:outline-indigo-500">
              <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
                    <th className="px-4 py-3">{vi.inventory.fields.name}</th>
                    <th className="px-4 py-3">{vi.inventory.fields.category}</th>
                    <th className="px-4 py-3 text-center">{vi.inventory.tabs.stock}</th>
                    <th className="px-4 py-3 text-center">{vi.inventory.fields.alertThreshold}</th>
                    <th className="px-4 py-3">{vi.inventory.fields.stockLocation}</th>
                    <th className="px-4 py-3">{vi.common.status}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {itemSummaries.map(({ item, summary }) => {
                    const category = inventoryCategories.find((candidate) => candidate.id === item.categoryId);
                    const balances = stockBalances.filter((balance) => balance.inventoryItemId === item.id);
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{item.name}</div>
                          <div className="font-mono text-xs text-slate-600">{item.code}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{category?.name || vi.taskTypes.other}</td>
                        <td className="px-4 py-3 text-center font-mono tabular-nums font-bold text-slate-900">{summary.totalQuantity} {item.baseUnit}</td>
                        <td className="px-4 py-3 text-center font-mono tabular-nums text-slate-600">{summary.minimumStock}</td>
                        <td className="px-4 py-3">
                          <div className="flex max-w-xs flex-wrap gap-1">
                            {scopedStockLocations.map((stockLocation) => {
                              const quantity = balances.find((balance) => balance.stockLocationId === stockLocation.id)?.quantity || 0;
                              return <span key={stockLocation.id} className="rounded bg-slate-100 px-2 py-0.5 text-xs tabular-nums text-slate-700">{stockLocation.name}: {quantity}</span>;
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`rounded-full px-2 py-1 text-xs font-semibold ${summary.status === 'healthy' ? 'bg-emerald-50 text-emerald-700' : summary.status === 'low_stock' ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'}`}>
                            {summary.status === 'healthy' ? vi.inventory.levels.optimal : summary.status === 'low_stock' ? vi.inventory.levels.low : vi.inventory.levels.out_of_stock}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {itemSummaries.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-4">
                        <EmptyState
                          compact
                          title={vi.inventory.empty.noItems}
                          isFiltered={activeItems.length > 0 && Boolean(query)}
                          onClearFilters={() => setSearchQuery('')}
                        />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
          <div tabIndex={0} role="region" aria-label={vi.screens.operationalInventory.lichSuNhapXuat} className="overflow-x-auto overscroll-x-contain focus-visible:outline-2 focus-visible:outline-indigo-500">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  <th className="px-4 py-3">{vi.common.createdAt}</th>
                  <th className="px-4 py-3">{vi.inventory.fields.name}</th>
                  <th className="px-4 py-3">{vi.common.type}</th>
                  <th className="px-4 py-3">{vi.inventory.fields.quantity}</th>
                  <th className="px-4 py-3">{vi.common.assignee}</th>
                  <th className="px-4 py-3">{vi.inventory.fields.reason}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedMovements.map((movement) => {
                  const item = inventoryItems.find((candidate) => candidate.id === movement.inventoryItemId);
                  const location = locations.find((candidate) => candidate.id === movement.locationId);
                  return (
                    <tr key={movement.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums text-xs text-slate-600">{formatOperationalDateTime(movement.createdAt, location?.timezone)}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{item?.name || vi.inventory.fields.name}</td>
                      <td className="px-4 py-3 text-slate-600">{vi.inventory.movementTypes[movement.type as keyof typeof vi.inventory.movementTypes] || movement.type}</td>
                      <td className="px-4 py-3 font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">{movement.quantity} {movement.unit}</td>
                      <td className="px-4 py-3 text-slate-600">{movement.performedBy}</td>
                      <td title={movement.reason || movement.note || ''} className="max-w-xs truncate px-4 py-3 text-slate-600">{movement.reason || movement.note || '—'}</td>
                    </tr>
                  );
                })}
                {scopedMovements.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-4">
                      <EmptyState compact title={vi.inventory.empty.noMovements} />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100">
            <HistoryFooter
              note={vi.history.stockMovementNote(scopedMovements.length)}
              onLoadMore={hasMoreStockMovements ? loadMoreStockMovements : undefined}
            />
          </div>
        </div>
      )}

      {isConsumptionOpen && (
        <Modal
          isOpen
          onClose={() => {
            clearError();
            setConsumptionError(null);
            setIsConsumptionOpen(false);
          }}
          title={vi.inventory.actions.recordConsumption}
          subtitle={vi.screens.operationalInventory.ghiNhanVatTuDa}
          error={consumptionError || mutationError}
        >
          <form onSubmit={submitConsumption} className="space-y-4">
            <div>
              <label htmlFor="operational-inventory-view-field-1" className="mb-1 block text-xs font-semibold text-slate-700">{vi.shell.locationLabel}</label>
              <SearchableSelect
                id="operational-inventory-view-field-1"
                value={form.locationId}
                disabled={Boolean(currentLocationId)}
                onChange={(locationId) => {
                  const firstStockLocation = stockLocations.find((candidate) => candidate.active && candidate.locationId === locationId);
                  setForm((previous) => ({ ...previous, locationId, stockLocationId: firstStockLocation?.id || '' }));
                }}
                options={scopeLocations
                  .filter((location) => canRecordStockMovementType(currentUser, location.id, 'consumption'))
                  .map((location) => ({
                    value: location.id,
                    label: location.name,
                    keywords: location.code,
                  }))}
                className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
              />
            </div>
            <div>
              <label htmlFor="operational-inventory-view-field-2" className="mb-1 block text-xs font-semibold text-slate-700">{vi.inventory.fields.name}</label>
              <SearchableSelect
                id="operational-inventory-view-field-2"
                value={form.inventoryItemId}
                onChange={(inventoryItemId) => setForm((previous) => ({ ...previous, inventoryItemId }))}
                options={activeItems.map((item) => ({
                  value: item.id,
                  label: `${item.name} (${item.code})`,
                  keywords: item.code,
                }))}
                className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
              />
            </div>
            <div>
              <label htmlFor="operational-inventory-view-field-3" className="mb-1 block text-xs font-semibold text-slate-700">{vi.inventory.fields.sourceLocation}</label>
              <SearchableSelect
                id="operational-inventory-view-field-3"
                value={form.stockLocationId}
                onChange={(stockLocationId) => setForm((previous) => ({ ...previous, stockLocationId }))}
                options={formLocationStockLocations.map((stockLocation) => ({
                  value: stockLocation.id,
                  label: stockLocation.name,
                  keywords: stockLocation.code,
                }))}
                className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
              />
            </div>
            <div>
              <label htmlFor="operational-inventory-view-field-4" className="mb-1 block text-xs font-semibold text-slate-700">{vi.inventory.fields.quantity} ({selectedItem?.baseUnit || vi.screens.operationalInventory.donVi})</label>
              <input id="operational-inventory-view-field-4" type="number" min={1} required value={form.quantity} onChange={(event) => setForm((previous) => ({ ...previous, quantity: event.target.value }))} className="min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base font-mono tabular-nums sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600" />
            </div>
            <div>
              <label htmlFor="operational-inventory-view-field-5" className="mb-1 block text-xs font-semibold text-slate-700">{vi.inventory.fields.reason}</label>
              <input id="operational-inventory-view-field-5" type="text" value={form.reason} onChange={(event) => setForm((previous) => ({ ...previous, reason: event.target.value }))} className="min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600" />
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-3 min-[430px]:flex-row min-[430px]:justify-end">
              <button
                type="button"
                disabled={mutationPending}
                onClick={() => {
                  clearError();
                  setConsumptionError(null);
                  setIsConsumptionOpen(false);
                }}
                className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {vi.common.cancel}
              </button>
              <button type="submit" disabled={mutationPending} className="min-h-11 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {mutationPending ? vi.common.saving : vi.inventory.actions.recordConsumption}
              </button>
            </div>
          </form>
        </Modal>
      )}

      <Notice notice={notice} onDismiss={() => setNotice(null)} />
    </div>
  );
};