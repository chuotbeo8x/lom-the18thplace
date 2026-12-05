import type {
  Asset,
  BookingPaymentType,
  InventoryCategory,
  InventoryItem,
  IssueStatus,
  LocationInventorySetting,
  MaintenanceIssue,
  PaymentMethod,
  Person,
  StockLocation,
  Task,
} from '../types';
import { requireSupabase } from '../lib/supabase';

function compact<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

export async function createTask(
  task: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  if (task.status === 'completed') {
    throw new Error('Create the task first, then complete it through the trusted task lifecycle.');
  }

  const client = requireSupabase();
  const { data, error } = await client.rpc('create_task_with_checklist', {
    p_location_id: task.locationId,
    p_space_id: task.spaceId ?? null,
    p_booking_id: task.bookingId ?? null,
    p_asset_id: task.assetId ?? null,
    p_maintenance_issue_id: task.issueId ?? null,
    p_title: task.title,
    p_description: task.description || null,
    p_type: task.type,
    p_priority: task.priority,
    p_assigned_to_person_id: task.assignedTo ?? null,
    p_due_at: task.dueAt || null,
    p_status: task.status,
    p_checklist: task.checklist.map((item) => ({ text: item.text, completed: item.completed })),
  });
  if (error) throw error;
  return String(data);
}

export async function updateTask(task: Task): Promise<void> {
  if (task.status === 'completed') {
    throw new Error('Task completion must use complete_task_with_operations.');
  }

  const client = requireSupabase();
  const { error } = await client.rpc('update_task_core', {
    p_task_id: task.id,
    p_space_id: task.spaceId ?? null,
    p_booking_id: task.bookingId ?? null,
    p_asset_id: task.assetId ?? null,
    p_maintenance_issue_id: task.issueId ?? null,
    p_title: task.title,
    p_description: task.description || null,
    p_type: task.type,
    p_priority: task.priority,
    p_assigned_to_person_id: task.assignedTo ?? null,
    p_due_at: task.dueAt || null,
    p_status: task.status,
  });
  if (error) throw error;
}

export async function setChecklistItemCompleted(itemId: string, completed: boolean): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('set_task_checklist_item_completed', {
    p_item_id: itemId,
    p_completed: completed,
  });
  if (error) throw error;
}

export async function createMaintenanceIssue(
  issue: Omit<MaintenanceIssue, 'id' | 'reportedAt'>
): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('create_maintenance_issue', {
    p_location_id: issue.locationId,
    p_space_id: issue.spaceId ?? null,
    p_asset_id: issue.assetId ?? null,
    p_reported_by_label: issue.reportedBy || null,
    p_assigned_to_person_id: issue.assignedTo ?? null,
    p_severity: issue.severity,
    p_description: issue.description,
    p_images: issue.images ?? [],
  });
  if (error) throw error;
  return String(data);
}

export async function setMaintenanceIssueStatus(
  issueId: string,
  status: IssueStatus,
  resolution?: string,
  cost?: number
): Promise<void> {
  const client = requireSupabase();
  const payload: Record<string, unknown> = {
    p_issue_id: issueId,
    p_status: status,
    p_resolution: resolution ?? null,
  };
  if (cost !== undefined) payload.p_cost = cost;
  const { error } = await client.rpc('set_maintenance_issue_status', payload);
  if (error) throw error;
}

export async function setMaintenanceIssueCost(
  issueId: string,
  cost: number,
  note?: string
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('set_maintenance_issue_cost', {
    p_issue_id: issueId,
    p_cost: cost,
    p_note: note ?? null,
  });
  if (error) throw error;
}

export async function recordBookingPayment(params: {
  bookingId: string;
  type: BookingPaymentType;
  amount: number;
  method: PaymentMethod;
  referenceNo?: string;
  note?: string;
  receivedAt?: string;
}): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('record_booking_payment', {
    p_booking_id: params.bookingId,
    p_type: params.type,
    p_amount: params.amount,
    p_method: params.method,
    p_reference_no: params.referenceNo ?? null,
    p_note: params.note ?? null,
    p_received_at: params.receivedAt ?? new Date().toISOString(),
  });
  if (error) throw error;
  return String(data);
}

export async function createAsset(asset: Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('assets')
    .insert({
      location_id: asset.locationId,
      space_id: asset.spaceId ?? null,
      code: asset.code,
      name: asset.name,
      category: asset.category,
      description: asset.description ?? null,
      condition: asset.condition,
      purchase_date: asset.purchaseDate || null,
      purchase_price: asset.purchasePrice ?? null,
      warranty_until: asset.warrantyUntil || null,
      supplier: asset.supplier ?? null,
      images: asset.images ?? [],
      notes: asset.notes ?? null,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function updateAsset(asset: Asset): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('assets')
    .update({
      space_id: asset.spaceId ?? null,
      code: asset.code,
      name: asset.name,
      category: asset.category,
      description: asset.description ?? null,
      condition: asset.condition,
      purchase_date: asset.purchaseDate || null,
      purchase_price: asset.purchasePrice ?? null,
      warranty_until: asset.warrantyUntil || null,
      supplier: asset.supplier ?? null,
      images: asset.images ?? [],
      notes: asset.notes ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', asset.id)
    .eq('location_id', asset.locationId)
    .select('id')
    .single();
  if (error) throw error;
}

async function savePerson(person: Omit<Person, 'id' | 'createdAt' | 'updatedAt'>, personId: string | null): Promise<string> {
  const { data, error } = await requireSupabase().rpc('save_person_profile', {
    p_organization_id: person.organizationId, p_person_id: personId,
    p_name: person.name, p_email: person.email || null, p_phone: person.phone || null,
    p_avatar_url: person.avatar ?? null, p_status: person.status,
    p_availability_note: person.availabilityNote ?? null,
    p_roles: person.roles, p_location_ids: person.assignedLocationIds,
  });
  if (error) throw error;
  return String(data);
}

export async function createPerson(person: Omit<Person, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> {
  return savePerson(person, null);
}

export async function updatePerson(person: Person): Promise<void> {
  await savePerson(person, person.id);
}

export async function createInventoryCategory(
  category: Omit<InventoryCategory, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('inventory_categories')
    .insert({
      organization_id: category.organizationId,
      name: category.name,
      description: category.description ?? null,
      active: category.active,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function createInventoryItem(
  item: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('inventory_items')
    .insert({
      organization_id: item.organizationId,
      category_id: item.categoryId,
      name: item.name,
      code: item.code,
      description: item.description ?? null,
      base_unit: item.baseUnit,
      minimum_stock: item.minimumStock,
      active: item.active,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function updateInventoryItem(item: InventoryItem): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('inventory_items')
    .update({
      category_id: item.categoryId,
      name: item.name,
      code: item.code,
      description: item.description ?? null,
      base_unit: item.baseUnit,
      minimum_stock: item.minimumStock,
      active: item.active,
      updated_at: new Date().toISOString(),
    })
    .eq('id', item.id)
    .eq('organization_id', item.organizationId)
    .select('id')
    .single();
  if (error) throw error;
}

export async function createStockLocation(
  location: Omit<StockLocation, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('stock_locations')
    .insert({
      location_id: location.locationId,
      space_id: location.spaceId ?? null,
      name: location.name,
      code: location.code,
      description: location.description ?? null,
      active: location.active,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function updateStockLocation(location: StockLocation): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('stock_locations')
    .update({
      space_id: location.spaceId ?? null,
      name: location.name,
      code: location.code,
      description: location.description ?? null,
      active: location.active,
      updated_at: new Date().toISOString(),
    })
    .eq('id', location.id)
    .eq('location_id', location.locationId)
    .select('id')
    .single();
  if (error) throw error;
}

export async function upsertLocationInventorySetting(
  setting: Omit<LocationInventorySetting, 'id' | 'updatedAt'>
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('location_inventory_settings').upsert(
    {
      location_id: setting.locationId,
      inventory_item_id: setting.inventoryItemId,
      minimum_stock: setting.minimumStock,
      active: setting.active,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'location_id,inventory_item_id' }
  );
  if (error) throw error;
}

export async function logActivity(input: {
  organizationId: string;
  locationId?: string;
  entityType: string;
  entityId?: string;
  action: string;
  description?: string;
  previousData?: Record<string, unknown>;
  newData?: Record<string, unknown>;
}): Promise<string> {
  try {
    const client = requireSupabase();
    const { data, error } = await client.rpc('log_activity', compact({
      p_organization_id: input.organizationId,
      p_location_id: input.locationId ?? null,
      p_entity_type: input.entityType,
      p_entity_id: input.entityId ?? null,
      p_action: input.action,
      p_description: input.description ?? null,
      p_previous_data: input.previousData ?? null,
      p_new_data: input.newData ?? null,
    }));
    if (error) throw error;
    return String(data);
  } catch (error) {
    // Direct-table CRUD has already committed before this auxiliary append is
    // invoked by the provider. Do not convert a committed canonical mutation
    // into a false UI failure merely because the secondary activity append
    // could not be recorded. Trusted RPC mutations log atomically server-side.
    console.warn('Activity log append failed after a canonical mutation:', error);
    return '';
  }
}
