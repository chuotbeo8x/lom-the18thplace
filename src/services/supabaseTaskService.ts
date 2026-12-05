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
  if (task.status === 'completed' || task.status === 'cancelled') return 'Công việc đã đóng.';
  const checklist = task.checklist ?? [];
  const open = checklist.filter((item) => !item.completed).length;
  const checklistLeft = open ? `Còn ${open}/${checklist.length} mục checklist chưa xong.` : null;
  if (task.systemKey === 'booking_pre_arrival') {
    if (isLinkedBookingInDifferentStatus(task, bookings, 'confirmed')) {
      return 'Đặt phòng không còn ở trạng thái "Đã xác nhận".';
    }
    return checklistLeft;
  }
  if (task.systemKey === 'booking_post_checkout') {
    if (task.status === 'blocked') return 'Công việc đang tạm dừng.';
    if (isLinkedBookingInDifferentStatus(task, bookings, 'checked_out')) return 'Khách chưa trả phòng.';
    return checklistLeft;
  }
  return null;
}

export function canCompleteTask(task: Task, bookings: Booking[] = []): boolean {
  return taskCompletionBlocker(task, bookings) === null;
}

// Server messages from complete_task_with_operations and space status guards, shown in Vietnamese.
const COMPLETION_ERRORS: Record<string, string> = {
  'pre-arrival preparation checklist is incomplete': 'Checklist chuẩn bị đón khách còn mục chưa xong.',
  'booking turnover checklist is incomplete': 'Checklist dọn phòng sau trả phòng còn mục chưa xong.',
  'booking must be confirmed before pre-arrival preparation completion': 'Đặt phòng phải ở trạng thái "Đã xác nhận" mới hoàn thành được việc chuẩn bị đón khách.',
  'booking must be checked out before turnover completion': 'Khách phải trả phòng trước khi hoàn thành việc dọn phòng.',
  'booking turnover task must be active before completion': 'Việc dọn phòng đang tạm dừng, chưa thể hoàn thành.',
  'cannot mark space clean while housekeeping or turnover tasks remain open': 'Phòng vẫn còn nhiệm vụ dọn dẹp / kiểm tra chưa hoàn thành nên chưa thể đánh dấu Sạch.',
  'space is governed by an incomplete booking turnover task': 'Phòng vẫn còn nhiệm vụ dọn phòng sau trả phòng chưa hoàn thành nên chưa thể đánh dấu Sạch.',
  'cancelled task cannot be completed': 'Công việc đã bị hủy.',
  'not authorized to complete task': 'Bạn không có quyền hoàn thành công việc này.',
  'task not found': 'Không tìm thấy công việc (có thể đã bị xóa).',
};

export function localizeTaskCompletionError(message: string | undefined): string {
  if (!message) return 'Không thể hoàn thành công việc.';
  const known = Object.entries(COMPLETION_ERRORS).find(([raw]) => message.includes(raw));
  return known ? known[1] : message;
}
