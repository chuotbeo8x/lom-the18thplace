import React from 'react';
import { Package, Plus, ArrowRightLeft } from 'lucide-react';
import type { InventoryItem, Location, StockMovementType } from '../../../types';
import type { Setter } from './types';
import { vi } from '../../../locales/vi';

interface InventoryHeaderProps {
  currentLocationId: string | null;
  locations: Location[];
  canRecordMovement: boolean;
  canRecordPrivilegedMovement: boolean;
  canManageItems: boolean;
  handleOpenMovementModal: (item?: InventoryItem, requestedType?: StockMovementType) => void;
  setIsNewItemModalOpen: Setter<boolean>;
}

/** Title, scope subtitle and the primary actions (record movement, add item). */
export function InventoryHeader({ currentLocationId, locations, canRecordMovement, canRecordPrivilegedMovement, canManageItems, handleOpenMovementModal, setIsNewItemModalOpen }: InventoryHeaderProps) {
  return (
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
  );
}
