import { supabase } from '../../lib/supabase';

export async function getOrganizationLocationIds(organizationId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('locations')
    .select('id')
    .eq('organization_id', organizationId);
  if (error) throw error;
  return (data ?? []).map((row) => row.id as string);
}

export function subscribeTable(
  table: string,
  channelName: string,
  refresh: () => Promise<void>,
  filter?: string
): () => void {
  let builder = supabase.channel(channelName).on(
    'postgres_changes',
    filter
      ? { event: '*', schema: 'public', table, filter }
      : { event: '*', schema: 'public', table },
    () => { void refresh(); }
  );
  const channel = builder.subscribe();
  return () => { void supabase.removeChannel(channel); };
}
