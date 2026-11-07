/** Supabase Auth answers in English; staff see these on the sign-in screen. */
export function localizeAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Email hoặc mật khẩu không đúng.';
  if (m.includes('email not confirmed')) return 'Email chưa được xác nhận. Hãy liên hệ quản lý.';
  if (m.includes('too many') || m.includes('rate limit')) return 'Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.';
  if (m.includes('failed to fetch') || m.includes('network')) return 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
  if (m.includes('should be different')) return 'Mật khẩu mới phải khác mật khẩu cũ.';
  if (m.includes('weak') || m.includes('at least')) return 'Mật khẩu chưa đủ mạnh. Hãy dùng ít nhất 12 ký tự.';
  return message;
}
