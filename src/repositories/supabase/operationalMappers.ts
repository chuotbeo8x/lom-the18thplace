import type {
  ActivityLog,
  Asset,
  BookingPayment,
  BookingVoucher,
  InventoryCategory,
  InventoryItem,
  LocationInventorySetting,
  MaintenanceIssue,
  SpaceRateRule,
  StockBalance,
  StockLocation,
  StockMovement,
  Task,
} from '../../types';

import { systemTaskDescription, systemTaskTitle } from '../../services/systemTaskText';

type Row = Record<string, any>;

const locationOrg = (row: Row) => {
  const location = Array.isArray(row.locations) ? row.locations[0] : row.locations;
  return row.organization_id ?? location?.organization_id ?? '';
};

export function mapTaskRow(row: Row): Task {
  return {
    id: row.id, organizationId: locationOrg(row), locationId: row.location_id,
    spaceId: row.space_id ?? undefined, bookingId: row.booking_id ?? undefined,
    assetId: row.asset_id ?? undefined, issueId: row.maintenance_issue_id ?? undefined,
    title: systemTaskTitle(row.system_key, row.title),
    description: systemTaskDescription(row.system_key, row.description ?? ''), type: row.type,
    priority: row.priority, assignedTo: row.assigned_to_person_id ?? undefined,
    dueAt: row.due_at, status: row.status, systemKey: row.system_key ?? undefined,
    checklist: [...(row.task_checklist_items ?? [])]
      .sort((a: Row, b: Row) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
      .map((item: Row) => ({ id: item.id, text: item.text, completed: item.completed })),
    completionNote: row.completion_note ?? undefined, completedAt: row.completed_at ?? undefined,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

export function mapAssetRow(row: Row): Asset {
  const asset: Asset = {
    id: row.id, organizationId: locationOrg(row), locationId: row.location_id,
    spaceId: row.space_id ?? undefined, code: row.code, name: row.name, category: row.category,
    description: row.description ?? undefined, condition: row.condition,
    purchaseDate: row.purchase_date ?? undefined, purchasePrice: row.purchase_price == null ? undefined : Number(row.purchase_price),
    warrantyUntil: row.warranty_until ?? undefined, supplier: row.supplier ?? undefined,
    images: row.images ?? [], notes: row.notes ?? undefined, createdAt: row.created_at, updatedAt: row.updated_at,
  };
  return Object.assign(asset, { readAccess: row.read_scope ?? 'full' });
}

export function mapMaintenanceRow(row: Row): MaintenanceIssue {
  const issue: MaintenanceIssue = {
    id: row.id, organizationId: locationOrg(row), locationId: row.location_id,
    spaceId: row.space_id ?? undefined, assetId: row.asset_id ?? undefined,
    reportedBy: row.reported_by_person_id ?? row.reported_by_label ?? '',
    assignedTo: row.assigned_to_person_id ?? undefined, severity: row.severity,
    description: row.description, images: row.images ?? [], status: row.status,
    resolution: row.resolution ?? undefined, cost: row.cost == null ? undefined : Number(row.cost),
    reportedAt: row.reported_at, resolvedAt: row.resolved_at ?? undefined, closedAt: row.closed_at ?? undefined,
    updatedAt: row.updated_at ?? undefined,
  };
  return Object.assign(issue, { readAccess: row.read_scope ?? 'full' });
}

export function mapBookingPaymentRow(row: Row): BookingPayment {
  return {
    id: row.id,
    organizationId: locationOrg(row),
    locationId: row.location_id,
    bookingId: row.booking_id,
    type: row.type,
    amount: Number(row.amount ?? 0),
    currency: String(row.currency ?? 'VND').trim() || 'VND',
    method: row.method,
    referenceNo: row.reference_no ?? undefined,
    note: row.note ?? undefined,
    receivedAt: row.received_at,
    recordedByPersonId: row.recorded_by_person_id ?? undefined,
    recordedByName: row.recorded_by_name ?? '',
    createdAt: row.created_at,
  };
}

export const mapInventoryCategoryRow = (row: Row): InventoryCategory => ({
  id: row.id, organizationId: row.organization_id, name: row.name, description: row.description ?? undefined,
  active: row.active, createdAt: row.created_at, updatedAt: row.updated_at,
});

export const mapInventoryItemRow = (row: Row): InventoryItem => ({
  id: row.id, organizationId: row.organization_id, categoryId: row.category_id, name: row.name, code: row.code,
  description: row.description ?? undefined, baseUnit: row.base_unit, minimumStock: Number(row.minimum_stock ?? 0),
  active: row.active, createdAt: row.created_at, updatedAt: row.updated_at,
});

export function mapStockLocationRow(row: Row): StockLocation {
  return {
    id: row.id, organizationId: locationOrg(row), locationId: row.location_id, name: row.name, code: row.code,
    spaceId: row.space_id ?? undefined, description: row.description ?? undefined, active: row.active,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

export function mapStockBalanceRow(row: Row): StockBalance {
  const stockLocation = Array.isArray(row.stock_locations) ? row.stock_locations[0] : row.stock_locations;
  const location = stockLocation?.locations;
  const org = Array.isArray(location) ? location[0]?.organization_id : location?.organization_id;
  return {
    id: `${row.inventory_item_id}_${row.stock_location_id}`,
    organizationId: org ?? '', locationId: stockLocation?.location_id ?? '', inventoryItemId: row.inventory_item_id,
    stockLocationId: row.stock_location_id, quantity: Number(row.quantity ?? 0), updatedAt: row.updated_at,
  };
}

export function mapStockMovementRow(row: Row): StockMovement {
  const refs: Array<[StockMovement['referenceType'], string | null]> = [
    ['booking', row.booking_id], ['task', row.task_id], ['space', row.space_id], ['issue', row.maintenance_issue_id],
  ];
  const ref = refs.find(([, id]) => id);
  const performer = Array.isArray(row.performed_by_person) ? row.performed_by_person[0] : row.performed_by_person;
  const movement: StockMovement = {
    id: row.id, organizationId: locationOrg(row), locationId: row.location_id, inventoryItemId: row.inventory_item_id,
    type: row.type, fromStockLocationId: row.from_stock_location_id ?? undefined, toStockLocationId: row.to_stock_location_id ?? undefined,
    quantity: Number(row.quantity), unit: row.unit, reason: row.reason ?? undefined, note: row.note ?? undefined,
    referenceType: ref?.[0] ?? 'manual', referenceId: ref?.[1] ?? undefined,
    performedBy: performer?.name ?? row.performed_by_label ?? row.performed_by_person_id ?? '', createdAt: row.created_at,
  };
  return Object.assign(movement, { readAccess: row.read_scope ?? 'full' });
}

export function mapLocationInventorySettingRow(row: Row): LocationInventorySetting {
  const location = Array.isArray(row.locations) ? row.locations[0] : row.locations;
  return {
    id: `${row.location_id}_${row.inventory_item_id}`, organizationId: location?.organization_id ?? '',
    locationId: row.location_id, inventoryItemId: row.inventory_item_id,
    minimumStock: Number(row.minimum_stock ?? 0), active: row.active, updatedAt: row.updated_at,
  };
}

export function mapActivityRow(row: Row): ActivityLog {
  return {
    id: row.id, organizationId: row.organization_id, locationId: row.location_id ?? undefined,
    actorId: row.actor_person_id ?? row.actor_user_id ?? '', actorName: row.actor_name ?? '',
    entityType: row.entity_type, entityId: row.entity_id, action: row.action, description: row.description ?? '',
    previousData: row.previous_data ?? undefined, newData: row.new_data ?? undefined, createdAt: row.created_at,
  };
}

export function mapSpaceRateRuleRow(row: Row): SpaceRateRule {
  return {
    id: row.id,
    organizationId: locationOrg(row),
    locationId: row.location_id,
    spaceId: row.space_id ?? undefined,
    name: row.name ?? '',
    ruleType: row.rule_type,
    startDate: String(row.start_date ?? '').slice(0, 10),
    endDate: String(row.end_date ?? '').slice(0, 10),
    daysOfWeek: Array.isArray(row.days_of_week) ? row.days_of_week.map(Number) : undefined,
    adjustmentType: row.adjustment_type,
    adjustmentValue: Number(row.adjustment_value ?? 0),
    minNights: Number(row.min_nights ?? 1),
    allowPromotion: Boolean(row.allow_promotion ?? false),
    priority: Number(row.priority ?? 0),
    active: Boolean(row.active ?? true),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapBookingVoucherRow(row: Row): BookingVoucher {
  return {
    id: row.id,
    organizationId: locationOrg(row),
    locationId: row.location_id,
    spaceId: row.space_id ?? undefined,
    code: String(row.code ?? '').trim().toUpperCase(),
    name: row.name ?? '',
    discountType: row.discount_type,
    discountValue: Number(row.discount_value ?? 0),
    maxDiscountAmount: row.max_discount_amount == null ? undefined : Number(row.max_discount_amount),
    minSubtotal: Number(row.min_subtotal ?? 0),
    minNights: Number(row.min_nights ?? 1),
    validFrom: row.valid_from ? String(row.valid_from).slice(0, 10) : undefined,
    validTo: row.valid_to ? String(row.valid_to).slice(0, 10) : undefined,
    maxUses: row.max_uses == null ? undefined : Number(row.max_uses),
    usedCount: Number(row.used_count ?? 0),
    allowOnHoliday: Boolean(row.allow_on_holiday ?? false),
    stackableWithPromotion: Boolean(row.stackable_with_promotion ?? false),
    active: Boolean(row.active ?? true),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
