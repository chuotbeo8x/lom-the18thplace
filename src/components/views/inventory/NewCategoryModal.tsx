import React from 'react';
import { X } from 'lucide-react';
import type { NewCategoryFormState, Setter } from './types';
import { vi } from '../../../locales/vi';

interface NewCategoryModalProps {
  setIsNewCategoryModalOpen: Setter<boolean>;
  handleCreateCategory: (e: React.FormEvent) => unknown;
  mutationError: string | undefined;
  newCatData: NewCategoryFormState;
  setNewCatData: Setter<NewCategoryFormState>;
  mutationPending: boolean;
}

/** Create an inventory category. */
export function NewCategoryModal({ setIsNewCategoryModalOpen, handleCreateCategory, mutationError, newCatData, setNewCatData, mutationPending }: NewCategoryModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative">
        <button
          onClick={() => setIsNewCategoryModalOpen(false)}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-500 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <h3 className="font-bold text-slate-900 text-lg mb-4">{vi.inventory.modals.newCategoryTitle}</h3>

        <form onSubmit={handleCreateCategory} className="space-y-4">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
          <div>
            <label htmlFor="new-category-modal-field-1" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.name} <span className="text-rose-600">*</span></label>
            <input id="new-category-modal-field-1"
              type="text"
              required
              placeholder="VD: Hóa chất sinh học / Đồ dùng nhà bếp"
              value={newCatData.name}
              onChange={(e) => setNewCatData((prev) => ({ ...prev, name: e.target.value }))}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div>
            <label htmlFor="new-category-modal-field-2" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.description}</label>
            <input id="new-category-modal-field-2"
              type="text"
              placeholder="Ghi chú thêm về phạm vi nhóm vật tư..."
              value={newCatData.description}
              onChange={(e) => setNewCatData((prev) => ({ ...prev, description: e.target.value }))}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setIsNewCategoryModalOpen(false)}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-sm rounded-xl transition-colors cursor-pointer"
            >
              {vi.common.cancel}
            </button>

            <button
              disabled={mutationPending} type="submit"
              className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm rounded-xl transition-colors cursor-pointer shadow-2xs"
            >
              {vi.inventory.actions.addCategory}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
