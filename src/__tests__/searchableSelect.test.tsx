import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi as vitest } from 'vitest';
import { SearchableSelect, normalizeSearchText, type SearchableSelectOption } from '../components/common/SearchableSelect';

const OPTIONS: SearchableSelectOption[] = [
  { value: 'loc-mhs', label: 'Mai Hoàng Sơn (MHS-Villa)', keywords: 'MHS' },
  { value: 'loc-sg', label: 'Đảo Ngọc Phú Quốc (PQ-01)', keywords: 'PQ-01' },
  { value: 'loc-hn', label: 'Hà Nội Cổ (HN-OLD)', keywords: 'HN-OLD' },
  { value: 'loc-locked', label: 'Khu vực bảo trì (MAINT)', disabled: true },
];

function collectComponentFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return collectComponentFiles(full);
    return full.endsWith('.tsx') ? [full] : [];
  });
}

const textOf = (node: ReactTestInstance | string): string =>
  typeof node === 'string'
    ? node
    : node.children.map((child) => textOf(child as ReactTestInstance | string)).join(' ');

describe('SearchableSelect component and native select elimination', () => {
  const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    (globalThis as any).window = new EventTarget();
    (globalThis as any).document = new EventTarget() as any;
    (globalThis as any).document.body = { style: { overflow: '' } };
  });

  afterEach(() => {
    if (originalWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = originalWindow;
    if (originalDocument === undefined) delete (globalThis as any).document;
    else (globalThis as any).document = originalDocument;
    if (originalAct === undefined) delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    else (globalThis as any).IS_REACT_ACT_ENVIRONMENT = originalAct;
  });

  it('replaces every native <select> under src/components', () => {
    const componentsDir = join(__dirname, '..', 'components');
    const offenders: string[] = [];
    for (const file of collectComponentFiles(componentsDir)) {
      const content = readFileSync(file, 'utf8');
      if (/<select[\s>]/i.test(content)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('normalizes Vietnamese accents and d/Đ for search', () => {
    expect(normalizeSearchText('Đảo Ngọc Phú Quốc (MHS)')).toBe('dao ngoc phu quoc (mhs)');
    expect(normalizeSearchText('  Mai   Hoàng Sơn  ')).toBe('mai   hoang son');
  });

  it('renders accessible combobox attributes and filters options accent-insensitively', async () => {
    const onChange = vitest.fn();
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <SearchableSelect
          id="test-select"
          aria-label="Chọn cơ sở"
          value="loc-mhs"
          onChange={onChange}
          options={OPTIONS}
        />,
      );
    });

    const trigger = tree.root.findByProps({ role: 'combobox' });
    expect(trigger.props['aria-expanded']).toBe(false);
    expect(trigger.props['aria-haspopup']).toBe('listbox');
    expect(trigger.props['aria-controls']).toBeUndefined();
    expect(textOf(trigger)).toContain('Mai Hoàng Sơn (MHS-Villa)');

    // Open dropdown
    await act(async () => {
      trigger.props.onClick();
    });
    const openTrigger = tree.root.findByProps({ role: 'combobox' });
    expect(openTrigger.props['aria-expanded']).toBe(true);
    const listbox = tree.root.findByProps({ role: 'listbox' });
    expect(openTrigger.props['aria-controls']).toBe(listbox.props.id);
    expect(tree.root.findAllByProps({ role: 'option' })).toHaveLength(4);

    // Search without Vietnamese diacritics (multi-token)
    const searchInput = tree.root.findByType('input');
    await act(async () => {
      searchInput.props.onChange({ target: { value: 'dao ngoc pq' } });
    });
    const filtered = tree.root.findAllByProps({ role: 'option' });
    expect(filtered).toHaveLength(1);
    expect(textOf(filtered[0])).toContain('Đảo Ngọc Phú Quốc');

    // Empty state keeps listbox id present for aria-controls and shows status message
    await act(async () => {
      searchInput.props.onChange({ target: { value: 'khong ton tai xyz' } });
    });
    expect(tree.root.findAllByProps({ role: 'option' })).toHaveLength(0);
    expect(tree.root.findByProps({ role: 'listbox' }).props.id).toBe(openTrigger.props['aria-controls']);
    expect(textOf(tree.root.findByProps({ role: 'status' }))).toContain('Không tìm thấy lựa chọn phù hợp');

    // Clear button restores options
    const clearBtn = tree.root.findByProps({ 'aria-label': 'Xóa từ khóa tìm kiếm' });
    await act(async () => {
      clearBtn.props.onClick();
    });
    expect(tree.root.findAllByProps({ role: 'option' })).toHaveLength(4);

    // Clicking disabled option does NOT call onChange or close menu
    const lockedOption = tree.root.findAllByProps({ role: 'option' })[3];
    expect(lockedOption.props['aria-disabled']).toBe(true);
    await act(async () => {
      lockedOption.props.onClick();
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(tree.root.findByProps({ role: 'combobox' }).props['aria-expanded']).toBe(true);

    // Clicking enabled option selects and closes
    const hnOption = tree.root.findAllByProps({ role: 'option' })[2];
    await act(async () => {
      hnOption.props.onClick();
    });
    expect(onChange).toHaveBeenCalledWith('loc-hn');
    expect(tree.root.findByProps({ role: 'combobox' }).props['aria-expanded']).toBe(false);

    await act(async () => tree.unmount());
  });

  it('supports keyboard navigation and stops Escape propagation via capture-phase listener', async () => {
    const onChange = vitest.fn();

    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <SearchableSelect
          aria-label="Test keyboard"
          value=""
          onChange={onChange}
          options={OPTIONS}
        />,
      );
    });

    const trigger = tree.root.findByProps({ role: 'combobox' });
    // ArrowDown opens menu
    await act(async () => {
      trigger.props.onKeyDown({ key: 'ArrowDown', preventDefault: () => {} });
    });
    expect(tree.root.findByProps({ role: 'combobox' }).props['aria-expanded']).toBe(true);

    // ArrowDown moves highlight to index 1 (Đảo Ngọc Phú Quốc), Enter selects it
    const searchInput = tree.root.findByType('input');
    await act(async () => {
      searchInput.props.onKeyDown({ key: 'ArrowDown', preventDefault: () => {} });
    });
    await act(async () => {
      searchInput.props.onKeyDown({ key: 'Enter', preventDefault: () => {} });
    });
    expect(onChange).toHaveBeenCalledWith('loc-sg');
    expect(tree.root.findByProps({ role: 'combobox' }).props['aria-expanded']).toBe(false);

    // Reopen and press Escape -> SearchableSelect closes and stops event propagation cleanly
    await act(async () => {
      tree.root.findByProps({ role: 'combobox' }).props.onClick();
    });
    expect(tree.root.findByProps({ role: 'combobox' }).props['aria-expanded']).toBe(true);

    const escapeEvent = new Event('keydown', { cancelable: true, bubbles: true }) as any;
    escapeEvent.key = 'Escape';
    const stopPropagation = vitest.spyOn(escapeEvent, 'stopPropagation');
    const stopImmediatePropagation = vitest.spyOn(escapeEvent, 'stopImmediatePropagation');
    await act(async () => {
      window.dispatchEvent(escapeEvent);
    });
    expect(tree.root.findByProps({ role: 'combobox' }).props['aria-expanded']).toBe(false);
    expect(escapeEvent.defaultPrevented).toBe(true);
    expect(stopPropagation).toHaveBeenCalled();
    expect(stopImmediatePropagation).toHaveBeenCalledTimes(1);

    await act(async () => tree.unmount());
  });

  it('prevents opening when disabled', async () => {
    const onChange = vitest.fn();
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <SearchableSelect
          aria-label="Disabled select"
          value="loc-mhs"
          disabled
          onChange={onChange}
          options={OPTIONS}
        />,
      );
    });

    const trigger = tree.root.findByProps({ role: 'combobox' });
    expect(trigger.props.disabled).toBe(true);
    await act(async () => {
      trigger.props.onClick();
    });
    expect(tree.root.findByProps({ role: 'combobox' }).props['aria-expanded']).toBe(false);
    expect(onChange).not.toHaveBeenCalled();

    await act(async () => tree.unmount());
  });
});
