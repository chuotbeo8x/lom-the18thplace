import React from 'react';
import { Modal } from '../../common/Modal';
import type { InventoryItem, Location, StockBalance, StockLocation, StockMovementType } from '../../../types';
import type { MovementFormState, MovementOption, Setter } from './types';
import { vi } from '../../../locales/vi';

interface StockMovementModalProps {
  setIsMovementModalOpen: Setter<boolean>;
  handleSubmitMovement: (e: React.FormEvent) => unknown;
  mutationError: string | undefined;
  movementError: string | null;
  movementSuccess: string | null;
  movementForm: MovementFormState;
  setMovementForm: Setter<MovementFormState>;
  activeInventoryItems: InventoryItem[];
  setSelectedMovementItem: Setter<InventoryItem | null>;
  allowedMovementOptions: MovementOption[];
  relevantStockLocations: StockLocation[];
  stockBalances: StockBalance[];
  selectedMovementItem: InventoryItem | null;
  mutationPending: boolean;
  isSubmittingMovement: boolean;
}

/** Record a stock movement; source/destination fields depend on the movement type. */
export function StockMovementModal({ setIsMovementModalOpen, handleSubmitMovement, mutationError, movementError, movementSuccess, movementForm, setMovementForm, activeInventoryItems, setSelectedMovementItem, allowedMovementOptions, relevantStockLocations, stockBalances, selectedMovementItem, mutationPending, isSubmittingMovement }: StockMovementModalProps) {
  return (
    <Modal isOpen onClose={() => setIsMovementModalOpen(false)} title={vi.inventory.modals.movementTitle} subtitle={vi.inventory.modals.movementSubtitle} maxWidth="lg">
        <form onSubmit={handleSubmitMovement} className="space-y-4">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
          {movementError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-medium">
              {movementError}
            </div>
          )}

          {movementSuccess && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-700 text-xs font-medium">
              {movementSuccess}
            </div>
          )}

          {/* Select Item */}
          <div>
            <label htmlFor="stock-movement-modal-field-1" className="block text-xs font-semibold text-slate-700 mb-1">
              {vi.inventory.fields.name} <span className="text-rose-600">*</span>
            </label>
            <select id="stock-movement-modal-field-1"
              value={movementForm.inventoryItemId}
              onChange={(e) => {
                const id = e.target.value;
                const item = activeInventoryItems.find((i) => i.id === id) || null;
                setSelectedMovementItem(item);
                setMovementForm((prev) => ({ ...prev, inventoryItemId: id }));
              }}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            >
              {activeInventoryItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.code}) — {item.baseUnit}
                </option>
              ))}
            </select>
          </div>

          {/* Select Movement Type */}
          <div>
            <label htmlFor="stock-movement-modal-field-2" className="block text-xs font-semibold text-slate-700 mb-1">
              {vi.common.type} <span className="text-rose-600">*</span>
            </label>
            <select id="stock-movement-modal-field-2"
              value={movementForm.type}
              onChange={(e) =>
                setMovementForm((prev) => ({ ...prev, type: e.target.value as StockMovementType }))
              }
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            >
              {allowedMovementOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>

          {/* Conditional Source Stock Location */}
          {(movementForm.type === 'stock_out' ||
            movementForm.type === 'consumption' ||
            movementForm.type === 'transfer' ||
            movementForm.type === 'adjustment_out' ||
            movementForm.type === 'damaged' ||
            movementForm.type === 'lost') && (
            <div>
              <label htmlFor="stock-movement-modal-field-3" className="block text-xs font-semibold text-slate-700 mb-1">
                {vi.inventory.fields.sourceLocation} <span className="text-rose-600">*</span>
              </label>
              <select id="stock-movement-modal-field-3"
                value={movementForm.fromStockLocationId}
                onChange={(e) => setMovementForm((prev) => ({ ...prev, fromStockLocationId: e.target.value }))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                {relevantStockLocations.map((sl) => {
                  const bal = stockBalances.find(
                    (b) => b.inventoryItemId === movementForm.inventoryItemId && b.stockLocationId === sl.id
                  );
                  const currentQty = bal?.quantity || 0;

                  return (
                    <option key={sl.id} value={sl.id}>
                      {sl.name}{vi.screens.stockMovementModal.hienCo}{currentQty})
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {/* Conditional Destination Stock Location */}
          {(movementForm.type === 'stock_in' ||
            movementForm.type === 'transfer' ||
            movementForm.type === 'adjustment_in') && (
            <div>
              <label htmlFor="stock-movement-modal-field-4" className="block text-xs font-semibold text-slate-700 mb-1">
                {vi.inventory.fields.destinationLocation} <span className="text-rose-600">*</span>
              </label>
              <select id="stock-movement-modal-field-4"
                value={movementForm.toStockLocationId}
                onChange={(e) => setMovementForm((prev) => ({ ...prev, toStockLocationId: e.target.value }))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                {relevantStockLocations.map((sl) => (
                  <option key={sl.id} value={sl.id}>
                    {sl.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Quantity */}
          <div>
            <label htmlFor="stock-movement-modal-field-5" className="block text-xs font-semibold text-slate-700 mb-1">
              {vi.inventory.fields.quantity} ({selectedMovementItem?.baseUnit || vi.screens.stockMovementModal.donVi}) <span className="text-rose-600">*</span>
            </label>
            <input id="stock-movement-modal-field-5"
              type="number"
              min="1"
              value={movementForm.quantity}
              onChange={(e) => setMovementForm((prev) => ({ ...prev, quantity: Math.max(1, Number(e.target.value)) }))}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          {/* Reason / Note */}
          <div>
            <label htmlFor="stock-movement-modal-field-6" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.reason}</label>
            <input id="stock-movement-modal-field-6"
              type="text"
              placeholder={vi.screens.stockMovementModal.vdCapPhatDinhKy}
              value={movementForm.reason}
              onChange={(e) => setMovementForm((prev) => ({ ...prev, reason: e.target.value }))}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setIsMovementModalOpen(false)}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-xl transition-colors cursor-pointer"
            >
              {vi.common.cancel}
            </button>

            <button
              disabled={mutationPending || isSubmittingMovement} type="submit"
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-medium text-sm rounded-xl transition-colors cursor-pointer shadow-2xs"
            >
              {isSubmittingMovement ? vi.common.loading : vi.inventory.actions.confirmMovement}
            </button>
          </div>
        </form>
    </Modal>
  );
}
