import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { vi } from '../../locales/vi';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
  pending?: boolean;
  error?: string;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = vi.common.confirm,
  cancelLabel = vi.common.cancel,
  tone = 'danger',
  pending = false,
  error,
}) => {
  const toneClasses = {
    danger: 'bg-rose-700 hover:bg-rose-800 text-white',
    warning: 'bg-amber-700 hover:bg-amber-800 text-white',
    primary: 'bg-indigo-600 hover:bg-indigo-700 text-white',
  }[tone];

  const iconClasses = {
    danger: 'bg-rose-50 text-rose-700 border-rose-200',
    warning: 'bg-amber-50 text-amber-700 border-amber-200',
    primary: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  }[tone];

  return (
    <Modal isOpen={isOpen} onClose={() => { if (!pending) onClose(); }} title={title} maxWidth="sm" error={error}>
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${iconClasses}`}>
            <AlertTriangle aria-hidden="true" className="h-5 w-5" />
          </div>
          <p className="min-w-0 flex-1 text-sm leading-relaxed text-slate-700">{message}</p>
        </div>
        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={pending}
            onClick={onClose}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => void onConfirm()}
            className={`min-h-11 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${toneClasses}`}
          >
            {pending ? vi.common.loading : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
};
