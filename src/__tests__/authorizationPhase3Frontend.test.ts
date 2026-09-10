import { describe, expect, it } from 'vitest';
import type { Person, PersonRole } from '../types';
import {
  canCreateLocation,
  canUpdateLocationAtLocation,
  canManageInventoryCatalog,
  canManageStockLocationsAtLocation,
  canConfigureInventoryAtLocation,
  canRecordStockMovementType,
  hasCapability,
} from '../services/permissionService';

const person = (roles: PersonRole[], assignedLocationIds = ['loc-a']) => ({
  id: `person-${roles.join('-')}`,
  organizationId: 'org-a',
  name: 'Phase 3 user',
  email: 'phase3@example.test',
  phone: '',
  roles,
  assignedLocationIds,
  active: true,
  createdAt: '2026-09-11T00:00:00.000Z',
  updatedAt: '2026-09-11T00:00:00.000Z',
}) as unknown as Person;

describe('Authorization Phase 3 frontend projections', () => {
  it('keeps Organization inventory catalog administration Owner/Admin-only', () => {
    expect(canManageInventoryCatalog(person(['owner']))).toBe(true);
    expect(canManageInventoryCatalog(person(['admin']))).toBe(true);
    expect(canManageInventoryCatalog(person(['location_manager']))).toBe(false);
    expect(hasCapability(person(['location_manager']), 'manageInventoryItems')).toBe(false);
    expect(hasCapability(person(['location_manager']), 'manageSettings')).toBe(false);
  });

  it('limits Location Manager structural actions to assigned Locations', () => {
    const manager = person(['location_manager']);
    expect(canCreateLocation(manager)).toBe(false);
    expect(canUpdateLocationAtLocation(manager, 'loc-a')).toBe(true);
    expect(canUpdateLocationAtLocation(manager, 'loc-b')).toBe(false);
    expect(canManageStockLocationsAtLocation(manager, 'loc-a')).toBe(true);
    expect(canManageStockLocationsAtLocation(manager, 'loc-b')).toBe(false);
    expect(canConfigureInventoryAtLocation(manager, 'loc-a')).toBe(true);
    expect(canConfigureInventoryAtLocation(manager, 'loc-b')).toBe(false);
  });

  it.each(['reception', 'housekeeping', 'maintenance'] as PersonRole[])(
    'advertises only ordinary consumption to %s',
    (role) => {
      const user = person([role]);
      expect(canRecordStockMovementType(user, 'loc-a', 'consumption')).toBe(true);
      for (const type of ['stock_in','stock_out','transfer','adjustment_in','adjustment_out','damaged','lost'] as const) {
        expect(canRecordStockMovementType(user, 'loc-a', type)).toBe(false);
      }
      expect(canRecordStockMovementType(user, 'loc-b', 'consumption')).toBe(false);
    }
  );

  it.each(['security', 'accountant', 'collaborator'] as PersonRole[])(
    'does not advertise stock mutation to %s',
    (role) => {
      const user = person([role]);
      expect(canRecordStockMovementType(user, 'loc-a', 'consumption')).toBe(false);
      expect(canRecordStockMovementType(user, 'loc-a', 'adjustment_in')).toBe(false);
    }
  );

  it('keeps multi-role capabilities additive without expanding Location scope', () => {
    const managerAccountant = person(['location_manager', 'accountant']);
    expect(canRecordStockMovementType(managerAccountant, 'loc-a', 'adjustment_in')).toBe(true);
    expect(canRecordStockMovementType(managerAccountant, 'loc-b', 'adjustment_in')).toBe(false);
    expect(canManageInventoryCatalog(managerAccountant)).toBe(false);

    const receptionAccountant = person(['reception', 'accountant']);
    expect(canRecordStockMovementType(receptionAccountant, 'loc-a', 'consumption')).toBe(true);
    expect(canRecordStockMovementType(receptionAccountant, 'loc-a', 'stock_in')).toBe(false);
    expect(canRecordStockMovementType(receptionAccountant, 'loc-b', 'consumption')).toBe(false);
  });
});
