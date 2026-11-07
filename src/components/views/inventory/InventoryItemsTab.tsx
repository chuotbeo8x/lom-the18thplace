import React from 'react';
import { ArrowRightLeft, ArrowUpRight, ArrowDownLeft, Search } from 'lucide-react';
import type { InventoryCategory, InventoryItem, Person, StockBalance, StockLocation, StockMovementType } from '../../../types';
import type { ItemSummary, Setter, StatusFilter } from './types';
import { vi } from '../../../locales/vi';
import { hasCapability } from '../../../services/permissionService';
import { canRecordStockMovementType } from '../../../services/permissionService';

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
  handleOpenMovementModal: (item?: InventoryItem, requestedType?: StockMovementType) => void;
}

/** Items tab: search/filters and the item table with per-location quantities and quick actions. */
export function InventoryItemsTab({ searchQuery, setSearchQuery, selectedCategoryId, setSelectedCategoryId, activeInventoryCategories, selectedStatusFilter, setSelectedStatusFilter, currentUser, setIsNewCategoryModalOpen, filteredItemSummaries, inventoryCategories, stockBalances, relevantStockLocations, canRecordMovement, movementLocationId, handleOpenMovementModal }: InventoryItemsTabProps) {
  return (
    <div className="space-y-4">
      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input aria-label={vi.screens.inventoryItemsTab.timKiemVatTuTheo}
            type="text"
            placeholder={vi.screens.inventoryItemsTab.timKiemVatTuTheo}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto">
          <select
            aria-label={vi.screens.inventoryItemsTab.locTheoNhomVatTu}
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
            aria-label={vi.screens.inventoryItemsTab.locTheoTrangThaiTon}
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
                  <td colSpan={8} className="py-12 text-center text-slate-500">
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
                        <div className="text-xs font-mono text-slate-500 mt-0.5">{item.code}</div>
                      </td>

                      <td className="py-3.5 px-4 text-slate-600">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-slate-100 text-xs font-medium text-slate-700">
                          {category?.name || vi.taskTypes.other}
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
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono ${
                                  qty === 0
                                    ? 'bg-slate-100 text-slate-600'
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
                                className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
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
                                className="p-1.5 text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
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
  );
}
