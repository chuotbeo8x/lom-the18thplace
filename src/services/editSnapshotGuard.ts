import { vi } from '../locales/vi';

export interface VersionedEditSnapshot {
  id: string;
  updatedAt: string;
}

export function assertEditSnapshotCurrent<T extends VersionedEditSnapshot>(
  opened: T,
  current: T | undefined,
  entityLabel: string
): T {
  if (!current) {
    throw new Error(vi.messages.unavailableRecord(entityLabel));
  }
  if (opened.updatedAt !== current.updatedAt) {
    throw new Error(vi.messages.staleEditConflict(entityLabel));
  }
  return current;
}
