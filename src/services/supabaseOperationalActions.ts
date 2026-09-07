import type {
  Asset,
  InventoryCategory,
  InventoryItem,
  IssueStatus,
  LocationInventorySetting,
  MaintenanceIssue,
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
  const { data, error } = await client
    .from('tasks')
    .insert({
      location_id: task.locationId,
      space_id: task.spaceId ?? null,
      booking_id: task.bookingId ?? null,
      asset_id: task.assetId ?? null,
      maintenance_issue_id: task.issueId ?? null,
      title: task.title,
      description: task.description || null,
      type: task.type,
      priority: task.priority,
      assigned_to_person_id: task.assignedTo ?? null,
      due_at: task.dueAt || null,
      status: task.status,
      completion_note: null,
      completed_at: null,
    })
    .select('id')
    .single();
  if (error) throw error;

  if (task.checklist.length > 0) {
    const { error: checklistError } = await client.from('task_checklist_items').insert(
      task.checklist.map((item, index) => ({
        task_id: data.id,
        text: item.text,
        completed: item.completed,
        sort_order: index,
      }))
    );
    if (checklistError) throw checklistError;
  }

  return data.id;
}

export async function updateTask(task: Task): Promise<void> {
  if (task.status === 'completed') {
    throw new Error('Task completion must use complete_task_with_operations.');
  }

  const client = requireSupabase();
  const { error } = await client
    .from('tasks')
    .update({
      space_id: task.spaceId ?? null,
      booking_id: task.bookingId ?? null,
      asset_id: task.assetId ?? null,
      maintenance_issue_id: task.issueId ?? null,
      title: task.title,
      description: task.description || null,
      type: task.type,
      priority: task.priority,
      assigned_to_person_id: task.assignedTo ?? null,
      due_at: task.dueAt || null,
      status: task.status,
      updated_at: new Date().toISOString(),
    })
    .eq('id', task.id)
    .eq('location_id', task.locationId);
  if (error) throw error;
}

export async function setChecklistItemCompleted(itemId: string, completed: boolean): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('task_checklist_items')
    .update({ completed, updated_at: new Date().toISOString() })
    .eq('id', itemId);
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
  resolution?: string
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('set_maintenance_issue_status', {
    p_issue_id: issueId,
    p_status: status,
    p_resolution: resolution ?? null,
  });
  if (error) throw error;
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
      purchase_date: asset.purchaseDate ?? null,
      purchase_price: asset.purchasePrice ?? null,
      warranty_until: asset.warrantyUntil ?? null,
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
      purchase_date: asset.purchaseDate ?? null,
      purchase_price: asset.purchasePrice ?? null,
      warranty_until: asset.warrantyUntil ?? null,
      supplier: asset.supplier ?? null,
      images: asset.images ?? [],
      notes: asset.notes ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', asset.id)
    .eq('location_id', asset.locationId);
  if (error) throw error;
}

export async function createPerson(
  person: Omit<Person, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('people')
    .insert({
      organization_id: person.organizationId,
      name: person.name,
      email: person.email || null,
      phone: person.phone || null,
      avatar_url: person.avatar ?? null,
      status: person.status,
      availability_note: person.availabilityNote ?? null,
    })
    .select('id')
    .single();
  if (error) throw error;

  if (person.email && person.roles.length > 0) {
    const { error: accessError } = await client.rpc('set_person_access', {
      p_person_id: data.id,
      p_email: person.email,
      p_roles: person.roles,
      p_location_ids: person.assignedLocationIds,
    });
    if (accessError) throw accessError;
  }

  return data.id;
}

export async function updatePerson(person: Person): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('people')
    .update({
      name: person.name,
      email: person.email || null,
      phone: person.phone || null,
      avatar_url: person.avatar ?? null,
      status: person.status,
      availability_note: person.availabilityNote ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', person.id)
    .eq('organization_id', person.organizationId);
  if (error) throw error;

  if (person.email && person.roles.length > 0) {
    const { error: accessError } = await client.rpc('set_person_access', {
      p_person_id: person.id,
      p_email: person.email,
      p_roles: person.roles,
      p_location_ids: person.assignedLocationIds,
    });
    if (accessError) throw accessError;
  }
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
    .eq('organization_id', item.organizationId);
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
    .eq('location_id', location.locationId);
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
}
