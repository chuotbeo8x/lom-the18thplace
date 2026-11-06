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
  );
}
