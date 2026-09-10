import { canCompleteTask } from '../../services/supabaseTaskService';
import { useMutation } from '../../hooks/useMutation';
import { hasCapabilityWithLocation, hasCapability } from '../../services/permissionService';
import {
  dateTimeLocalToISOString,
  formatOperationalDate,
  isTaskOverdue,
  toDateTimeLocalValue,
} from '../../services/operationalPresentation';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { Modal } from '../common/Modal';
import { vi, getLocalizedStatus } from '../../locales/vi';
import {
  CheckSquare,
  Plus,
  Search,
  User,
  Clock,
  AlertCircle,
  LayoutGrid,
  List,
  CheckCircle2,
  Calendar,
  Layers,
  Wrench,
} from 'lucide-react';
import { Task, TaskPriority, TaskStatus, TaskType } from '../../types';

export const TasksView: React.FC = () => {
  const { organization, currentUser,
    tasks,
    bookings,
    locations,
    spaces,
    people,
    currentLocationId,
    addTask,
    updateTask,
    toggleChecklistItem,
    completeTask,
  } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterPriority, setFilterPriority] = useState<string>('all');
  const [filterAssignee, setFilterAssignee] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);

  // Task Completion Note State
  const [completingTask, setCompletingTask] = useState<Task | null>(null);
  const [completionNote, setCompletionNote] = useState('');

  // Form State
  const [formData, setFormData] = useState({
    locationId: currentLocationId || (locations[0]?.id || ''),
    spaceId: '',
    title: '',
    description: '',
    type: 'housekeeping' as TaskType,
    priority: 'normal' as TaskPriority,
    assignedTo: '',
    dueAt: toDateTimeLocalValue(new Date(Date.now() + 24 * 60 * 60 * 1000)),
    checklistStr: 'Kiểm tra độ sạch, Thay ga gối, Bổ sung đồ dùng cá nhân',
  });

  const scopeTasks = currentLocationId
    ? tasks.filter((t) => t.locationId === currentLocationId)
    : tasks;

  const filteredTasks = scopeTasks.filter((t) => {
    const matchesSearch =
      t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesPriority = filterPriority === 'all' || t.priority === filterPriority;
    const matchesAssignee = filterAssignee === 'all' || t.assignedTo === filterAssignee;

    return matchesSearch && matchesPriority && matchesAssignee;
  });

  const availableSpaces = spaces.filter((s) => s.locationId === formData.locationId);

  const handleOpenCreateModal = () => {
    setEditingTask(null);
    const locId = currentLocationId || (locations[0]?.id || '');
    const locationTimeZone = locations.find((location) => location.id === locId)?.timezone;
    setFormData({
      locationId: locId,
      spaceId: '',
      title: '',
      description: '',
      type: 'housekeeping',
      priority: 'normal',
      assignedTo: people[0]?.id || '',
      dueAt: toDateTimeLocalValue(new Date(Date.now() + 24 * 60 * 60 * 1000), locationTimeZone),
      checklistStr: 'Kiểm tra độ sạch, Thay ga gối, Bổ sung đồ dùng cá nhân',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => runMutation(async () => {
    e.preventDefault();
    if (!formData.title) return;

    const checklist = formData.checklistStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((text, idx) => ({ id: `${idx + 1}`, text, completed: false }));
    const locationTimeZone = locations.find((location) => location.id === formData.locationId)?.timezone;
    const dueAt = dateTimeLocalToISOString(formData.dueAt, locationTimeZone);

    if (editingTask) {
      await updateTask({
        ...editingTask,
        ...formData,
        dueAt,
      });
    } else {
      await addTask({
        organizationId: organization.id,
        locationId: formData.locationId,
        spaceId: formData.spaceId || undefined,
        title: formData.title,
        description: formData.description,
        type: formData.type,
        priority: formData.priority,
        assignedTo: formData.assignedTo || undefined,
        dueAt,
        status: 'todo',
        checklist,
      });
    }
    setIsModalOpen(false);
  });

  const handleCompleteSubmit = () => runMutation(async () => {
    if (completingTask) {
      await completeTask(completingTask.id, completionNote);
      setCompletingTask(null);
      setCompletionNote('');
    }
  });

  const statusColumns: { id: TaskStatus; label: string }[] = [
    { id: 'todo', label: 'Cần làm' },
    { id: 'in_progress', label: 'Đang thực hiện' },
    { id: 'blocked', label: 'Bị tạm dừng' },
    { id: 'completed', label: 'Đã hoàn thành' },
  ];

  const fieldClass = 'min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500';

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{vi.tasks.title}</h1>
          <p className="text-xs text-slate-500 mt-1">
            Quản lý công việc vệ sinh, bảo trì và kiểm tra chất lượng ({filteredTasks.length} nhiệm vụ)
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 min-[430px]:flex-row lg:w-auto">
          <div className="grid min-h-11 flex-1 grid-cols-2 items-center rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs lg:flex-none">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`flex min-h-9 min-w-0 items-center justify-center gap-1 rounded px-2 py-1 font-semibold ${
                viewMode === 'kanban' ? 'bg-white text-indigo-600 shadow-2xs' : 'text-slate-600'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Bảng Kanban</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`flex min-h-9 min-w-0 items-center justify-center gap-1 rounded px-2 py-1 font-semibold ${
                viewMode === 'list' ? 'bg-white text-indigo-600 shadow-2xs' : 'text-slate-600'
              }`}
            >
              <List className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Danh sách</span>
            </button>
          </div>

          <button
            disabled={mutationPending || !(locations.some(l => hasCapabilityWithLocation(currentUser, 'manageTasks', l.id)))} onClick={handleOpenCreateModal}
            className="flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 min-[430px]:w-auto"
          >
            <Plus className="w-4 h-4" /> {vi.tasks.createTask}
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3 top-3.5 text-slate-400" />
            <input
              type="text"
              placeholder={vi.tasks.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid w-full grid-cols-1 gap-2 min-[430px]:grid-cols-2 sm:w-auto">
            <select
              value={filterPriority}
              onChange={(e) => setFilterPriority(e.target.value)}
              className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">Tất cả mức độ ưu tiên</option>
              <option value="urgent">Khẩn cấp</option>
              <option value="high">Cao</option>
              <option value="normal">Bình thường</option>
              <option value="low">Thấp</option>
            </select>

            <select
              value={filterAssignee}
              onChange={(e) => setFilterAssignee(e.target.value)}
              className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">Tất cả người phụ trách</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Kanban View */}
      {viewMode === 'kanban' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {statusColumns.map((col) => {
            const colTasks = filteredTasks.filter((t) => t.status === col.id);

            return (
              <div
                key={col.id}
                className="flex min-h-0 min-w-0 flex-col rounded-xl border border-slate-200/80 bg-slate-100/70 p-3 md:min-h-[500px]"
              >
                <div className="flex items-center justify-between mb-3 px-1 gap-2">
                  <span className="min-w-0 break-words font-bold text-xs uppercase tracking-wider text-slate-600">
                    {col.label}
                  </span>
                  <span className="shrink-0 bg-slate-200 text-slate-700 px-2 py-0.5 rounded text-[10px] font-mono font-bold">
                    {colTasks.length}
                  </span>
                </div>

                <div className="space-y-3 flex-1 min-w-0">
                  {colTasks.map((task) => {
                    const assignee = people.find((p) => p.id === task.assignedTo);
                    const space = spaces.find((s) => s.id === task.spaceId);
                    const overdue = isTaskOverdue(task);

                    return (
                      <div
                        key={task.id}
                        className={`min-w-0 p-3 bg-white rounded-lg border shadow-2xs space-y-2 hover:border-slate-300 transition-all ${
                          overdue ? 'border-rose-300 bg-rose-50/20' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="min-w-0 break-words font-bold text-xs text-slate-900 leading-snug">
                            {task.title}
                          </h4>
                          <div className="shrink-0"><Badge status={task.priority} size="sm" /></div>
                        </div>

                        <p className="text-xs text-slate-500 line-clamp-2 break-words">{task.description}</p>

                        {space && (
                          <div className="text-[10px] font-medium text-slate-500 flex items-start gap-1 min-w-0">
                            <Layers className="w-3 h-3 text-indigo-500 shrink-0 mt-0.5" /> <span className="break-words">{space.name}</span>
                          </div>
                        )}

                        {/* Checklist */}
                        {task.checklist && task.checklist.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 space-y-1">
                            {task.checklist.map((chk) => (
                              <label
                                key={chk.id}
                                className="flex min-h-10 min-w-0 cursor-pointer items-center gap-2 rounded px-1 text-[11px] text-slate-600 hover:bg-slate-50"
                              >
                                <input
                                  type="checkbox"
                                  checked={chk.completed}
                                  disabled={mutationPending || task.status === 'completed' || task.status === 'cancelled' || !hasCapabilityWithLocation(currentUser, 'manageTasks', task.locationId)} onChange={() => void runMutation(() => toggleChecklistItem(task.id, chk.id))}
                                  className="h-4 w-4 shrink-0 rounded text-indigo-600 focus:ring-indigo-500"
                                />
                                <span className={`min-w-0 break-words ${chk.completed ? 'line-through text-slate-400' : ''}`}>
                                  {chk.text}
                                </span>
                              </label>
                            ))}
                          </div>
                        )}

                        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-400">
                          <div className="flex min-w-0 items-center gap-1">
                            {assignee?.avatar ? (
                              <img src={assignee.avatar} className="w-4 h-4 rounded-full object-cover shrink-0" />
                            ) : (
                              <User className="w-3 h-3 text-slate-400 shrink-0" />
                            )}
                            <span className="min-w-0 break-words">{assignee?.name || 'Chưa gán'}</span>
                          </div>

                          {task.status !== 'completed' ? (
                            <button
                              type="button"
                              disabled={mutationPending || !canCompleteTask(task, bookings) || !hasCapabilityWithLocation(currentUser, 'manageTasks', task.locationId)} onClick={() => setCompletingTask(task)}
                              className="min-h-10 shrink-0 rounded-md px-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                            >
                              {vi.tasks.complete}
                            </button>
                          ) : (
                            <span className="text-emerald-600 font-bold flex items-center gap-0.5">
                              <CheckCircle2 className="w-3 h-3" /> Hoàn thành
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* List View */}
      {viewMode === 'list' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
          <div className="overflow-x-auto overscroll-x-contain">
            <table className="min-w-[900px] w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px]">
                  <th className="py-3 px-4">{vi.tasks.modal.taskTitle}</th>
                  <th className="py-3 px-4">{vi.tasks.modal.taskType}</th>
                  <th className="py-3 px-4">{vi.tasks.modal.priority}</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4">{vi.tasks.modal.assignee}</th>
                  <th className="py-3 px-4">{vi.tasks.modal.dueDate}</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTasks.map((t) => {
                  const assignee = people.find((p) => p.id === t.assignedTo);
                  const location = locations.find((loc) => loc.id === t.locationId);
                  return (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 max-w-80">
                        <div className="font-semibold text-slate-900 break-words">{t.title}</div>
                        <div className="text-[11px] text-slate-400 line-clamp-2 break-words">{t.description}</div>
                      </td>
                      <td className="py-3 px-4 uppercase text-[10px] font-bold text-slate-500">{t.type}</td>
                      <td className="py-3 px-4">
                        <Badge status={t.priority} size="sm" />
                      </td>
                      <td className="py-3 px-4">
                        <Badge status={t.status} size="sm" />
                      </td>
                      <td className="py-3 px-4 max-w-48 break-words">{assignee?.name || 'Chưa gán'}</td>
                      <td className="py-3 px-4 whitespace-nowrap">{formatOperationalDate(t.dueAt, location?.timezone)}</td>
                      <td className="py-3 px-4 text-right">
                        {t.status !== 'completed' && (
                          <button
                            type="button"
                            disabled={mutationPending || !canCompleteTask(t, bookings) || !hasCapabilityWithLocation(currentUser, 'manageTasks', t.locationId)} onClick={() => setCompletingTask(t)}
                            className="min-h-10 whitespace-nowrap rounded-md bg-indigo-600 px-3 text-[11px] font-semibold text-white hover:bg-indigo-700"
                          >
                            {vi.tasks.complete}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Completion Modal */}
      {completingTask && (
        <Modal
          isOpen={true}
          onClose={() => setCompletingTask(null)}
          title={`${vi.tasks.completionModalTitle}: ${completingTask.title}`}
          subtitle="Nhập ghi chú hoặc kết quả hoàn thành công việc"
        >
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.completionNote}</label>
              <textarea
                rows={3}
                value={completionNote}
                onChange={(e) => setCompletionNote(e.target.value)}
                placeholder="Ví dụ: Đã kiểm tra không gian, thay ga giường, tất cả thiết bị hoạt động tốt."
                className="min-h-28 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="flex flex-col-reverse gap-2 pt-2 min-[430px]:flex-row min-[430px]:justify-end">
              <button
                type="button"
                onClick={() => setCompletingTask(null)}
                className="min-h-11 w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 min-[430px]:w-auto"
              >
                {vi.common.cancel}
              </button>
              <button
                type="button"
                disabled={mutationPending}
                onClick={handleCompleteSubmit}
                className="min-h-11 w-full rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-700 min-[430px]:w-auto"
              >
                {vi.tasks.finalize}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Create Task */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={vi.tasks.createTask}
        subtitle="Giao việc cho nhân sự theo từng địa điểm và không gian"
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.modal.location}</label>
              <select
                required
                value={formData.locationId}
                onChange={(e) => setFormData({ ...formData, locationId: e.target.value, spaceId: '' })}
                className={fieldClass}
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.modal.space}</label>
              <select
                value={formData.spaceId}
                onChange={(e) => setFormData({ ...formData, spaceId: e.target.value })}
                className={fieldClass}
              >
                <option value="">Công việc chung tại địa điểm</option>
                {availableSpaces.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.modal.taskTitle}</label>
            <input
              type="text"
              required
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="Ví dụ: Vệ sinh tổng thể phòng Suite 101 sau khi trả phòng"
              className={fieldClass}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Mô tả công việc</label>
            <textarea
              rows={2}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Hướng dẫn chi tiết..."
              className="min-h-24 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.modal.taskType}</label>
              <select
                value={formData.type}
                onChange={(e) => setFormData({ ...formData, type: e.target.value as any })}
                className={fieldClass}
              >
                <option value="housekeeping">Vệ sinh / Dọn dẹp</option>
                <option value="maintenance">Bảo trì</option>
                <option value="inspection">Kiểm tra chất lượng</option>
                <option value="guest_service">Dịch vụ khách hàng</option>
                <option value="setup">Chuẩn bị sự kiện</option>
                <option value="other">Khác</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.modal.priority}</label>
              <select
                value={formData.priority}
                onChange={(e) => setFormData({ ...formData, priority: e.target.value as any })}
                className={fieldClass}
              >
                <option value="low">Thấp</option>
                <option value="normal">Bình thường</option>
                <option value="high">Cao</option>
                <option value="urgent">Khẩn cấp</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.modal.assignee}</label>
              <select
                value={formData.assignedTo}
                onChange={(e) => setFormData({ ...formData, assignedTo: e.target.value })}
                className={fieldClass}
              >
                <option value="">Chưa phân công</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.modal.dueDate}</label>
            <input
              type="datetime-local"
              required
              value={formData.dueAt}
              onChange={(e) => setFormData({ ...formData, dueAt: e.target.value })}
              className={fieldClass}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Danh mục kiểm tra (Phân cách bằng dấu phẩy)
            </label>
            <input
              type="text"
              value={formData.checklistStr}
              onChange={(e) => setFormData({ ...formData, checklistStr: e.target.value })}
              placeholder="Dọn phòng tắm, Thay ga giường, Kiểm tra tủ lạnh"
              className={fieldClass}
            />
          </div>

          <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:flex-row sm:justify-end sm:px-6">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="min-h-11 w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 sm:w-auto"
            >
              {vi.common.cancel}
            </button>
            <button
              disabled={mutationPending} type="submit"
              className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 sm:w-auto"
            >
              Tạo nhiệm vụ
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
