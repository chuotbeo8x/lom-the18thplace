import type { Asset, MaintenanceIssue, Space } from '../types';
import { vi } from '../locales/vi';

/**
 * Short, human-readable reference for a record whose id is a UUID: the last six
 * hex characters, upper-cased (e.g. "3F9A1C"). For display and search only; the
 * full id stays the identity everywhere else.
 */
export function shortCode(id: string): string {
  return id.replace(/-/g, '').slice(-6).toUpperCase();
}

/** True when a free-text query matches the record's full id or its short code. */
export function matchesRecordCode(id: string, query: string): boolean {
  const q = query.trim().toLowerCase().replace(/^#/, '');
  if (!q) return false;
  return id.toLowerCase().includes(q) || shortCode(id).toLowerCase().includes(q);
}

/** Title for a maintenance issue: where it is (space, else asset), never its id. */
export function maintenanceIssueTitle(
  issue: Pick<MaintenanceIssue, 'spaceId' | 'assetId'>,
  spaces: Pick<Space, 'id' | 'name'>[],
  assets: Pick<Asset, 'id' | 'name'>[],
): string {
  const space = issue.spaceId ? spaces.find((s) => s.id === issue.spaceId) : undefined;
  if (space) return space.name;
  const asset = issue.assetId ? assets.find((a) => a.id === issue.assetId) : undefined;
  if (asset) return asset.name;
  return vi.generalArea;
}
