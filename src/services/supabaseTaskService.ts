import type { Task, Booking } from '../types';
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

function isCheckedOutBookingTask(task: Task, bookings: Booking[] = []): boolean {
  return bookings.some((booking) => booking.id === task.bookingId && booking.bookingStatus === 'checked_out');
}

export function canWorkTaskChecklist(task: Task, bookings: Booking[] = []): boolean {
  if (['completed', 'cancelled'].includes(task.status)) return false;
  if (task.systemKey !== 'booking_post_checkout') return true;
  return task.status !== 'blocked' && isCheckedOutBookingTask(task, bookings);
}

export function canCompleteTask(task: Task, bookings: Booking[] = []): boolean {
  if (['completed', 'cancelled'].includes(task.status)) return false;
  if (task.systemKey !== 'booking_post_checkout') return true;
  return task.status !== 'blocked'
    && isCheckedOutBookingTask(task, bookings)
    && (task.checklist ?? []).every((item) => item.completed);
}
