import { supabase } from '../../lib/supabase';
import { MaintenanceIssue } from '../../types';
import { IMaintenanceIssueRepository } from '../types';
import { getOrganizationLocationIds } from './helpers';

const toIssue = (row: any, organizationId = ''): MaintenanceIssue => ({
  id: row.id,
  organizationId,
  locationId: row.location_id,
  spaceId: row.space_id ?? undefined,
  assetId: row.asset_id ?? undefined,
  reportedBy: row.reported_by_person_id ?? row.reported_by_label ?? '',
  assignedTo: row.assigned_to_person_id ?? undefined,
  severity: row.severity,
  description: row.description,
  images: row.images ?? [],
  status: row.status,
  resolution: row.resolution ?? undefined,
  cost: row.cost == null ? undefined : Number(row.cost),
  reportedAt: row.reported_at,
  resolvedAt: row.resolved_at ?? undefined,
  closedAt: row.closed_at ?? undefined,
});

export class SupabaseMaintenanceRepository implements IMaintenanceIssueRepository {
  async getAll(orgId: string): Promise<MaintenanceIssue[]> {
    const locationIds = await getOrganizationLocationIds(orgId);
    if (locationIds.length === 0) return [];
    const { data, error } = await supabase.from('maintenance_issues').select('*').in('location_id', locationIds);
    if (error) throw error;
    return (data ?? []).map((row) => toIssue(row, orgId));
  }

  async getByLocation(locationId: string): Promise<MaintenanceIssue[]> {
    const { data, error } = await supabase.from('maintenance_issues').select('*').eq('location_id', locationId);
    if (error) throw error;
    return (data ?? []).map((row) => toIssue(row));
  }

  async createTrusted(issue: Omit<MaintenanceIssue, 'id' | 'reportedAt'>): Promise<{ success: boolean; issueId?: string; error?: string }> {
    const { data, error } = await supabase.rpc('create_maintenance_issue', {
      p_location_id: issue.locationId,
      p_space_id: issue.spaceId ?? null,
      p_asset_id: issue.assetId ?? null,
      p_reported_by_label: issue.reportedBy || null,
      p_assigned_to_person_id: issue.assignedTo ?? null,
      p_severity: issue.severity,
      p_description: issue.description,
      p_images: issue.images ?? [],
    });
    return error ? { success: false, error: error.message } : { success: true, issueId: data as string };
  }

  async setStatusTrusted(issueId: string, status: MaintenanceIssue['status'], resolution?: string): Promise<{ success: boolean; error?: string }> {
    const { error } = await supabase.rpc('set_maintenance_issue_status', {
      p_issue_id: issueId,
      p_status: status,
      p_resolution: resolution ?? null,
    });
    return error ? { success: false, error: error.message } : { success: true };
  }

  async save(issue: MaintenanceIssue): Promise<void> {
    const { error } = await supabase.from('maintenance_issues').upsert({
      id: issue.id,
      location_id: issue.locationId,
      space_id: issue.spaceId ?? null,
      asset_id: issue.assetId ?? null,
      reported_by_label: issue.reportedBy || null,
      assigned_to_person_id: issue.assignedTo ?? null,
      severity: issue.severity,
      description: issue.description,
      images: issue.images ?? [],
      status: issue.status,
      resolution: issue.resolution ?? null,
      cost: issue.cost ?? null,
      reported_at: issue.reportedAt,
      resolved_at: issue.resolvedAt ?? null,
      closed_at: issue.closedAt ?? null,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
  }

  async saveAll(issues: MaintenanceIssue[]): Promise<void> {
    for (const issue of issues) await this.save(issue);
  }

  subscribe(orgId: string, onData: (issues: MaintenanceIssue[]) => void): () => void {
    const refresh = async () => onData(await this.getAll(orgId));
    void refresh();
    const channel = supabase.channel(`maintenance:${orgId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'maintenance_issues' }, () => { void refresh(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }
}
