import React from 'react';
import { Modal } from '../../common/Modal';
import { SearchableSelect } from '../../common/SearchableSelect';
import type { InventoryCategory } from '../../../types';
import type { NewItemFormState, Setter } from './types';
import { vi } from '../../../locales/vi';

interface NewItemModalProps {
  setIsNewItemModalOpen: Setter<boolean>;
  handleCreateItem: (e: React.FormEvent) => unknown;
  mutationError: string | undefined;
  newItemData: NewItemFormState;
  setNewItemData: Setter<NewItemFormState>;
  activeInventoryCategories: InventoryCategory[];
  mutationPending: boolean;
}

/** Create an inventory item. */
export function NewItemModal({ setIsNewItemModalOpen, handleCreateItem, mutationError, newItemData, setNewItemData, activeInventoryCategories, mutationPending }: NewItemModalProps) {
  return (
    <Modal isOpen onClose={() => setIsNewItemModalOpen(false)} title={vi.inventory.modals.newItemTitle} maxWidth="lg" error={mutationError}>
      <form onSubmit={handleCreateItem} className="space-y-4">
        <div>
          <label htmlFor="new-item-modal-field-1" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.name} <span className="text-rose-700">*</span></label>
          <input id="new-item-modal-field-1"
            type="text"
            required
            placeholder={vi.screens.newItemModal.vdDauGoiThaoMoc}
            value={newItemData.name}
            onChange={(e) => setNewItemData((prev) => ({ ...prev, name: e.target.value }))}
            className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="new-item-modal-field-2" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.code} <span className="text-rose-700">*</span></label>
            <input id="new-item-modal-field-2"
              type="text"
              required
              placeholder={vi.examples.itemCode}
              value={newItemData.code}
              onChange={(e) => setNewItemData((prev) => ({ ...prev, code: e.target.value }))}
              className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm font-mono uppercase text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
            />
          </div>

          <div>
            <label htmlFor="new-item-modal-field-3" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.category} <span className="text-rose-700">*</span></label>
            <SearchableSelect
              id="new-item-modal-field-3"
              required
              value={newItemData.categoryId}
              onChange={(categoryId) => setNewItemData((prev) => ({ ...prev, categoryId }))}
              options={activeInventoryCategories.map((c) => ({
                value: c.id,
                label: c.name,
              }))}
              className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="new-item-modal-field-4" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.unit} <span className="text-rose-700">*</span></label>
            <input id="new-item-modal-field-4"
              type="text"
              required
              placeholder={vi.screens.newItemModal.chaiCuonLitCai}
              value={newItemData.baseUnit}
              onChange={(e) => setNewItemData((prev) => ({ ...prev, baseUnit: e.target.value }))}
              className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
            />
          </div>

          <div>
            <label htmlFor="new-item-modal-field-5" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.alertThreshold}</label>
            <input id="new-item-modal-field-5"
              type="number"
              min="0"
              value={newItemData.minimumStock}
              onChange={(e) => setNewItemData((prev) => ({ ...prev, minimumStock: e.target.value }))}
              className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm font-mono tabular-nums font-bold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
            />
          </div>
        </div>

        <div>
          <label htmlFor="new-item-modal-field-6" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.description}</label>
          <textarea id="new-item-modal-field-6"
            rows={2}
            placeholder={vi.screens.newItemModal.quyCachDongGoiThuong}
            value={newItemData.description}
            onChange={(e) => setNewItemData((prev) => ({ ...prev, description: e.target.value }))}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
          />
        </div>

        <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
          <button
            type="button"
            disabled={mutationPending}
            onClick={() => setIsNewItemModalOpen(false)}
            className="min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            {vi.common.cancel}
          </button>

          <button
            disabled={mutationPending} type="submit"
            className="min-h-11 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer shadow-2xs disabled:opacity-50"
          >
            {mutationPending ? vi.common.saving : vi.common.save}
          </button>
        </div>
      </form>
    </Modal>
  );
}
