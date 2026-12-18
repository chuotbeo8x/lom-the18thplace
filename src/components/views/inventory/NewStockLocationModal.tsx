import React from 'react';
import { Modal } from '../../common/Modal';
import { SearchableSelect } from '../../common/SearchableSelect';
import type { Location } from '../../../types';
import type { NewStockLocationFormState, Setter } from './types';
import { vi } from '../../../locales/vi';

interface NewStockLocationModalProps {
  setIsNewStockLocationModalOpen: Setter<boolean>;
  handleCreateStockLocation: (e: React.FormEvent) => unknown;
  mutationError: string | undefined;
  newStockLocData: NewStockLocationFormState;
  setNewStockLocData: Setter<NewStockLocationFormState>;
  currentLocationId: string | null;
  activeLocationsList: Location[];
  mutationPending: boolean;
}

/** Create a stock location. */
export function NewStockLocationModal({ setIsNewStockLocationModalOpen, handleCreateStockLocation, mutationError, newStockLocData, setNewStockLocData, currentLocationId, activeLocationsList, mutationPending }: NewStockLocationModalProps) {
  return (
    <Modal isOpen onClose={() => setIsNewStockLocationModalOpen(false)} title={vi.inventory.modals.newStockLocationTitle} maxWidth="md" error={mutationError}>
      <form onSubmit={handleCreateStockLocation} className="space-y-4">
        <div>
          <label htmlFor="new-stock-location-modal-field-1" className="block text-xs font-semibold text-slate-700 mb-1">{vi.common.location} <span className="text-rose-700">*</span></label>
          <SearchableSelect
            id="new-stock-location-modal-field-1"
            required
            value={newStockLocData.locationId}
            disabled={Boolean(currentLocationId)}
            onChange={(locationId) => setNewStockLocData((prev) => ({ ...prev, locationId }))}
            options={activeLocationsList.map((loc) => ({
              value: loc.id,
              label: loc.name,
              keywords: loc.code,
            }))}
            className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
          />
        </div>

        <div>
          <label htmlFor="new-stock-location-modal-field-2" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.name} <span className="text-rose-700">*</span></label>
          <input id="new-stock-location-modal-field-2"
            type="text"
            required
            placeholder={vi.screens.newStockLocationModal.vdTuBuongPhongTang}
            value={newStockLocData.name}
            onChange={(e) => setNewStockLocData((prev) => ({ ...prev, name: e.target.value }))}
            className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
          />
        </div>

        <div>
          <label htmlFor="new-stock-location-modal-field-3" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.code} <span className="text-rose-700">*</span></label>
          <input id="new-stock-location-modal-field-3"
            type="text"
            required
            placeholder={vi.examples.stockLocationCode}
            value={newStockLocData.code}
            onChange={(e) => setNewStockLocData((prev) => ({ ...prev, code: e.target.value }))}
            className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm font-mono uppercase text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
          />
        </div>

        <div>
          <label htmlFor="new-stock-location-modal-field-4" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.description}</label>
          <input id="new-stock-location-modal-field-4"
            type="text"
            placeholder={vi.screens.newStockLocationModal.moTaViTriDat}
            value={newStockLocData.description}
            onChange={(e) => setNewStockLocData((prev) => ({ ...prev, description: e.target.value }))}
            className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
          />
        </div>

        <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
          <button
            type="button"
            disabled={mutationPending}
            onClick={() => setIsNewStockLocationModalOpen(false)}
            className="min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            {vi.common.cancel}
          </button>

          <button
            disabled={mutationPending} type="submit"
            className="min-h-11 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer shadow-2xs disabled:opacity-50"
          >
            {mutationPending ? vi.common.saving : vi.inventory.actions.addStockLocation}
          </button>
        </div>
      </form>
    </Modal>
  );
}
