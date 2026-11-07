import { canCompleteTask, taskCompletionBlocker } from '../../services/supabaseTaskService';
import { useMutation } from '../../hooks/useMutation';
import {
  canAssignTaskAtLocation,
  canCreateTaskAtLocation,
  canWorkOnTask,
} from '../../services/permissionService';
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
import { vi } from '../../locales/vi';
import {
  Plus,
  Search,
  User,
  LayoutGrid,
  List,
  CheckCircle2,
  Layers,
  CheckSquare,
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
    closedTaskDays,
  } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterPriority, setFilterPriority] = useState<string>('all');
  const [filterAssignee, setFilterAssignee] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [completingTask, setCompletingTask] = useState<(typeof tasks)[number] | null>(null);
  const [completionNote, setCompletionNote] = useState('');

  const [formData, setFormData] = useState({
    locationId: currentLocationId || (locations[0]?.id || ''),
    spaceId: '',
    title: '',
    description: '',
    type: 'housekeeping' as TaskType,
    priority: 'normal' as TaskPriority,
    assignedTo: '',
    dueAt: toDateTimeLocalValue(new Date(Date.now() + 24 * 60 * 60 * 1000)),
    checklistStr: vi.screens.tasks.kiemTraDoSachThay,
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
  const canAdministerTaskForm = canAssignTaskAtLocation(currentUser, formData.locationId);
  const assignablePeople = people.filter((person) =>
    person.roles.includes('owner') ||
    person.roles.includes('admin') ||
    person.assignedLocationIds?.includes(formData.locationId)
  );
  const canCreateAnyTask = locations.some((location) => canCreateTaskAtLocation(currentUser, location.id));

  const handleOpenCreateModal = () => {
    const locId = currentLocationId || locations.find((location) => canCreateTaskAtLocation(currentUser, location.id))?.id || '';
    const locationTimeZone = locations.find((location) => location.id === locId)?.timezone;
    const manager = canAssignTaskAtLocation(currentUser, locId);
    const firstAssignable = people.find((person) =>
      person.roles.includes('owner') || person.roles.includes('admin') || person.assignedLocationIds?.includes(locId)
    );
    setFormData({
      locationId: locId,
      spaceId: '',
      title: '',
      description: '',
      type: manager ? 'housekeeping' : 'guest_service',
      priority: 'normal',
      assignedTo: manager ? (firstAssignable?.id || '') : currentUser.id,
      dueAt: toDateTimeLocalValue(new Date(Date.now() + 24 * 60 * 60 * 1000), locationTimeZone),
      checklistStr: manager
        ? vi.screens.tasks.kiemTraDoSachThay
        : vi.screens.tasks.xacNhanYeuCauCua,
    });
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => runMutation(async () => {
    e.preventDefault();
    if (!formData.title || !canCreateTaskAtLocation(currentUser, formData.locationId)) return;

    const manager = canAssignTaskAtLocation(currentUser, formData.locationId);
    const checklist = formData.checklistStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((text, idx) => ({ id: `${idx + 1}`, text, completed: false }));
    const locationTimeZone = locations.find((location) => location.id === formData.locationId)?.timezone;
    const dueAt = dateTimeLocalToISOString(formData.dueAt, locationTimeZone);

    await addTask({
      organizationId: organization.id,
      locationId: formData.locationId,
      spaceId: formData.spaceId || undefined,
      title: formData.title,
      description: formData.description,
      type: manager ? formData.type : 'guest_service',
      priority: formData.priority,
      assignedTo: manager ? (formData.assignedTo || undefined) : currentUser.id,
      dueAt,
      status: 'todo',
      checklist,
    });
    setIsModalOpen(false);
  });

  const handleCompleteSubmit = () => runMutation(async () => {
    if (completingTask && canWorkOnTask(currentUser, completingTask)) {
      await completeTask(completingTask.id, completionNote);
      setCompletingTask(null);
      setCompletionNote('');
    }
  });

  const statusColumns: { id: TaskStatus; label: string }[] = [
    { id: 'todo', label: vi.statuses.todo },
    { id: 'in_progress', label: vi.statuses.in_progress },
    { id: 'blocked', label: vi.screens.tasks.biTamDung },
    { id: 'completed', label: vi.screens.tasks.daHoanThanh },
  ];

  const fieldClass = 'min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500';

  const renderTaskAssignee = (task: Task) => {
    const assignee = people.find((person) => person.id === task.assignedTo);
    const generatedBookingWork = task.systemKey === 'booking_pre_arrival' || task.systemKey === 'booking_post_checkout';
    if (!generatedBookingWork || ['completed', 'cancelled'].includes(task.status) || !canAssignTaskAtLocation(currentUser, task.locationId)) {
      return <span className="min-w-0 break-words">{assignee?.name || vi.screens.tasks.chuaGan}</span>;
    }
    const candidates = people.filter((person) => person.status === 'active' && canWorkOnTask(person, { ...task, assignedTo: person.id }));
    return (
      <select aria-label={vi.screens.tasks.phanCong(task.title)} value={task.assignedTo || ''} disabled={mutationPending}
        className="min-h-11 w-full min-w-0 max-w-48 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700"
        onChange={(event) => runMutation(async () => {
          const current = tasks.find((candidate) => candidate.id === task.id);
          if (!current || ['completed', 'cancelled'].includes(current.status) || !canAssignTaskAtLocation(currentUser, current.locationId)) {
            throw new Error(vi.screens.tasks.congViecKhongConKha);
          }
          const assignedTo = event.target.value || undefined;
          if (assignedTo && !candidates.some((person) => person.id === assignedTo)) throw new Error(vi.screens.tasks.nguoiPhuTrachKhongCon);
          await updateTask({ ...current, assignedTo });
        })}>
        <option value="">{vi.filters.unassigned}</option>
        {task.assignedTo && !candidates.some((person) => person.id === task.assignedTo) && <option value={task.assignedTo}>{vi.filters.unavailableAssignee}</option>}
        {candidates.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select>
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-violet-500/10 text-violet-600 flex items-center justify-center shrink-0 font-bold">
            <CheckSquare className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{vi.tasks.title}</h1>
            <p className="text-xs text-slate-500 mt-0.5 break-words">
              {vi.tasks.subtitle} ({filteredTasks.length}{vi.screens.tasks.nhiemVu}</p>
          </div>
        </div>
        <div className="flex w-full flex-col gap-2 min-[430px]:flex-row lg:w-auto">
          <div className="grid min-h-11 flex-1 grid-cols-2 items-center rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs lg:flex-none">
            <button type="button" onClick={() => setViewMode('kanban')} className={`flex min-h-9 min-w-0 items-center justify-center gap-1 rounded px-2 py-1 font-semibold ${viewMode === 'kanban' ? 'bg-white text-indigo-600 shadow-2xs' : 'text-slate-600'}`}>
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{vi.tasks.kanban}</span>
            </button>
            <button type="button" onClick={() => setViewMode('list')} className={`flex min-h-9 min-w-0 items-center justify-center gap-1 rounded px-2 py-1 font-semibold ${viewMode === 'list' ? 'bg-white text-indigo-600 shadow-2xs' : 'text-slate-600'}`}>
              <List className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{vi.tasks.list}</span>
            </button>
          </div>
          {canCreateAnyTask && (
            <button disabled={mutationPending} onClick={handleOpenCreateModal} className="flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 min-[430px]:w-auto">
              <Plus className="w-4 h-4" /> {vi.tasks.createTask}
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        {closedTaskDays && <p className="text-xs text-slate-500">{vi.history.closedTaskNote(closedTaskDays)}</p>}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3 top-3.5 text-slate-500" />
            <input aria-label={vi.tasks.searchPlaceholder} type="text" placeholder={vi.tasks.searchPlaceholder} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500" />
          </div>
          <div className="grid w-full grid-cols-1 gap-2 min-[430px]:grid-cols-2 sm:w-auto">
            <select aria-label={vi.screens.tasks.locTheoMucUuTien} value={filterPriority} onChange={(e) => setFilterPriority(e.target.value)} className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500">
              <option value="all">{vi.filters.allPriorities}</option>
              <option value="urgent">{vi.statuses.urgent}</option>
              <option value="high">{vi.statuses.high}</option>
              <option value="normal">{vi.statuses.normal}</option>
              <option value="low">{vi.statuses.low}</option>
            </select>
            <select aria-label={vi.screens.tasks.locTheoNguoiPhuTrach} value={filterAssignee} onChange={(e) => setFilterAssignee(e.target.value)} className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500">
              <option value="all">{vi.filters.allAssignees}</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        </div>
      </div>

      {viewMode === 'kanban' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {statusColumns.map((col) => {
            const colTasks = filteredTasks.filter((t) => t.status === col.id);
            return (
              <div key={col.id} className="flex min-h-0 min-w-0 flex-col rounded-xl border border-slate-200/80 bg-slate-100/70 p-3 md:min-h-[500px]">
                <div className="flex items-center justify-between mb-3 px-1 gap-2">
                  <span className="min-w-0 break-words font-bold text-xs uppercase tracking-wider text-slate-600">{col.label}</span>
                  <span className="shrink-0 bg-slate-200 text-slate-700 px-2 py-0.5 rounded text-xs font-mono font-bold">{colTasks.length}</span>
                </div>
                <div className="space-y-3 flex-1 min-w-0">
                  {colTasks.map((task) => {
                    const assignee = people.find((p) => p.id === task.assignedTo);
                    const space = spaces.find((s) => s.id === task.spaceId);
                    const overdue = isTaskOverdue(task);
                    const canWork = canWorkOnTask(currentUser, task);
                    return (
                      <div key={task.id} className={`min-w-0 p-3 bg-white rounded-lg border shadow-2xs space-y-2 hover:border-slate-300 transition-all ${overdue ? 'border-rose-300 bg-rose-50/20' : 'border-slate-200'}`}>
                        <div className="flex items-start justify-between gap-2"><h4 className="min-w-0 break-words font-bold text-xs text-slate-900 leading-snug">{task.title}</h4><div className="shrink-0"><Badge status={task.priority} size="sm" /></div></div>
                        <p className="text-xs text-slate-500 line-clamp-2 break-words">{task.description}</p>
                        {space && <div className="text-xs font-medium text-slate-500 flex items-start gap-1 min-w-0"><Layers className="w-3 h-3 text-indigo-600 shrink-0 mt-0.5" /> <span className="break-words">{space.name}</span></div>}
                        {task.checklist && task.checklist.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 space-y-1">
                            {task.checklist.map((chk) => (
                              <label key={chk.id} className="flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-3 rounded px-1 text-xs text-slate-600 hover:bg-slate-50">
                                <input type="checkbox" checked={chk.completed} disabled={mutationPending || task.status === 'completed' || task.status === 'cancelled' || !canWork} onChange={() => void runMutation(() => toggleChecklistItem(task.id, chk.id))} className="h-6 w-6 shrink-0 rounded text-indigo-600 focus:ring-indigo-500" />
                                <span className={`min-w-0 break-words ${chk.completed ? 'line-through text-slate-500' : ''}`}>{chk.text}</span>
                              </label>
                            ))}
                          </div>
                        )}
                        {canWork && task.status !== 'completed' && task.status !== 'cancelled' && taskCompletionBlocker(task, bookings) && (
                          <p className="text-xs text-amber-800">{taskCompletionBlocker(task, bookings)}</p>
                        )}
                        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs text-slate-500">
                          <div className="flex min-w-0 items-center gap-1">{assignee?.avatar ? <img src={assignee.avatar} className="w-4 h-4 rounded-full object-cover shrink-0" /> : <User className="w-3 h-3 text-slate-500 shrink-0" />}{renderTaskAssignee(task)}</div>
                          {task.status !== 'completed' && canWork ? (
                            <button type="button" disabled={mutationPending || !canCompleteTask(task, bookings)} title={taskCompletionBlocker(task, bookings) ?? undefined} onClick={() => setCompletingTask(task)} className="min-h-10 shrink-0 rounded-md px-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:text-slate-400">{vi.tasks.complete}</button>
                          ) : task.status === 'completed' ? (
                            <span className="text-emerald-700 font-bold flex items-center gap-0.5"><CheckCircle2 className="w-3 h-3" />{vi.screens.tasks.hoanThanh}</span>
                          ) : null}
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

      {viewMode === 'list' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
          <div className="overflow-x-auto overscroll-x-contain">
            <table className="min-w-[900px] w-full text-left text-xs border-collapse">
              <thead><tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-xs"><th className="py-3 px-4">{vi.tasks.modal.taskTitle}</th><th className="py-3 px-4">{vi.tasks.modal.taskType}</th><th className="py-3 px-4">{vi.tasks.modal.priority}</th><th className="py-3 px-4">{vi.common.status}</th><th className="py-3 px-4">{vi.tasks.modal.assignee}</th><th className="py-3 px-4">{vi.tasks.modal.dueDate}</th><th className="py-3 px-4 text-right">{vi.common.actions}</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTasks.map((t) => {
                  const location = locations.find((loc) => loc.id === t.locationId);
                  const canWork = canWorkOnTask(currentUser, t);
                  return (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 max-w-80"><div className="font-semibold text-slate-900 break-words">{t.title}</div><div className="text-xs text-slate-500 line-clamp-2 break-words">{t.description}</div></td>
                      <td className="py-3 px-4 uppercase text-xs font-bold text-slate-500">{t.type}</td><td className="py-3 px-4"><Badge status={t.priority} size="sm" /></td><td className="py-3 px-4"><Badge status={t.status} size="sm" /></td><td className="py-3 px-4 max-w-48 break-words">{renderTaskAssignee(t)}</td><td className="py-3 px-4 whitespace-nowrap">{formatOperationalDate(t.dueAt, location?.timezone)}</td>
                      <td className="py-3 px-4 text-right">{t.status !== 'completed' && canWork && <button type="button" disabled={mutationPending || !canCompleteTask(t, bookings)} title={taskCompletionBlocker(t, bookings) ?? undefined} onClick={() => setCompletingTask(t)} className="min-h-10 whitespace-nowrap rounded-md bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700">{vi.tasks.complete}</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {completingTask && (
        <Modal isOpen={true} onClose={() => setCompletingTask(null)} title={`${vi.tasks.completionModalTitle}: ${completingTask.title}`} subtitle={vi.screens.tasks.nhapGhiChuHoacKet}>
          <div className="space-y-4">
            {mutationError && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{mutationError}</p>}
            <div><label htmlFor="tasks-view-field-1" className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.completionNote}</label><textarea id="tasks-view-field-1" rows={3} value={completionNote} onChange={(e) => setCompletionNote(e.target.value)} placeholder={vi.screens.tasks.viDuDaKiemTra} className="min-h-28 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500" /></div>
            <div className="flex flex-col-reverse gap-2 pt-2 min-[430px]:flex-row min-[430px]:justify-end"><button type="button" onClick={() => setCompletingTask(null)} className="min-h-11 w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 min-[430px]:w-auto">{vi.common.cancel}</button><button type="button" disabled={mutationPending} onClick={handleCompleteSubmit} className="min-h-11 w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-800 min-[430px]:w-auto">{vi.tasks.finalize}</button></div>
          </div>
        </Modal>
      )}

      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={vi.tasks.createTask} subtitle={canAdministerTaskForm ? vi.screens.tasks.giaoViecChoNhanSu : vi.screens.tasks.taoCongViecDichVu} maxWidth="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label htmlFor="tasks-view-field-2" className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.modal.location}</label><select id="tasks-view-field-2" required value={formData.locationId} onChange={(e) => {
              const locationId = e.target.value;
              const manager = canAssignTaskAtLocation(currentUser, locationId);
              setFormData({ ...formData, locationId, spaceId: '', type: manager ? formData.type : 'guest_service', assignedTo: manager ? '' : currentUser.id });
            }} className={fieldClass}>{locations.filter((loc) => canCreateTaskAtLocation(currentUser, loc.id)).map((loc) => <option key={loc.id} value={loc.id}>{loc.name}</option>)}</select></div>
            <div><label htmlFor="tasks-view-field-3" className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.modal.space}</label><select id="tasks-view-field-3" value={formData.spaceId} onChange={(e) => setFormData({ ...formData, spaceId: e.target.value })} className={fieldClass}><option value="">{vi.screens.tasks.congViecChungTaiDia}</option>{availableSpaces.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}</select></div>
          </div>
          <div><label htmlFor="tasks-view-field-4" className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.modal.taskTitle}</label><input id="tasks-view-field-4" type="text" required value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} placeholder={vi.screens.tasks.viDuHoTroYeu} className={fieldClass} /></div>
          <div><label htmlFor="tasks-view-field-5" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.tasks.moTaCongViec}</label><textarea id="tasks-view-field-5" rows={2} value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} placeholder={vi.screens.tasks.huongDanChiTiet} className="min-h-24 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500" /></div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div><label htmlFor="tasks-view-type" className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.modal.taskType}</label>{canAdministerTaskForm ? <select id="tasks-view-type" value={formData.type} onChange={(e) => setFormData({ ...formData, type: e.target.value as TaskType })} className={fieldClass}><option value="housekeeping">{vi.screens.tasks.veSinhDonDep}</option><option value="maintenance">{vi.roles.maintenance}</option><option value="inspection">{vi.screens.tasks.kiemTraChatLuong}</option><option value="guest_service">{vi.taskTypes.guest_service}</option><option value="setup">{vi.screens.tasks.chuanBiSuKien}</option><option value="other">{vi.taskTypes.other}</option></select> : <div className={`${fieldClass} bg-slate-50 text-slate-600`}>{vi.taskTypes.guest_service}</div>}</div>
            <div><label htmlFor="tasks-view-field-6" className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.modal.priority}</label><select id="tasks-view-field-6" value={formData.priority} onChange={(e) => setFormData({ ...formData, priority: e.target.value as TaskPriority })} className={fieldClass}><option value="low">{vi.statuses.low}</option><option value="normal">{vi.statuses.normal}</option><option value="high">Cao</option><option value="urgent">{vi.statuses.urgent}</option></select></div>
            <div><label htmlFor="tasks-view-assignee" className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.modal.assignee}</label>{canAdministerTaskForm ? <select id="tasks-view-assignee" value={formData.assignedTo} onChange={(e) => setFormData({ ...formData, assignedTo: e.target.value })} className={fieldClass}><option value="">{vi.common.unassigned}</option>{assignablePeople.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select> : <div className={`${fieldClass} bg-slate-50 text-slate-600`}>{currentUser.name}</div>}</div>
          </div>
          <div><label htmlFor="tasks-view-field-7" className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.modal.dueDate}</label><input id="tasks-view-field-7" type="datetime-local" required value={formData.dueAt} onChange={(e) => setFormData({ ...formData, dueAt: e.target.value })} className={fieldClass} /></div>
          <div><label htmlFor="tasks-view-field-8" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.tasks.danhMucKiemTraPhan}</label><input id="tasks-view-field-8" type="text" value={formData.checklistStr} onChange={(e) => setFormData({ ...formData, checklistStr: e.target.value })} placeholder={vi.screens.tasks.buoc1Buoc2} className={fieldClass} /></div>
          <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:flex-row sm:justify-end sm:px-6"><button type="button" onClick={() => setIsModalOpen(false)} className="min-h-11 w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 sm:w-auto">{vi.common.cancel}</button><button disabled={mutationPending} type="submit" className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 sm:w-auto">{vi.tasks.createTask}</button></div>
        </form>
      </Modal>
    </div>
  );
};
