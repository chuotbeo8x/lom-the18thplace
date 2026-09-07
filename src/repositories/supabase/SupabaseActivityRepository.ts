import { supabase } from '../../lib/supabase';
import { ActivityLog } from '../../types';
import { IActivityRepository } from '../types';

const toActivity = (row: any): ActivityLog => ({
  id: row.id,
  organizationId: row.organization_id,
  locationId: row.location_id ?? undefined,
  actorId: row.actor_person_id ?? row.actor_user_id ?? '',
  actorName: row.actor_name ?? '',
  entityType: row.entity_type,
  entityId: row.entity_id ?? '',
  action: row.action,
  description: row.description ?? '',
  previousData: row.previous_data ?? undefined,
  newData: row.new_data ?? undefined,
  createdAt: row.created_at,
});

export class SupabaseActivityRepository implements IActivityRepository {
  async getAll(orgId: string): Promise<ActivityLog[]> {
    const { data, error } = await supabase
      .from('activity_logs')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(toActivity);
  }

  async getByLocation(locationId: string): Promise<ActivityLog[]> {
    const { data, error } = await supabase
      .from('activity_logs')
      .select('*')
      .eq('location_id', locationId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map(toActivity);
  }

  async create(log: ActivityLog): Promise<void> {
    const { error } = await supabase.rpc('log_activity', {
      p_organization_id: log.organizationId,
      p_location_id: log.locationId ?? null,
      p_entity_type: log.entityType,
      p_entity_id: log.entityId || null,
      p_action: log.action,
      p_description: log.description || null,
      p_previous_data: log.previousData ?? null,
      p_new_data: log.newData ?? null,
    });
    if (error) throw error;
  }

  async saveAll(_logs: ActivityLog[]): Promise<void> {
    throw new Error('Bulk activity seeding is intentionally unsupported. Activity is append-only through trusted RPCs.');
  }

  subscribe(orgId: string, onData: (logs: ActivityLog[]) => void): () => void {
    const refresh = async () => onData(await this.getAll(orgId));
    void refresh();
    const channel = supabase.channel(`activity:${orgId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_logs', filter: `organization_id=eq.${orgId}` }, () => { void refresh(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }
}
