import React from 'react';
import { Boxes, MapPin, History, Settings2 } from 'lucide-react';
import type { StockLocation, StockMovement } from '../../../types';
import type { InventoryTab, ItemSummary, Setter } from './types';
import { vi } from '../../../locales/vi';

interface InventoryTabsProps {
  activeTab: InventoryTab;
  setActiveTab: Setter<InventoryTab>;
  filteredItemSummaries: ItemSummary[];
  relevantStockLocations: StockLocation[];
  stockMovements: StockMovement[];
}

/** Tab bar with per-tab counts. */
export function InventoryTabs({ activeTab, setActiveTab, filteredItemSummaries, relevantStockLocations, stockMovements }: InventoryTabsProps) {
  return (
    <div role="tablist" className="flex border-b border-slate-200 bg-white px-3 sm:px-4 rounded-xl shadow-2xs overflow-x-auto">
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'overview'}
        onClick={() => setActiveTab('overview')}
        className={`flex min-h-11 items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
          activeTab === 'overview'
            ? 'border-indigo-600 text-indigo-700'
            : 'border-transparent text-slate-600 hover:text-slate-900'
        }`}
      >
        <Boxes aria-hidden="true" className="w-4 h-4" />
        <span className="tabular-nums">{vi.inventory.tabs.items} ({filteredItemSummaries.length})</span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'locations'}
        onClick={() => setActiveTab('locations')}
        className={`flex min-h-11 items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
          activeTab === 'locations'
            ? 'border-indigo-600 text-indigo-700'
            : 'border-transparent text-slate-600 hover:text-slate-900'
        }`}
      >
        <MapPin aria-hidden="true" className="w-4 h-4" />
        <span className="tabular-nums">{vi.inventory.tabs.stockLocations} ({relevantStockLocations.length})</span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'movements'}
        onClick={() => setActiveTab('movements')}
        className={`flex min-h-11 items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
          activeTab === 'movements'
            ? 'border-indigo-600 text-indigo-700'
            : 'border-transparent text-slate-600 hover:text-slate-900'
        }`}
      >
        <History aria-hidden="true" className="w-4 h-4" />
        <span className="tabular-nums">{vi.inventory.tabs.movements} ({stockMovements.length})</span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'settings'}
        onClick={() => setActiveTab('settings')}
        className={`flex min-h-11 items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
          activeTab === 'settings'
            ? 'border-indigo-600 text-indigo-700'
            : 'border-transparent text-slate-600 hover:text-slate-900'
        }`}
      >
        <Settings2 aria-hidden="true" className="w-4 h-4" />
        <span>{vi.inventory.actions.configureParLevels}</span>
      </button>
    </div>
  );
}
