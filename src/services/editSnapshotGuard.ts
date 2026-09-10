export interface VersionedEditSnapshot {
  id: string;
  updatedAt: string;
}

export function assertEditSnapshotCurrent<T extends VersionedEditSnapshot>(
  opened: T,
  current: T | undefined,
  entityLabel: string
): T {
  if (!current) {
    throw new Error(`${entityLabel} không còn khả dụng. Dữ liệu hiện tại đã được giữ nguyên.`);
  }
  if (opened.updatedAt !== current.updatedAt) {
    throw new Error(`${entityLabel} đã thay đổi trong lúc bạn chỉnh sửa. Dữ liệu mới nhất đã được giữ lại; hãy mở lại biểu mẫu trước khi lưu.`);
  }
  return current;
}
