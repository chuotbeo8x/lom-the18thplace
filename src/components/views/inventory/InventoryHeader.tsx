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
  mutationPending?: boolean;
  handleOpenMovementModal: (item?: InventoryItem, requestedType?: StockMovementType) => void;
  setIsNewItemModalOpen: Setter<boolean>;
}

/** Title, scope subtitle and the primary actions (record movement, add item). */
export function InventoryHeader({ currentLocationId, locations, canRecordMovement, canRecordPrivilegedMovement, canManageItems, mutationPending = false, handleOpenMovementModal, setIsNewItemModalOpen }: InventoryHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-2xs">
      <div className="flex items-center gap-3.5">
        <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
          <Package aria-hidden="true" className="w-6 h-6" />
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {vi.inventory.title}
          </h1>
          <p className="text-sm text-slate-600">
            {currentLocationId
              ? vi.inventory.subtitleLocation(locations.find((l) => l.id === currentLocationId)?.name || '')
              : vi.inventory.subtitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 flex-wrap">
        {canRecordMovement && (
          <button
            type="button"
            disabled={mutationPending}
            onClick={() => handleOpenMovementModal()}
            className="inline-flex min-h-11 lg:min-h-10 items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
          >
            <ArrowRightLeft aria-hidden="true" className="w-4 h-4" />
            <span>{canRecordPrivilegedMovement ? vi.inventory.actions.recordMovement : vi.inventory.actions.recordConsumption}</span>
          </button>
        )}

        {canManageItems && (
          <button
            type="button"
            disabled={mutationPending}
            onClick={() => setIsNewItemModalOpen(true)}
            className="inline-flex min-h-11 lg:min-h-10 items-center gap-2 px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold text-sm rounded-xl transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
          >
            <Plus aria-hidden="true" className="w-4 h-4" />
            <span>{vi.inventory.actions.addItem}</span>
          </button>
        )}
      </div>
    </div>
  );
}
