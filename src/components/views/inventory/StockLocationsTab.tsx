import React from 'react';
import { Plus } from 'lucide-react';
import type { InventoryItem, Location, StockBalance, StockLocation } from '../../../types';
import type { Setter } from './types';
import { vi } from '../../../locales/vi';
import { formatStockLocationQuantitySummary } from '../../../services/inventoryAggregatePresentation';
import { EmptyState } from '../../common/EmptyState';

interface StockLocationsTabProps {
  canManageStockLocs: boolean;
  mutationPending?: boolean;
  setIsNewStockLocationModalOpen: Setter<boolean>;
  relevantStockLocations: StockLocation[];
  locations: Location[];
  stockBalances: StockBalance[];
  inventoryItems: InventoryItem[];
}

/** Stock locations tab: one card per active stock location. */
export function StockLocationsTab({ canManageStockLocs, mutationPending = false, setIsNewStockLocationModalOpen, relevantStockLocations, locations, stockBalances, inventoryItems }: StockLocationsTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h2 className="font-bold text-slate-900">{vi.inventory.tabs.stockLocations}</h2>
          <p className="text-xs text-slate-600">{vi.screens.stockLocationsTab.quanLyCacKhoTong}</p>
        </div>
        {canManageStockLocs && (
          <button
            type="button"
            disabled={mutationPending}
            onClick={() => setIsNewStockLocationModalOpen(true)}
            className="inline-flex min-h-11 lg:min-h-10 items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <Plus aria-hidden="true" className="w-3.5 h-3.5" />
            <span>{vi.inventory.actions.addStockLocation}</span>
          </button>
        )}
      </div>

      {relevantStockLocations.length === 0 ? (
        <EmptyState
          title={vi.inventory.empty.noStockLocations}
          actionLabel={canManageStockLocs ? vi.inventory.actions.addStockLocation : undefined}
          onAction={canManageStockLocs ? () => setIsNewStockLocationModalOpen(true) : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {relevantStockLocations.map((sl) => {
            const loc = locations.find((l) => l.id === sl.locationId);
            const balances = stockBalances.filter((b) => b.stockLocationId === sl.id);
            const totalItemsInLoc = balances.filter((b) => b.quantity > 0).length;
            const quantitySummary = formatStockLocationQuantitySummary(balances, inventoryItems);

            return (
              <div key={sl.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-mono uppercase tracking-wider text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                        {sl.code}
                      </span>
                      <h3 className="font-bold text-slate-900 text-base mt-1.5 break-words">{sl.name}</h3>
                    </div>
                    <span className="inline-flex shrink-0 items-center px-2 py-0.5 rounded text-xs font-semibold bg-indigo-50 text-indigo-700">
                      {loc?.name || vi.screens.stockLocationsTab.chuaGan}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 mt-2 line-clamp-2">{sl.description || vi.screens.stockLocationsTab.khongCoMoTa}</p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                  <div>
                    <span className="font-bold font-mono tabular-nums text-slate-900 text-sm">{totalItemsInLoc}</span>{vi.screens.stockLocationsTab.matHangCoSan}</div>
                  <div className="text-right">
                    <span className="font-bold font-mono tabular-nums text-slate-900 text-sm">{quantitySummary}</span>{vi.screens.stockLocationsTab.tongTonTheoDonVi}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
