import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { vi } from '../../locales/vi';

export interface SearchableSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  keywords?: string;
}

export interface SearchableSelectProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchableSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  required?: boolean;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  className?: string;
}

export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
}

interface PopoverPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxListHeight: number;
}

function sanitizeBorderClasses(rawClassName: string): {
  cleaned: string;
  isBorderless: boolean;
} {
  const tokens = rawClassName.split(/\s+/).filter(Boolean);
  const isBorderless = tokens.includes('border-transparent');
  const filtered = isBorderless
    ? tokens
    : tokens.filter(
        (token) =>
          token !== 'border-slate-200' &&
          token !== 'border-slate-300' &&
          !token.startsWith('focus:border-') &&
          !token.startsWith('focus-visible:border-'),
      );
  return { cleaned: filtered.join(' '), isBorderless };
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  id,
  name,
  value,
  onChange,
  options,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  disabled = false,
  required = false,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  className,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [position, setPosition] = useState<PopoverPosition>({
    top: 0,
    left: 8,
    width: 240,
    maxListHeight: 240,
  });

  const listboxId = useId();
  const baseOptionId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    const normalizedQuery = normalizeSearchText(query);
    if (!normalizedQuery) return options;
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
    return options.filter((opt) => {
      const haystack = normalizeSearchText(`${opt.label} ${opt.keywords ?? ''}`);
      return tokens.every((token) => haystack.includes(token));
    });
  }, [options, query]);

  const firstEnabledIndex = useCallback(
    (list: SearchableSelectOption[]) => list.findIndex((opt) => !opt.disabled),
    [],
  );

  const findNextEnabledIndex = useCallback(
    (list: SearchableSelectOption[], fromIndex: number, delta: 1 | -1) => {
      if (list.length === 0) return -1;
      for (let step = 1; step <= list.length; step++) {
        const candidate = (fromIndex + step * delta + list.length) % list.length;
        if (!list[candidate]?.disabled) return candidate;
      }
      return -1;
    },
    [],
  );

  const closeMenu = useCallback((restoreFocus = false) => {
    setIsOpen(false);
    setQuery('');
    setActiveIndex(-1);
    if (restoreFocus && typeof triggerRef.current?.focus === 'function') {
      triggerRef.current.focus({ preventScroll: true });
    }
  }, []);

  const updatePosition = useCallback(() => {
    if (typeof window === 'undefined' || !triggerRef.current) return;
    if (typeof triggerRef.current.getBoundingClientRect !== 'function') return;
    const rect = triggerRef.current.getBoundingClientRect();
    const vw = window.innerWidth || 360;
    const vh = window.innerHeight || 640;

    // Close automatically only if the trigger scrolled completely out of view.
    if (rect.bottom < 0 || rect.top > vh) {
      setIsOpen(false);
      return;
    }

    const margin = 8;
    const desiredWidth = Math.min(Math.max(rect.width, 220), Math.max(160, vw - margin * 2));
    const clampedLeft = Math.max(margin, Math.min(rect.left, vw - desiredWidth - margin));

    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
    const available = Math.max(140, openUpward ? spaceAbove : spaceBelow);
    const maxListHeight = Math.min(260, Math.max(100, available - 68));

    if (openUpward) {
      setPosition({
        bottom: vh - rect.top + 4,
        left: clampedLeft,
        width: desiredWidth,
        maxListHeight,
      });
    } else {
      setPosition({
        top: rect.bottom + 4,
        left: clampedLeft,
        width: desiredWidth,
        maxListHeight,
      });
    }
  }, []);

  const openMenu = useCallback(() => {
    if (disabled) return;
    setQuery('');
    const selectedIdx = options.findIndex((opt) => opt.value === value && !opt.disabled);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : firstEnabledIndex(options));
    setIsOpen(true);
  }, [disabled, firstEnabledIndex, options, value]);

  const handleSelect = useCallback(
    (option: SearchableSelectOption) => {
      if (option.disabled) return;
      onChange(option.value);
      closeMenu(true);
    },
    [closeMenu, onChange],
  );

  // Sync highlighted option when filtered list changes
  useEffect(() => {
    if (!isOpen) return;
    const selectedIdx = filteredOptions.findIndex((opt) => opt.value === value && !opt.disabled);
    if (selectedIdx >= 0) {
      setActiveIndex(selectedIdx);
    } else {
      setActiveIndex(firstEnabledIndex(filteredOptions));
    }
  }, [filteredOptions, firstEnabledIndex, isOpen, value]);

  // Reposition popover when opened and on scroll/resize
  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;

    const handleScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (popoverRef.current && target && popoverRef.current.contains(target)) {
        return;
      }
      updatePosition();
    };
    const handleResize = () => updatePosition();

    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleScroll, { capture: true });
    const vv = window.visualViewport;
    vv?.addEventListener('resize', handleResize);
    vv?.addEventListener('scroll', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleScroll, { capture: true });
      vv?.removeEventListener('resize', handleResize);
      vv?.removeEventListener('scroll', handleResize);
    };
  }, [isOpen, updatePosition]);

  // Auto-focus search field on fine-pointer desktop devices
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const isFinePointer =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;
    if (isFinePointer && typeof searchInputRef.current?.focus === 'function') {
      searchInputRef.current.focus({ preventScroll: true });
    }
  }, [isOpen]);

  // Outside click and capture-phase Escape / Tab handling (cooperates with Modal focus trap)
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: Event) => {
      const target = event.target as Node | null;
      if (
        target &&
        (triggerRef.current?.contains?.(target) || popoverRef.current?.contains?.(target))
      ) {
        return;
      }
      closeMenu(false);
    };

    const handleCaptureKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === 'function') {
          event.stopImmediatePropagation();
        }
        closeMenu(true);
        return;
      }
      if (event.key === 'Tab') {
        if (
          typeof document !== 'undefined' &&
          popoverRef.current?.contains?.(document.activeElement)
        ) {
          triggerRef.current?.focus?.({ preventScroll: true });
        }
        closeMenu(false);
      }
    };

    if (typeof document?.addEventListener === 'function') {
      document.addEventListener('pointerdown', handlePointerDown, { capture: true });
    }
    if (typeof window?.addEventListener === 'function') {
      window.addEventListener('keydown', handleCaptureKeyDown, { capture: true });
    }
    return () => {
      if (typeof document?.removeEventListener === 'function') {
        document.removeEventListener('pointerdown', handlePointerDown, { capture: true });
      }
      if (typeof window?.removeEventListener === 'function') {
        window.removeEventListener('keydown', handleCaptureKeyDown, { capture: true });
      }
    };
  }, [closeMenu, isOpen]);

  // Scroll highlighted option into view during keyboard navigation
  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    const node = optionRefs.current[activeIndex];
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, isOpen]);

  const handleNavigationKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (disabled) return;
    if (!isOpen) {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault();
        setActiveIndex((prev) => findNextEnabledIndex(filteredOptions, prev, 1));
        break;
      }
      case 'ArrowUp': {
        event.preventDefault();
        setActiveIndex((prev) =>
          findNextEnabledIndex(
            filteredOptions,
            prev < 0 ? filteredOptions.length : prev,
            -1,
          ),
        );
        break;
      }
      case 'Home': {
        event.preventDefault();
        setActiveIndex(firstEnabledIndex(filteredOptions));
        break;
      }
      case 'End': {
        event.preventDefault();
        const revIdx = [...filteredOptions].reverse().findIndex((opt) => !opt.disabled);
        setActiveIndex(revIdx >= 0 ? filteredOptions.length - 1 - revIdx : -1);
        break;
      }
      case 'Enter': {
        if (activeIndex >= 0 && filteredOptions[activeIndex]) {
          event.preventDefault();
          handleSelect(filteredOptions[activeIndex]);
        }
        break;
      }
      default:
        break;
    }
  };

  const defaultBaseClasses =
    'min-h-11 lg:min-h-10 w-full rounded-lg border bg-white px-3 py-2 text-base sm:text-sm text-slate-900';
  const rawClasses = className ? className : defaultBaseClasses;
  const { cleaned: cleanedCallerClasses, isBorderless } = sanitizeBorderClasses(rawClasses);

  const hasExplicitMinHeight = /\bmin-h-/.test(cleanedCallerClasses);
  const hasExplicitBg = /\bbg-/.test(cleanedCallerClasses);
  const hasExplicitTextColor =
    /\btext-(?:slate|gray|zinc|neutral|stone|red|rose|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|white|black|inherit)\b/.test(
      cleanedCallerClasses,
    );
  const borderClass = isBorderless
    ? ''
    : isOpen
      ? 'border-indigo-600 ring-2 ring-indigo-500/20'
      : 'border-[#7c8ba1] hover:border-slate-700';

  const triggerClassName = [
    'inline-flex min-w-0 items-center justify-between gap-2 text-left transition-colors cursor-pointer',
    !hasExplicitMinHeight ? 'min-h-11' : '',
    !hasExplicitBg ? 'bg-white' : '',
    !hasExplicitTextColor ? 'text-slate-900' : '',
    cleanedCallerClasses,
    borderClass,
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600',
    'disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600 disabled:opacity-75',
  ]
    .filter(Boolean)
    .join(' ');

  const activeOptionId =
    isOpen && activeIndex >= 0 && filteredOptions[activeIndex]
      ? `${baseOptionId}-opt-${activeIndex}`
      : undefined;

  const effectivePlaceholder = placeholder ?? vi.common.selectPlaceholder;
  const effectiveSearchPlaceholder = searchPlaceholder ?? vi.common.searchSelectPlaceholder;
  const effectiveEmptyMessage = emptyMessage ?? vi.common.noMatchingOptions;
  const displayLabel = selectedOption ? selectedOption.label : effectivePlaceholder;

  const popoverNode = isOpen ? (
    <div
      ref={popoverRef}
      style={{
        position: 'fixed',
        top: position.top,
        bottom: position.bottom,
        left: position.left,
        width: position.width,
        zIndex: 70,
      }}
      className="flex flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-xl"
    >
      <div className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-2.5 py-2 focus-within:bg-white focus-within:ring-2 focus-within:ring-inset focus-within:ring-indigo-500">
        <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-500" />
        <input
          ref={searchInputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleNavigationKeyDown}
          placeholder={effectiveSearchPlaceholder}
          aria-label={effectiveSearchPlaceholder}
          className="min-h-11 lg:min-h-9 min-w-0 flex-1 border-transparent bg-transparent px-1 py-1 text-base sm:text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus-visible:outline-none"
        />
        {query && (
          <button
            type="button"
            aria-label={vi.common.clearSearch}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQuery('');
              searchInputRef.current?.focus?.({ preventScroll: true });
            }}
            className="inline-flex min-h-11 min-w-11 lg:min-h-8 lg:min-w-8 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        )}
      </div>

      {filteredOptions.length > 0 ? (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel ?? effectivePlaceholder}
          style={{ maxHeight: position.maxListHeight }}
          className="overflow-y-auto overscroll-contain p-1"
        >
          {filteredOptions.map((option, idx) => {
            const isSelected = option.value === value;
            const isActive = idx === activeIndex;
            const optionId = `${baseOptionId}-opt-${idx}`;
            return (
              <div
                key={`${option.value}-${idx}`}
                id={optionId}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                role="option"
                aria-selected={isSelected}
                aria-disabled={option.disabled || undefined}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => {
                  if (!option.disabled) setActiveIndex(idx);
                }}
                onClick={() => handleSelect(option)}
                className={`flex min-h-11 lg:min-h-10 items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
                  option.disabled
                    ? 'cursor-not-allowed text-slate-500 opacity-50'
                    : isSelected
                      ? 'cursor-pointer bg-indigo-50 font-semibold text-indigo-800'
                      : isActive
                        ? 'cursor-pointer bg-indigo-100/70 text-slate-900'
                        : 'cursor-pointer text-slate-800 hover:bg-slate-100'
                }`}
              >
                <span className="min-w-0 flex-1 break-words leading-snug">
                  {option.label}
                </span>
                {isSelected && (
                  <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-indigo-700" />
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <div id={listboxId} role="listbox" aria-label={ariaLabel ?? effectivePlaceholder} className="sr-only" />
          <div role="status" className="px-3 py-5 text-center text-sm text-slate-600">
            {effectiveEmptyMessage}
          </div>
        </>
      )}
    </div>
  ) : null;

  const canPortal =
    typeof document !== 'undefined' &&
    Boolean(document.body) &&
    typeof document.body.appendChild === 'function';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        name={name}
        role="combobox"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={isOpen ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        aria-required={required || undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        data-value={value}
        disabled={disabled}
        onClick={() => {
          if (isOpen) {
            closeMenu(false);
          } else {
            openMenu();
          }
        }}
        onKeyDown={handleNavigationKeyDown}
        className={triggerClassName}
      >
        <span
          className={`min-w-0 flex-1 truncate ${
            selectedOption ? 'text-inherit' : 'text-slate-500'
          }`}
        >
          {displayLabel}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-indigo-700' : 'text-slate-600'
          }`}
        />
      </button>
      {popoverNode && canPortal ? createPortal(popoverNode, document.body) : popoverNode}
    </>
  );
};
