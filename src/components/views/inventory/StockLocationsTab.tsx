import React from 'react';
import { Plus } from 'lucide-react';
import type { InventoryItem, Location, StockBalance, StockLocation } from '../../../types';
import type { Setter } from './types';
import { vi } from '../../../locales/vi';
import { formatStockLocationQuantitySummary } from '../../../services/inventoryAggregatePresentation';

interface StockLocationsTabProps {
  canManageStockLocs: boolean;
  setIsNewStockLocationModalOpen: Setter<boolean>;
  relevantStockLocations: StockLocation[];
  locations: Location[];
  stockBalances: StockBalance[];
  inventoryItems: InventoryItem[];
}

/** Stock locations tab: one card per active stock location. */
export function StockLocationsTab({ canManageStockLocs, setIsNewStockLocationModalOpen, relevantStockLocations, locations, stockBalances, inventoryItems }: StockLocationsTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs">
        <div>
          <h2 className="font-bold text-slate-900">{vi.inventory.tabs.stockLocations}</h2>
          <p className="text-xs text-slate-500">{vi.screens.stockLocationsTab.quanLyCacKhoTong}</p>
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
                    <span className="text-xs font-mono uppercase tracking-wider text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                      {sl.code}
                    </span>
                    <h3 className="font-bold text-slate-900 text-base mt-1.5">{sl.name}</h3>
                  </div>
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-blue-50 text-blue-700">
                    {loc?.name || vi.screens.stockLocationsTab.chuaGan}
                  </span>
                </div>

                <p className="text-xs text-slate-500 mt-2 line-clamp-2">{sl.description || vi.screens.stockLocationsTab.khongCoMoTa}</p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <div>
                  <span className="font-bold font-mono text-slate-900 text-sm">{totalItemsInLoc}</span>{vi.screens.stockLocationsTab.matHangCoSan}</div>
                <div className="text-right">
                  <span className="font-bold font-mono text-slate-900 text-sm">{quantitySummary}</span>{vi.screens.stockLocationsTab.tongTonTheoDonVi}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
