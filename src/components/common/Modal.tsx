import { vi } from '../../locales/vi';
import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl';
  /** A failed action's message, shown at the top of the dialog body (the page behind is covered). */
  error?: string;
}

const FOCUSABLE = 'a[href], button, input:not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"])';

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'lg',
  error,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const subtitleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Focus moves into the dialog on open, Tab stays inside it, and focus returns to
  // the element that opened it on close (WCAG 2.4.3).
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return; // no DOM (server render / test renderer)
    const opener = (document.activeElement as HTMLElement | null) ?? null;
    const dialog = dialogRef.current;
    const focusable = () => Array.from(dialog?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
      .filter((el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true');
    // The dialog itself takes focus (its title is announced) rather than a field, so the
    // on-screen keyboard does not pop up on phones; the next Tab reaches the first control.
    if (typeof dialog?.focus === 'function') dialog.focus({ preventScroll: true });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onCloseRef.current(); return; }
      if (e.key !== 'Tab' || !dialog) return;
      const items = focusable();
      if (items.length === 0) { e.preventDefault(); dialog.focus(); return; }
      const [head, tail] = [items[0], items[items.length - 1]];
      const active = document.activeElement;
      if (e.shiftKey && (active === head || active === dialog || !dialog.contains(active))) { e.preventDefault(); tail.focus(); }
      else if (!e.shiftKey && (active === tail || !dialog.contains(active))) { e.preventDefault(); head.focus(); }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      if (opener?.isConnected && typeof opener.focus === 'function') opener.focus({ preventScroll: true });
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const maxWidthClass = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '4xl': 'max-w-4xl',
  }[maxWidth];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-slate-900/60 p-2 backdrop-blur-xs transition-opacity duration-200 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        ref={dialogRef}
        tabIndex={-1}
        className={`relative w-full outline-hidden ${maxWidthClass} bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden flex min-h-0 flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)]`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-2 px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-100 bg-slate-50/50">
          <div className="min-w-0 pr-1">
            <h2 id={titleId} className="text-lg font-semibold text-slate-900 leading-tight break-words">{title}</h2>
            {subtitle && <p id={subtitleId} className="text-xs text-slate-600 mt-0.5 break-words">{subtitle}</p>}
          </div>
          <button
            type="button"
            aria-label={vi.common.close}
            onClick={onClose}
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:min-h-9 lg:min-w-9 lg:p-1.5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-pb-24 p-4 sm:p-6">
          {error && <p role="alert" className="mb-4 break-words rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          {children}
        </div>
      </div>
    </div>
  );
};
