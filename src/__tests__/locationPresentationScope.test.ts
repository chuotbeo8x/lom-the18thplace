import { describe, expect, it } from 'vitest';
import { getLocationPresentationScope } from '../services/locationPresentationScope';
import type { PersonRole } from '../types';

const user = (roles: PersonRole[]) => ({ roles });
const locations = (...ids: string[]) => ids.map((id) => ({ id }));

describe('Phase 1 location presentation scope', () => {
  it('keeps Owner/Admin in organization scope even when the organization has no Locations yet', () => {
    expect(getLocationPresentationScope(user(['owner']), [])).toBe('organization');
    expect(getLocationPresentationScope(user(['admin']), [])).toBe('organization');
  });

  it('uses the backend-visible Location snapshot for restricted staff', () => {
    expect(getLocationPresentationScope(user(['security']), locations('loc-a'))).toBe('assigned');
    expect(getLocationPresentationScope(user(['housekeeping']), locations('loc-a', 'loc-b'))).toBe('assigned');
  });

  it('distinguishes an active restricted membership with no authorized Location from legitimate empty operational data', () => {
    expect(getLocationPresentationScope(user(['security']), [])).toBe('none');
  });
});
