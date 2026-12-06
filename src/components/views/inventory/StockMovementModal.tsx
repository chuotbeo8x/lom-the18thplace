import React from 'react';
import { Modal } from '../../common/Modal';
import { SearchableSelect } from '../../common/SearchableSelect';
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
  const sourceLocation = relevantStockLocations.find((sl) => sl.id === movementForm.fromStockLocationId);
  const destinationLocations =
    movementForm.type === 'transfer' && sourceLocation
      ? relevantStockLocations.filter((sl) => sl.locationId === sourceLocation.locationId && sl.id !== sourceLocation.id)
      : relevantStockLocations;

  return (
    <Modal isOpen onClose={() => setIsMovementModalOpen(false)} title={vi.inventory.modals.movementTitle} subtitle={vi.inventory.modals.movementSubtitle} maxWidth="lg" error={movementError || mutationError}>
      <form onSubmit={handleSubmitMovement} className="space-y-4">
        {movementSuccess && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-700 text-xs font-medium">
            {movementSuccess}
          </div>
        )}

        {/* Select Item */}
        <div>
          <label htmlFor="stock-movement-modal-field-1" className="block text-xs font-semibold text-slate-700 mb-1">
            {vi.inventory.fields.name} <span className="text-rose-700">*</span>
          </label>
          <SearchableSelect
            id="stock-movement-modal-field-1"
            required
            value={movementForm.inventoryItemId}
            onChange={(id) => {
              const item = activeInventoryItems.find((i) => i.id === id) || null;
              setSelectedMovementItem(item);
              setMovementForm((prev) => ({ ...prev, inventoryItemId: id }));
            }}
            options={activeInventoryItems.map((item) => ({
              value: item.id,
              label: `${item.name} (${item.code}) — ${item.baseUnit}`,
              keywords: item.code,
            }))}
            className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
          />
        </div>

        {/* Select Movement Type */}
        <div>
          <label htmlFor="stock-movement-modal-field-2" className="block text-xs font-semibold text-slate-700 mb-1">
            {vi.common.type} <span className="text-rose-700">*</span>
          </label>
          <SearchableSelect
            id="stock-movement-modal-field-2"
            required
            value={movementForm.type}
            onChange={(nextRaw) => {
              const nextType = nextRaw as StockMovementType;
              setMovementForm((prev) => {
                if (nextType !== 'transfer') {
                  return { ...prev, type: nextType, toStockLocationId: relevantStockLocations[0]?.id ?? '' };
                }
                const source = relevantStockLocations.find((sl) => sl.id === prev.fromStockLocationId) ?? relevantStockLocations[0];
                const validDest = source
                  ? relevantStockLocations.find((sl) => sl.locationId === source.locationId && sl.id !== source.id)
                  : undefined;
                return {
                  ...prev,
                  type: nextType,
                  fromStockLocationId: source?.id ?? '',
                  toStockLocationId: validDest?.id ?? '',
                };
              });
            }}
            options={allowedMovementOptions.map((option) => ({
              value: option.value,
              label: option.label,
            }))}
            className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
          />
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
                {vi.inventory.fields.sourceLocation} <span className="text-rose-700">*</span>
              </label>
              <SearchableSelect
                id="stock-movement-modal-field-3"
                required
                value={movementForm.fromStockLocationId}
                onChange={(nextFromId) => {
                  setMovementForm((prev) => {
                    if (prev.type !== 'transfer') return { ...prev, fromStockLocationId: nextFromId, toStockLocationId: '' };
                    const source = relevantStockLocations.find((sl) => sl.id === nextFromId);
                    const nextTo =
                      relevantStockLocations.find((sl) => source && sl.locationId === source.locationId && sl.id !== nextFromId)?.id ?? '';
                    return { ...prev, fromStockLocationId: nextFromId, toStockLocationId: nextTo };
                  });
                }}
                options={relevantStockLocations.map((sl) => {
                  const bal = stockBalances.find(
                    (b) => b.inventoryItemId === movementForm.inventoryItemId && b.stockLocationId === sl.id
                  );
                  const currentQty = bal?.quantity || 0;
                  return {
                    value: sl.id,
                    label: `${sl.name}${vi.screens.stockMovementModal.hienCo}${currentQty})`,
                    keywords: sl.code,
                  };
                })}
                className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
              />
            </div>
          )}

          {/* Conditional Destination Stock Location */}
          {(movementForm.type === 'stock_in' ||
            movementForm.type === 'transfer' ||
            movementForm.type === 'adjustment_in') && (
            <div>
              <label htmlFor="stock-movement-modal-field-4" className="block text-xs font-semibold text-slate-700 mb-1">
                {vi.inventory.fields.destinationLocation} <span className="text-rose-700">*</span>
              </label>
              <SearchableSelect
                id="stock-movement-modal-field-4"
                required
                value={movementForm.toStockLocationId}
                onChange={(toStockLocationId) => setMovementForm((prev) => ({ ...prev, toStockLocationId }))}
                options={destinationLocations.map((sl) => ({
                  value: sl.id,
                  label: sl.name,
                  keywords: sl.code,
                }))}
                className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
              />
            </div>
          )}

          {/* Quantity */}
          <div>
            <label htmlFor="stock-movement-modal-field-5" className="block text-xs font-semibold text-slate-700 mb-1">
              {vi.inventory.fields.quantity} ({selectedMovementItem?.baseUnit || vi.screens.stockMovementModal.donVi}) <span className="text-rose-700">*</span>
            </label>
            <input id="stock-movement-modal-field-5"
              type="number"
              min="1"
              required
              value={movementForm.quantity}
              onChange={(e) => setMovementForm((prev) => ({ ...prev, quantity: e.target.value }))}
              className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm font-mono tabular-nums font-bold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
            />
          </div>

          {/* Reason / Note */}
          <div>
            <label htmlFor="stock-movement-modal-field-6" className="block text-xs font-semibold text-slate-700 mb-1">
              {vi.inventory.fields.reason}{' '}
              {['adjustment_in', 'adjustment_out', 'damaged', 'lost'].includes(movementForm.type) && (
                <span className="text-rose-700">*</span>
              )}
            </label>
            <input id="stock-movement-modal-field-6"
              type="text"
              required={['adjustment_in', 'adjustment_out', 'damaged', 'lost'].includes(movementForm.type)}
              placeholder={vi.screens.stockMovementModal.vdCapPhatDinhKy}
              value={movementForm.reason}
              onChange={(e) => setMovementForm((prev) => ({ ...prev, reason: e.target.value }))}
              className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
            />
            {['adjustment_in', 'adjustment_out', 'damaged', 'lost'].includes(movementForm.type) && !movementForm.reason.trim() && (
              <p className="mt-1 text-xs text-amber-800">{vi.screens.inventory.lyDoBatBuocChoLoaiNay}</p>
            )}
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
            <button
              type="button"
              disabled={mutationPending || isSubmittingMovement}
              onClick={() => setIsMovementModalOpen(false)}
              className="min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              {vi.common.cancel}
            </button>

            <button
              disabled={mutationPending || isSubmittingMovement} type="submit"
              className="min-h-11 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer shadow-2xs"
            >
              {isSubmittingMovement ? vi.common.saving : vi.inventory.actions.confirmMovement}
            </button>
          </div>
        </form>
    </Modal>
  );
}
