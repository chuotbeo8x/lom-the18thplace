import React from 'react';
import { X } from 'lucide-react';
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
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative">
        <button
          onClick={() => setIsNewStockLocationModalOpen(false)}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <h3 className="font-bold text-slate-900 text-lg mb-4">{vi.inventory.modals.newStockLocationTitle}</h3>

        <form onSubmit={handleCreateStockLocation} className="space-y-4">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
          <div>
            <label htmlFor="new-stock-location-modal-field-1" className="block text-xs font-semibold text-slate-700 mb-1">{vi.common.location} <span className="text-rose-500">*</span></label>
            <select id="new-stock-location-modal-field-1"
              value={newStockLocData.locationId}
              disabled={Boolean(currentLocationId)}
              onChange={(e) => setNewStockLocData((prev) => ({ ...prev, locationId: e.target.value }))}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            >
              {activeLocationsList.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="new-stock-location-modal-field-2" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.name} <span className="text-rose-500">*</span></label>
            <input id="new-stock-location-modal-field-2"
              type="text"
              required
              placeholder="VD: Tủ buồng phòng Tầng 3 / Tủ lễ tân"
              value={newStockLocData.name}
              onChange={(e) => setNewStockLocData((prev) => ({ ...prev, name: e.target.value }))}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div>
            <label htmlFor="new-stock-location-modal-field-3" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.code} <span className="text-rose-500">*</span></label>
            <input id="new-stock-location-modal-field-3"
              type="text"
              required
              placeholder="VD: SGN-WH-HK3"
              value={newStockLocData.code}
              onChange={(e) => setNewStockLocData((prev) => ({ ...prev, code: e.target.value }))}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div>
            <label htmlFor="new-stock-location-modal-field-4" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.description}</label>
            <input id="new-stock-location-modal-field-4"
              type="text"
              placeholder="Mô tả vị trí đặt tủ/kho để nhân sự dễ nhận biết..."
              value={newStockLocData.description}
              onChange={(e) => setNewStockLocData((prev) => ({ ...prev, description: e.target.value }))}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setIsNewStockLocationModalOpen(false)}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-xl transition-colors cursor-pointer"
            >
              {vi.common.cancel}
            </button>

            <button
              disabled={mutationPending} type="submit"
              className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm rounded-xl transition-colors cursor-pointer shadow-2xs"
            >
              {vi.inventory.actions.addStockLocation}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
