import type { Task, Booking } from '../types';
import { requireSupabase } from '../lib/supabase';
import { vi } from '../locales/vi';
import { localizeAppError } from './errorLocalization';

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

    return error ? { success: false, error: localizeTaskCompletionError(error.message) } : { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Task completion failed.',
    };
  }
}

function isLinkedBookingInDifferentStatus(
  task: Task,
  bookings: Booking[] = [],
  expectedStatus: Booking['bookingStatus'],
): boolean {
  if (!task.bookingId) return false;
  const loaded = bookings.find((booking) => booking.id === task.bookingId);
  // Windowed booking reads can omit older bookings; do not falsely lock open tasks.
  if (!loaded) return false;
  return loaded.bookingStatus !== expectedStatus;
}

export function canWorkTaskChecklist(task: Task, bookings: Booking[] = []): boolean {
  if (['completed', 'cancelled'].includes(task.status)) return false;
  if (task.systemKey !== 'booking_post_checkout') return true;
  return task.status !== 'blocked' && !isLinkedBookingInDifferentStatus(task, bookings, 'checked_out');
}

/**
 * Why a task cannot be completed yet (Vietnamese, for the UI), or null when it can.
 * Mirrors complete_task_with_operations, which stays authoritative.
 */
export function taskCompletionBlocker(task: Task, bookings: Booking[] = []): string | null {
  if (task.status === 'completed' || task.status === 'cancelled') return vi.taskRules.closed;
  const checklist = task.checklist ?? [];
  const open = checklist.filter((item) => !item.completed).length;
  const checklistLeft = open ? vi.taskRules.checklistLeft(open, checklist.length) : null;
  if (task.systemKey === 'booking_pre_arrival') {
    if (isLinkedBookingInDifferentStatus(task, bookings, 'confirmed')) {
      return vi.taskRules.bookingNotConfirmed;
    }
    return checklistLeft;
  }
  if (task.systemKey === 'booking_post_checkout') {
    if (task.status === 'blocked') return vi.taskRules.paused;
    if (isLinkedBookingInDifferentStatus(task, bookings, 'checked_out')) return vi.taskRules.guestNotCheckedOut;
    return checklistLeft;
  }
  return null;
}

export function canCompleteTask(task: Task, bookings: Booking[] = []): boolean {
  return taskCompletionBlocker(task, bookings) === null;
}

// Server messages from complete_task_with_operations and space status guards, shown in Vietnamese.
const COMPLETION_ERRORS: Record<string, string> = {
  'pre-arrival preparation checklist is incomplete': vi.taskRules.preArrivalChecklistIncomplete,
  'booking turnover checklist is incomplete': vi.taskRules.turnoverChecklistIncomplete,
  'booking must be confirmed before pre-arrival preparation completion': vi.taskRules.preArrivalNeedsConfirmed,
  'booking must be checked out before turnover completion': vi.taskRules.turnoverNeedsCheckout,
  'booking turnover task must be active before completion': vi.taskRules.turnoverPaused,
  'cannot mark space clean while housekeeping or turnover tasks remain open': vi.taskRules.spaceHasOpenCleaning,
  'space is governed by an incomplete booking turnover task': vi.taskRules.spaceHasOpenTurnover,
  'cancelled task cannot be completed': vi.taskRules.cancelled,
  'not authorized to complete task': vi.taskRules.notAllowed,
  'task not found': vi.taskRules.notFound,
};

export function localizeTaskCompletionError(message: string | undefined): string {
  if (!message) return vi.taskRules.completeFailed;
  const known = Object.entries(COMPLETION_ERRORS).find(([raw]) => message.includes(raw));
  return known ? known[1] : localizeAppError(message, vi.taskRules.completeFailed);
}
