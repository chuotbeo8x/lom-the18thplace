import React from 'react';
import { ArrowRightLeft, ArrowUpRight, ArrowDownLeft, Search } from 'lucide-react';
import type { InventoryCategory, InventoryItem, Person, StockBalance, StockLocation, StockMovementType } from '../../../types';
import type { ItemSummary, Setter, StatusFilter } from './types';
import { vi } from '../../../locales/vi';
import { hasCapability } from '../../../services/permissionService';
import { canRecordStockMovementType } from '../../../services/permissionService';
import { EmptyState } from '../../common/EmptyState';
import { SearchableSelect } from '../../common/SearchableSelect';

interface InventoryItemsTabProps {
  searchQuery: string;
  setSearchQuery: Setter<string>;
  selectedCategoryId: string;
  setSelectedCategoryId: Setter<string>;
  activeInventoryCategories: InventoryCategory[];
  selectedStatusFilter: StatusFilter;
  setSelectedStatusFilter: Setter<StatusFilter>;
  currentUser: Person;
  setIsNewCategoryModalOpen: Setter<boolean>;
  filteredItemSummaries: ItemSummary[];
  inventoryCategories: InventoryCategory[];
  stockBalances: StockBalance[];
  relevantStockLocations: StockLocation[];
  canRecordMovement: boolean;
  movementLocationId: string;
  mutationPending?: boolean;
  hasAnyItems?: boolean;
  onClearFilters?: () => void;
  handleOpenMovementModal: (item?: InventoryItem, requestedType?: StockMovementType) => void;
}

/** Items tab: search/filters and the item table with per-location quantities and quick actions. */
export function InventoryItemsTab({ searchQuery, setSearchQuery, selectedCategoryId, setSelectedCategoryId, activeInventoryCategories, selectedStatusFilter, setSelectedStatusFilter, currentUser, setIsNewCategoryModalOpen, filteredItemSummaries, inventoryCategories, stockBalances, relevantStockLocations, canRecordMovement, movementLocationId, mutationPending = false, hasAnyItems = true, onClearFilters, handleOpenMovementModal }: InventoryItemsTabProps) {
  const isFiltered = Boolean(searchQuery.trim() || selectedCategoryId !== 'all' || selectedStatusFilter !== 'all');
  return (
    <div className="space-y-4">
      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex-1 relative">
          <Search aria-hidden="true" className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-600" />
          <input aria-label={vi.screens.inventoryItemsTab.timKiemVatTuTheo}
            type="text"
            placeholder={vi.screens.inventoryItemsTab.timKiemVatTuTheo}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full min-h-11 lg:min-h-10 pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <SearchableSelect
            aria-label={vi.screens.inventoryItemsTab.locTheoNhomVatTu}
            value={selectedCategoryId}
            onChange={(val) => setSelectedCategoryId(val)}
            options={[
              { value: 'all', label: vi.filters.allCategories },
              ...activeInventoryCategories.map((c) => ({ value: c.id, label: c.name })),
            ]}
            className="min-h-11 lg:min-h-10 w-full sm:w-auto px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-700 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
          />

          <SearchableSelect
            aria-label={vi.screens.inventoryItemsTab.locTheoTrangThaiTon}
            value={selectedStatusFilter}
            onChange={(val) => setSelectedStatusFilter(val as StatusFilter)}
            options={[
              { value: 'all', label: vi.filters.allStatuses },
              { value: 'low_stock', label: vi.inventory.levels.low },
              { value: 'out_of_stock', label: vi.inventory.levels.out_of_stock },
            ]}
            className="min-h-11 lg:min-h-10 w-full sm:w-auto px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-700 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
          />

          {hasCapability(currentUser, 'manageOrganization') && (
            <button
              type="button"
              disabled={mutationPending}
              onClick={() => setIsNewCategoryModalOpen(true)}
              className="min-h-11 lg:min-h-10 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              + {vi.inventory.actions.addCategory}
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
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
                  <td colSpan={8} className="p-4">
                    <EmptyState
                      compact
                      title={vi.inventory.empty.noItems}
                      isFiltered={hasAnyItems && isFiltered}
                      onClearFilters={onClearFilters}
                    />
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
                        <div className="text-xs font-mono text-slate-600 mt-0.5">{item.code}</div>
                      </td>

                      <td className="py-3.5 px-4 text-slate-600">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-slate-100 text-xs font-medium text-slate-700">
                          {category?.name || vi.taskTypes.other}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-slate-600 font-medium">
                        {item.baseUnit}
                      </td>

                      <td className="py-3.5 px-4 text-center font-mono tabular-nums font-medium text-slate-600">
                        {summary.minimumStock}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`font-bold font-mono tabular-nums text-base ${
                            summary.status === 'out_of_stock'
                              ? 'text-rose-700'
                              : summary.status === 'low_stock'
                              ? 'text-amber-700'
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
                                title={`${sl.name}: ${qty}`}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono tabular-nums ${
                                  qty === 0
                                    ? 'bg-slate-100 text-slate-600'
                                    : 'bg-indigo-50 text-indigo-700 font-medium'
                                }`}
                              >
                                <span className="truncate max-w-[90px]">{sl.name}:</span>
                                <span>{qty}</span>
                              </span>
                            );
                          })}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {summary.status === 'out_of_stock' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200/60">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-600 animate-pulse"></span>
                            {vi.inventory.levels.out_of_stock}
                          </span>
                        )}
                        {summary.status === 'low_stock' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200/60">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-600"></span>
                            {vi.inventory.levels.low}
                          </span>
                        )}
                        {summary.status === 'healthy' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                            {vi.inventory.levels.optimal}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {canRecordMovement && (
                          <div className="flex items-center justify-end gap-1.5">
                            {movementLocationId && canRecordStockMovementType(currentUser, movementLocationId, 'stock_in') && (
                              <button
                                type="button"
                                disabled={mutationPending}
                                onClick={() => handleOpenMovementModal(item, 'stock_in')}
                                title={vi.inventory.movementTypes.stock_in}
                                aria-label={`${vi.inventory.movementTypes.stock_in}: ${item.name}`}
                                className="inline-flex min-h-11 min-w-11 lg:min-h-9 lg:min-w-9 items-center justify-center p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <ArrowDownLeft aria-hidden="true" className="w-4 h-4" />
                              </button>
                            )}
                            {movementLocationId && canRecordStockMovementType(currentUser, movementLocationId, 'consumption') && (
                              <button
                                type="button"
                                disabled={mutationPending}
                                onClick={() => handleOpenMovementModal(item, 'consumption')}
                                title={vi.inventory.movementTypes.consumption}
                                aria-label={`${vi.inventory.movementTypes.consumption}: ${item.name}`}
                                className="inline-flex min-h-11 min-w-11 lg:min-h-9 lg:min-w-9 items-center justify-center p-1.5 text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <ArrowUpRight aria-hidden="true" className="w-4 h-4" />
                              </button>
                            )}
                            {movementLocationId && canRecordStockMovementType(currentUser, movementLocationId, 'transfer') && (
                              <button
                                type="button"
                                disabled={mutationPending}
                                onClick={() => handleOpenMovementModal(item, 'transfer')}
                                title={vi.inventory.movementTypes.transfer}
                                aria-label={`${vi.inventory.movementTypes.transfer}: ${item.name}`}
                                className="inline-flex min-h-11 min-w-11 lg:min-h-9 lg:min-w-9 items-center justify-center p-1.5 text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <ArrowRightLeft aria-hidden="true" className="w-4 h-4" />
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
  );
}
