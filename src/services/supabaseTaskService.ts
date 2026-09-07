import { requireSupabase } from '../lib/supabase';

export async function completeTaskWithOperations(
  taskId: string,
  note?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const client = requireSupabase();
    const { error } = await client.rpc('complete_task_with_operations', {
      p_task_id: taskId,
      p_note: note ?? null,
    });

    return error ? { success: false, error: error.message } : { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Task completion failed.',
    };
  }
}
