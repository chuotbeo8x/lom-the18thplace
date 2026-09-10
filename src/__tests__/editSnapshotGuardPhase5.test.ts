import { describe, expect, it } from 'vitest';
import { assertEditSnapshotCurrent } from '../services/editSnapshotGuard';

const opened = { id: 'entity-a', updatedAt: '2026-09-10T01:00:00.000Z' };

describe('Phase 5 edit snapshot guard', () => {
  it('allows save when the provider still exposes the exact opened version', () => {
    expect(assertEditSnapshotCurrent(opened, { ...opened }, 'Bản ghi')).toEqual(opened);
  });

  it('rejects save after the provider exposes a newer canonical version', () => {
    expect(() => assertEditSnapshotCurrent(
      opened,
      { ...opened, updatedAt: '2026-09-10T02:00:00.000Z' },
      'Bản ghi'
    )).toThrow('đã thay đổi');
  });

  it('rejects save when the record is no longer present in the current authorized provider snapshot', () => {
    expect(() => assertEditSnapshotCurrent(opened, undefined, 'Bản ghi')).toThrow('không còn khả dụng');
  });
});
