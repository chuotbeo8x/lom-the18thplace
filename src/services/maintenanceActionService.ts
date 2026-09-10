import { requireSupabase } from '../lib/supabase';

export async function assignMaintenanceIssue(issueId: string, personId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('assign_maintenance_issue', {
    p_issue_id: issueId,
    p_assigned_to_person_id: personId,
  });
  if (error) throw error;
}
