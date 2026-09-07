import { supabase } from '../../lib/supabase';
import { Task } from '../../types';
import { ITaskRepository } from '../types';
import { getOrganizationLocationIds } from './helpers';

const toTask = (row: any, organizationId = ''): Task => ({
  id: row.id,
  organizationId,
  locationId: row.location_id,
  spaceId: row.space_id ?? undefined,
  bookingId: row.booking_id ?? undefined,
  assetId: row.asset_id ?? undefined,
  issueId: row.maintenance_issue_id ?? undefined,
  title: row.title,
  description: row.description ?? '',
  type: row.type,
  priority: row.priority,
  assignedTo: row.assigned_to_person_id ?? undefined,
  dueAt: row.due_at ?? '',
  status: row.status,
  checklist: (row.task_checklist_items ?? [])
    .sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((item: any) => ({ id: item.id, text: item.text, completed: item.completed })),
  completionNote: row.completion_note ?? undefined,
  completedAt: row.completed_at ?? undefined,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export class SupabaseTaskRepository implements ITaskRepository {
  private selection = '*, task_checklist_items(id,text,completed,sort_order)';

  async getAll(orgId: string): Promise<Task[]> {
    const locationIds = await getOrganizationLocationIds(orgId);
    if (locationIds.length === 0) return [];
    const { data, error } = await supabase.from('tasks').select(this.selection).in('location_id', locationIds);
    if (error) throw error;
    return (data ?? []).map((row: any) => toTask(row, orgId));
  }

  async getByLocation(locationId: string): Promise<Task[]> {
    const { data, error } = await supabase
      .from('tasks')
      .select('*, locations!inner(organization_id), task_checklist_items(id,text,completed,sort_order)')
      .eq('location_id', locationId);
    if (error) throw error;
    return (data ?? []).map((row: any) => toTask(row, row.locations?.organization_id ?? ''));
  }

  async completeTrusted(taskId: string, note?: string): Promise<{ success: boolean; error?: string }> {
    const { error } = await supabase.rpc('complete_task_with_operations', {
      p_task_id: taskId,
      p_note: note ?? null,
    });
    return error ? { success: false, error: error.message } : { success: true };
  }

  async save(task: Task): Promise<void> {
    const { error } = await supabase.from('tasks').upsert({
      id: task.id,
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
      completion_note: task.completionNote ?? null,
      completed_at: task.completedAt ?? null,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;

    if (task.checklist.length > 0) {
      const { error: checklistError } = await supabase.from('task_checklist_items').upsert(
        task.checklist.map((item, index) => ({
          id: item.id,
          task_id: task.id,
          text: item.text,
          completed: item.completed,
          sort_order: index,
          updated_at: new Date().toISOString(),
        }))
      );
      if (checklistError) throw checklistError;
    }
  }

  async saveAll(tasks: Task[]): Promise<void> {
    for (const task of tasks) await this.save(task);
  }

  subscribe(orgId: string, onData: (tasks: Task[]) => void): () => void {
    const refresh = async () => onData(await this.getAll(orgId));
    void refresh();
    const channel = supabase.channel(`tasks:${orgId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, () => { void refresh(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_checklist_items' }, () => { void refresh(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }
}
