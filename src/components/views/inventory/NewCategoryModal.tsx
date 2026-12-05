import React from 'react';
import { Modal } from '../../common/Modal';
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
    <Modal isOpen onClose={() => setIsNewCategoryModalOpen(false)} title={vi.inventory.modals.newCategoryTitle} maxWidth="md" error={mutationError}>
      <form onSubmit={handleCreateCategory} className="space-y-4">
        <div>
          <label htmlFor="new-category-modal-field-1" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.name} <span className="text-rose-700">*</span></label>
          <input id="new-category-modal-field-1"
            type="text"
            required
            placeholder={vi.screens.newCategoryModal.vdHoaChatSinhHoc}
            value={newCatData.name}
            onChange={(e) => setNewCatData((prev) => ({ ...prev, name: e.target.value }))}
            className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
          />
        </div>

        <div>
          <label htmlFor="new-category-modal-field-2" className="block text-xs font-semibold text-slate-700 mb-1">{vi.inventory.fields.description}</label>
          <input id="new-category-modal-field-2"
            type="text"
            placeholder={vi.screens.newCategoryModal.ghiChuThemVePham}
            value={newCatData.description}
            onChange={(e) => setNewCatData((prev) => ({ ...prev, description: e.target.value }))}
            className="w-full min-h-11 lg:min-h-10 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
          />
        </div>

        <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
          <button
            type="button"
            disabled={mutationPending}
            onClick={() => setIsNewCategoryModalOpen(false)}
            className="min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            {vi.common.cancel}
          </button>

          <button
            disabled={mutationPending} type="submit"
            className="min-h-11 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer shadow-2xs disabled:opacity-50"
          >
            {mutationPending ? vi.common.saving : vi.inventory.actions.addCategory}
          </button>
        </div>
      </form>
    </Modal>
  );
}
