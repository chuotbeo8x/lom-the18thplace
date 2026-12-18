import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Badge } from '../components/common/Badge';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { useMutation } from '../hooks/useMutation';
import { localizeAppError } from '../services/errorLocalization';
import { vi as locale } from '../locales/vi';

const textOf = (node: any): string => (typeof node === 'string' ? node : (node?.children ?? []).map(textOf).join(''));

describe('errorLocalization', () => {
  it('keeps Vietnamese messages and never shows an unknown English one', () => {
    expect(localizeAppError(new Error('Checklist chưa hoàn tất.'))).toBe('Checklist chưa hoàn tất.');
    expect(localizeAppError(new Error('Access revoked'))).toBe(locale.messages.operationFailed);
    expect(localizeAppError(new Error('phase1 query failed'))).toBe(locale.messages.operationFailed);
  });

  it('translates Postgres, RLS, network, and domain English errors to Vietnamese', () => {
    expect(localizeAppError(new Error('Failed to fetch'))).toBe(locale.messages.networkError);
    expect(localizeAppError(new Error('permission denied for table bookings'))).toBe(locale.messages.permissionDenied);
    expect(localizeAppError(new Error('insufficient stock balance'))).toBe(locale.messages.insufficientStock);
    expect(localizeAppError(new Error('space_reservations_excl overlap'))).toBe(locale.messages.bookingConflict);
    expect(localizeAppError(new Error('PGRST116: column "x" missing'))).toBe(locale.messages.operationFailed);
  });
});

describe('UI primitives & Badge variants', () => {
  const originals = {
    window: (globalThis as any).window,
    document: (globalThis as any).document,
    act: (globalThis as any).IS_REACT_ACT_ENVIRONMENT,
  };

  beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    (globalThis as any).window = Object.assign(new EventTarget(), {});
    (globalThis as any).document = Object.assign(new EventTarget(), { body: { style: { overflow: '' } } });
  });

  afterAll(() => {
    for (const [key, value] of [
      ['window', originals.window],
      ['document', originals.document],
      ['IS_REACT_ACT_ENVIRONMENT', originals.act],
    ] as const) {
      if (value === undefined) delete (globalThis as any)[key];
      else (globalThis as any)[key] = value;
    }
  });

  it('renders semantic styles for asset, staff, booking, and stock movement badges', async () => {
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <div>
          <Badge status="good" />
          <Badge status="damaged" />
          <Badge status="stock_in" />
          <Badge status="stock_out" />
          <Badge status="no_show" />
        </div>,
      );
    });
    const badges = tree.root.findAllByType('span');
    expect(badges.some((b) => b.props.className.includes('bg-emerald-50'))).toBe(true);
    expect(badges.some((b) => b.props.className.includes('bg-rose-50'))).toBe(true);
    expect(badges.some((b) => b.props.className.includes('bg-indigo-50'))).toBe(true);
    await act(async () => tree.unmount());
  });

  it('renders EmptyState primary action when unfiltered and clearFilters when filtered', async () => {
    const onAction = vi.fn();
    const onClear = vi.fn();
    let tree!: ReactTestRenderer;

    await act(async () => {
      tree = create(<EmptyState title="Trống" actionLabel="Tạo mới" onAction={onAction} />);
    });
    const addBtn = tree.root.findAllByType('button').find((b) => textOf(b).includes('Tạo mới'));
    expect(addBtn).toBeDefined();
    await act(async () => addBtn!.props.onClick());
    expect(onAction).toHaveBeenCalledTimes(1);

    await act(async () => {
      tree.update(<EmptyState title="Không tìm thấy" isFiltered onClearFilters={onClear} actionLabel="Tạo mới" onAction={onAction} />);
    });
    const clearBtn = tree.root.findAllByType('button').find((b) => textOf(b).includes(locale.empty.clearFilters));
    expect(clearBtn).toBeDefined();
    expect(tree.root.findAllByType('button').some((b) => textOf(b).includes('Tạo mới'))).toBe(false);
    await act(async () => clearBtn!.props.onClick());
    expect(onClear).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('renders ConfirmDialog with tone styling and error announcement', async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <ConfirmDialog
          isOpen
          onClose={onClose}
          onConfirm={onConfirm}
          title="Xác nhận hủy"
          message="Bạn chắc chắn?"
          tone="danger"
          error="Lỗi xác nhận"
        />,
      );
    });
    expect(textOf(tree.root)).toContain('Xác nhận hủy');
    expect(textOf(tree.root)).toContain('Lỗi xác nhận');
    const confirmBtn = tree.root.findAllByType('button').find((b) => textOf(b).includes(locale.common.confirm));
    expect(confirmBtn?.props.className).toContain('bg-rose-700');
    await act(async () => confirmBtn!.props.onClick());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });

  it('clears mutation errors when clearError is called', async () => {
    let api!: ReturnType<typeof useMutation>;
    function Harness() {
      api = useMutation();
      return null;
    }
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<Harness />);
    });
    await act(async () => {
      const ok = await api.runMutation(async () => {
        throw new Error('Failed to fetch');
      });
      expect(ok).toBe(false);
    });
    expect(api.mutationError).toBe(locale.messages.networkError);
    await act(async () => {
      api.clearError();
    });
    expect(api.mutationError).toBeUndefined();
    await act(async () => tree.unmount());
  });
});
