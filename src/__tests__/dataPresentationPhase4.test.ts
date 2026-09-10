import { describe, expect, it } from 'vitest';
import {
  formatStockLocationQuantitySummary,
  getActiveInventoryCategories,
  getActiveInventoryItems,
} from '../services/inventoryAggregatePresentation';
import {
  getOperationalCalendarDate,
  maintenanceIssueCoversCalendarDate,
  toCalendarDateKey,
} from '../services/operationalPresentation';
import type {
  InventoryCategory,
  InventoryItem,
  MaintenanceIssue,
  StockBalance,
} from '../types';

const inventoryItem = (
  id: string,
  baseUnit: string,
  active = true,
  categoryId = 'cat-active'
): InventoryItem => ({
  id,
  organizationId: 'org-1',
  categoryId,
  name: id,
  code: id.toUpperCase(),
  baseUnit,
  minimumStock: 1,
  active,
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
});

const balance = (inventoryItemId: string, quantity: number): StockBalance => ({
  id: `${inventoryItemId}-stock-a`,
  organizationId: 'org-1',
  locationId: 'loc-a',
  inventoryItemId,
  stockLocationId: 'stock-a',
  quantity,
  updatedAt: '2026-09-10T00:00:00.000Z',
});

describe('Phase 4 aggregate presentation integrity', () => {
  it('keeps inactive Inventory catalog rows out of active operational aggregate inputs', () => {
    const items = [
      inventoryItem('active-item', 'chai', true),
      inventoryItem('inactive-item', 'chai', false),
    ];
    const categories: InventoryCategory[] = [
      {
        id: 'cat-active', organizationId: 'org-1', name: 'Active', active: true,
        createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-01T00:00:00.000Z',
      },
      {
        id: 'cat-inactive', organizationId: 'org-1', name: 'Inactive', active: false,
        createdAt: '2026-09-01T00:00:00.000Z', updatedAt: '2026-09-01T00:00:00.000Z',
      },
    ];

    expect(getActiveInventoryItems(items).map((item) => item.id)).toEqual(['active-item']);
    expect(getActiveInventoryCategories(categories).map((category) => category.id)).toEqual(['cat-active']);
    expect(items).toHaveLength(2);
    expect(categories).toHaveLength(2);
  });

  it('groups stock-location quantities by canonical item unit instead of adding incompatible units', () => {
    const items = [
      inventoryItem('water', 'chai'),
      inventoryItem('shampoo', 'chai'),
      inventoryItem('paper', 'cuộn'),
      inventoryItem('soap', 'cái'),
    ];
    const balances = [
      balance('water', 5),
      balance('shampoo', 7),
      balance('paper', 3),
      balance('soap', 0),
    ];

    const summary = formatStockLocationQuantitySummary(balances, items);
    expect(summary).toContain('12 chai');
    expect(summary).toContain('3 cuộn');
    expect(summary).not.toContain('15');
    expect(summary).not.toContain('cái');
  });

  it('materializes the selected Location operational day for Calendar at a UTC date boundary', () => {
    const instant = new Date('2026-09-09T18:30:00.000Z');
    const calendarDate = getOperationalCalendarDate(instant, 'Asia/Ho_Chi_Minh');

    expect(toCalendarDateKey(calendarDate)).toBe('2026-09-10');
  });

  it('does not project an open maintenance issue onto Calendar dates before its Location-local reported day', () => {
    const issue: MaintenanceIssue = {
      id: 'issue-1',
      organizationId: 'org-1',
      locationId: 'loc-a',
      spaceId: 'space-a',
      reportedBy: 'person-1',
      severity: 'critical',
      description: 'Máy lạnh hỏng',
      status: 'in_progress',
      reportedAt: '2026-09-09T18:30:00.000Z',
    };

    expect(maintenanceIssueCoversCalendarDate(issue, '2026-09-09', 'Asia/Ho_Chi_Minh')).toBe(false);
    expect(maintenanceIssueCoversCalendarDate(issue, '2026-09-10', 'Asia/Ho_Chi_Minh')).toBe(true);
    expect(maintenanceIssueCoversCalendarDate(issue, '2026-09-11', 'Asia/Ho_Chi_Minh')).toBe(true);
    expect(maintenanceIssueCoversCalendarDate({ ...issue, status: 'resolved' }, '2026-09-11', 'Asia/Ho_Chi_Minh')).toBe(false);
  });
});
