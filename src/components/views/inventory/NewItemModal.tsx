import React from 'react';
import { Modal } from '../../common/Modal';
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
    <Modal isOpen onClose={() => setIsNewItemModalOpen(false)} title={vi.inventory.modals.newItemTitle} maxWidth="lg">
        <form onSubmit={handleCreateItem} className="space-y-4">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
          <div>
            <label htmlFor="new-item-modal-field-1" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.name} <span className="text-rose-600">*</span></label>
            <input id="new-item-modal-field-1"
              type="text"
              required
              placeholder={vi.screens.newItemModal.vdDauGoiThaoMoc}
              value={newItemData.name}
              onChange={(e) => setNewItemData((prev) => ({ ...prev, name: e.target.value }))}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-item-modal-field-2" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.code} <span className="text-rose-600">*</span></label>
              <input id="new-item-modal-field-2"
                type="text"
                required
                placeholder="VD: SHAMPOO-30ML"
                value={newItemData.code}
                onChange={(e) => setNewItemData((prev) => ({ ...prev, code: e.target.value }))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div>
              <label htmlFor="new-item-modal-field-3" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.category} <span className="text-rose-600">*</span></label>
              <select id="new-item-modal-field-3"
                value={newItemData.categoryId}
                onChange={(e) => setNewItemData((prev) => ({ ...prev, categoryId: e.target.value }))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                {activeInventoryCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-item-modal-field-4" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.unit} <span className="text-rose-600">*</span></label>
              <input id="new-item-modal-field-4"
                type="text"
                required
                placeholder={vi.screens.newItemModal.chaiCuonLitCai}
                value={newItemData.baseUnit}
                onChange={(e) => setNewItemData((prev) => ({ ...prev, baseUnit: e.target.value }))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div>
              <label htmlFor="new-item-modal-field-5" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.alertThreshold}</label>
              <input id="new-item-modal-field-5"
                type="number"
                min="0"
                value={newItemData.minimumStock}
                onChange={(e) => setNewItemData((prev) => ({ ...prev, minimumStock: Number(e.target.value) }))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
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
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setIsNewItemModalOpen(false)}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-xl transition-colors cursor-pointer"
            >
              {vi.common.cancel}
            </button>

            <button
              disabled={mutationPending} type="submit"
              className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm rounded-xl transition-colors cursor-pointer shadow-2xs"
            >
              {vi.common.save}
            </button>
          </div>
        </form>
    </Modal>
  );
}
