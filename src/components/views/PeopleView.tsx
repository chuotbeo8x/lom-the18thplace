import { useMutation } from '../../hooks/useMutation';
import { hasCapabilityWithLocation, hasCapability } from '../../services/permissionService';
import { assertEditSnapshotCurrent } from '../../services/editSnapshotGuard';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { Modal } from '../common/Modal';
import { vi, getLocalizedStatus } from '../../locales/vi';
import {
  Users,
  Plus,
  Search,
  Building2,
  Shield,
  Phone,
  Mail,
  Edit2,
  Check,
} from 'lucide-react';
import { Person, PersonRole } from '../../types';

export const PeopleView: React.FC = () => {
  const { organization, currentUser, people, locations, currentLocationId, addPerson, updatePerson, provisionStaff, resetStaffPassword } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();


  const [loginEnabled, setLoginEnabled] = useState(false);
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const closeModal = () => { if (!mutationPending) { setIsModalOpen(false); setTemporaryPassword(''); } };

  const [searchQuery, setSearchQuery] = useState('');
  const [filterRole, setFilterRole] = useState<string>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    status: 'active' as Person['status'],
    roles: ['housekeeping'] as PersonRole[],
    assignedLocationIds: [] as string[],
    availabilityNote: '',
  });

  const allRoles: PersonRole[] = [
    'owner',
    'admin',
    'location_manager',
    'reception',
    'housekeeping',
    'maintenance',
    'security',
    'accountant',
    'collaborator',
  ];

  const roleLabels: Record<PersonRole, string> = {
    owner: 'Chủ sở hữu',
    admin: 'Quản trị viên',
    location_manager: 'Quản lý địa điểm',
    reception: 'Lễ tân',
    housekeeping: 'Vệ sinh / Buồng phòng',
    maintenance: 'Kỹ thuật / Bảo trì',
    security: 'Bảo vệ',
    accountant: 'Kế toán',
    collaborator: 'Cộng tác viên',
  };

  const scopePeople = currentLocationId
    ? people.filter((p) => p.assignedLocationIds.includes(currentLocationId))
    : people;

  const filteredPeople = scopePeople.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.phone.includes(searchQuery);
    const matchesRole = filterRole === 'all' || p.roles.includes(filterRole as PersonRole);

    return matchesSearch && matchesRole;
  });

  const handleOpenCreateModal = () => {
    setLoginEnabled(false); setTemporaryPassword('');
    setEditingPerson(null);
    setFormData({
      name: '',
      email: '',
      phone: '',
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
      status: 'active',
      roles: ['housekeeping'],
      assignedLocationIds: currentLocationId ? [currentLocationId] : [locations[0]?.id || ''],
      availabilityNote: 'Sẵn sàng theo ca chuẩn',
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (p: Person) => {
    setLoginEnabled(false); setTemporaryPassword('');
    setEditingPerson(p);
    setFormData({
      name: p.name,
      email: p.email,
      phone: p.phone,
      avatar: p.avatar || '',
      status: p.status,
      roles: p.roles,
      assignedLocationIds: p.assignedLocationIds,
      availabilityNote: p.availabilityNote || '',
    });
    setIsModalOpen(true);
  };

  const handleRoleToggle = (role: PersonRole) => {
    setFormData((prev) => {
      if (prev.roles.includes(role)) {
        if (prev.roles.length === 1) return prev; // Keep at least one
        return { ...prev, roles: prev.roles.filter((r) => r !== role) };
      } else {
        return { ...prev, roles: [...prev.roles, role] };
      }
    });
  };

  const handleLocationToggle = (locId: string) => {
    setFormData((prev) => {
      if (prev.assignedLocationIds.includes(locId)) {
        return { ...prev, assignedLocationIds: prev.assignedLocationIds.filter((id) => id !== locId) };
      } else {
        return { ...prev, assignedLocationIds: [...prev.assignedLocationIds, locId] };
      }
    });
  };

  const handleSubmit = (e: React.FormEvent) => runMutation(async () => {
    e.preventDefault();
    if (!formData.name || (loginEnabled && !formData.email)) return;

    if (editingPerson) {
      assertEditSnapshotCurrent(editingPerson, people.find((person) => person.id === editingPerson.id), 'Hồ sơ nhân sự');
    }

    if (loginEnabled) {
      await provisionStaff({organizationId: organization.id, ...formData, ...(editingPerson ? {id: editingPerson.id} : {})}, temporaryPassword);
    } else if (editingPerson) {
      await updatePerson({
        ...editingPerson,
        ...formData,
      });
    } else {
      await addPerson({
        organizationId: organization.id,
        ...formData,
        roles: [], // Profile only: do not silently create an invitation.
      });
    }
    setTemporaryPassword('');
    setIsModalOpen(false);
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {mutationError && <p role="alert" className="text-sm text-red-600 break-words">{mutationError}</p>}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0 font-bold">
            <Users className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{vi.people.title}</h1>
            <p className="text-xs text-slate-500 mt-0.5 break-words">
              Quản lý đội ngũ nhân sự, phân công địa điểm và vai trò vận hành ({filteredPeople.length} nhân sự)
            </p>
          </div>
        </div>
        <button
          disabled={mutationPending || !(hasCapability(currentUser, 'managePeople'))} onClick={handleOpenCreateModal}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors shrink-0 sm:w-auto"
        >
          <Plus className="w-4 h-4" /> {vi.people.addPerson}
        </button>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input aria-label={vi.people.searchPlaceholder}
              type="text"
              placeholder={vi.people.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-11 w-full pl-9 pr-3 py-2 text-base sm:text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-slate-50/50"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <select
              aria-label="Lọc theo vai trò"
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value)}
              className="min-h-11 w-full px-3 py-2 text-base sm:w-auto sm:text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-white"
            >
              <option value="all">{vi.filters.allRoles}</option>
              {allRoles.map((r) => (
                <option key={r} value={r}>
                  {roleLabels[r]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* People Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
        {filteredPeople.map((person) => {
          const assignedLocs = locations.filter((l) => person.assignedLocationIds.includes(l.id));

          return (
            <div
              key={person.id}
              className="min-w-0 bg-white rounded-xl border border-slate-200 shadow-2xs p-4 sm:p-5 flex flex-col justify-between hover:border-slate-300 transition-all space-y-4"
            >
              <div className="min-w-0 space-y-3">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    {person.avatar ? (
                      <img src={person.avatar} alt="" className="w-10 h-10 shrink-0 rounded-full object-cover border border-slate-200" />
                    ) : (
                      <div className="w-10 h-10 shrink-0 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center">
                        {person.name[0]}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-900 text-sm leading-tight break-words">{person.name}</h3>
                      <p className="text-[11px] text-slate-400 mt-0.5 break-all">{person.email}</p>
                    </div>
                  </div>
                  <div className="shrink-0"><Badge status={person.status} size="sm" /></div>
                </div>

                {/* Roles Tags */}
                <div className="flex flex-wrap gap-1">
                  {person.roles.map((r) => (
                    <span
                      key={r}
                      className="text-[10px] uppercase font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-100"
                    >
                      {roleLabels[r] || r}
                    </span>
                  ))}
                </div>

                {/* Contact & Availability */}
                <div className="min-w-0 text-xs text-slate-600 space-y-1 pt-1">
                  <div className="flex min-w-0 items-start gap-1.5 text-slate-500">
                    <Phone className="w-3.5 h-3.5 shrink-0 mt-px text-slate-400" /> <span className="min-w-0 break-all">{person.phone}</span>
                  </div>
                  {person.availabilityNote && (
                    <div className="text-[11px] text-slate-500 italic bg-slate-50 p-2 rounded break-words">
                      "{person.availabilityNote}"
                    </div>
                  )}
                </div>

                {/* Assigned Locations */}
                <div className="pt-2 border-t border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    {vi.people.assignedLocations} ({assignedLocs.length})
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {assignedLocs.map((loc) => (
                      <span key={loc.id} className="max-w-full break-words text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                        {loc.name}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Action Footer */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-end">
                <button
                  disabled={mutationPending || !(hasCapability(currentUser, 'managePeople') && (currentUser.roles.includes('owner') || !person.roles.some(r => r === 'owner' || r === 'admin')))} onClick={() => handleOpenEditModal(person)}
                  className="min-h-11 w-full px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-colors sm:w-auto"
                >
                  <Edit2 className="w-3.5 h-3.5 shrink-0" /> <span>{vi.people.editProfile}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal: Add or Edit Personnel */}
      <Modal
        isOpen={isModalOpen}
        onClose={closeModal}
        title={editingPerson ? vi.people.modal.editTitle : vi.people.addPerson}
        subtitle="Thiết lập thông tin liên hệ, vai trò và quyền truy cập địa điểm"
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600 break-words">{mutationError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="people-view-field-1" className="block text-xs font-semibold text-slate-700 mb-1">{vi.people.modal.fullName}</label>
              <input id="people-view-field-1"
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Ví dụ: Nguyễn Văn A"
                className="min-h-11 w-full px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>

            <div>
              <label htmlFor="people-view-field-2" className="block text-xs font-semibold text-slate-700 mb-1">{loginEnabled ? 'Email đăng nhập' : vi.people.modal.email}</label>
              <input id="people-view-field-2"
                type="email"
                required={loginEnabled}
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="nguyenvana@nexusops.com"
                className="min-h-11 w-full px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="people-view-field-3" className="block text-xs font-semibold text-slate-700 mb-1">{vi.people.modal.phone}</label>
              <input id="people-view-field-3"
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="0901 234 567"
                className="min-h-11 w-full px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>

            <div>
              <label htmlFor="people-view-field-4" className="block text-xs font-semibold text-slate-700 mb-1">{vi.people.modal.status}</label>
              <select id="people-view-field-4"
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                className="min-h-11 w-full px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="active">Đang hoạt động</option>
                <option value="inactive">Tạm ngưng</option>
                <option value="on_leave">Đang nghỉ phép</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 border border-slate-200 rounded-lg p-3">
            <label className="flex min-h-10 items-center gap-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={loginEnabled} disabled={mutationPending} onChange={e => {setLoginEnabled(e.target.checked); setTemporaryPassword('');}} className="h-5 w-5 shrink-0" />
              <span className="break-words">Cho phép đăng nhập {editingPerson ? '(cấp mới / khôi phục quyền)' : ''}</span>
            </label>
            {(loginEnabled || editingPerson) && <>
              <label htmlFor="staff-password" className="block text-xs">Mật khẩu tạm{!loginEnabled ? ' (chỉ nhập khi đặt lại)' : ''}</label>
              <input id="staff-password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required={loginEnabled} value={temporaryPassword} onChange={e => setTemporaryPassword(e.target.value)} className="min-h-11 w-full px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden" />
              <p className="text-xs text-slate-500 break-words">Từ 12 ký tự. Bạn tự giao email và mật khẩu cho nhân sự; không cần email kích hoạt. Đây là mật khẩu tạm: nhân sự sẽ phải đặt mật khẩu riêng ở lần đăng nhập tiếp theo, kể cả sau khi bạn đặt lại mật khẩu.</p>
            </>}
            {editingPerson && <button type="button" disabled={mutationPending || temporaryPassword.length < 12} onClick={() => runMutation(async () => { await resetStaffPassword(editingPerson, temporaryPassword); setTemporaryPassword(''); setIsModalOpen(false); })} className="min-h-11 w-full rounded-lg px-2 py-2 text-left text-xs font-semibold text-indigo-700 disabled:opacity-50 sm:w-auto">Đặt lại mật khẩu tài khoản đã liên kết</button>}
          </div>

          {(editingPerson || loginEnabled) && <>
          {/* Roles Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {vi.people.modal.roles} (Có thể chọn nhiều)
            </label>
            <div className="flex flex-wrap gap-2 p-2 border border-slate-200 rounded-lg bg-slate-50/50">
              {allRoles.map((role) => {
                const isSelected = formData.roles.includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    disabled={!currentUser.roles.includes('owner') && (role === 'owner' || role === 'admin')} onClick={() => handleRoleToggle(role)}
                    className={`min-h-10 px-2.5 py-2 sm:min-h-0 sm:py-1 text-xs rounded-md font-semibold border transition-all ${
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {roleLabels[role]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Assigned Locations Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.people.modal.assignedLocations}</label>
            <div className="space-y-1.5 p-2 border border-slate-200 rounded-lg max-h-40 overflow-y-auto overscroll-contain bg-slate-50/50">
              {locations.map((loc) => {
                const isAssigned = formData.assignedLocationIds.includes(loc.id);
                return (
                  <label key={loc.id} className="flex min-h-10 items-center gap-2 rounded px-2 text-xs text-slate-700 cursor-pointer hover:bg-white">
                    <input
                      type="checkbox"
                      checked={isAssigned}
                      onChange={() => handleLocationToggle(loc.id)}
                      className="rounded text-indigo-600 focus:ring-indigo-500 w-5 h-5 shrink-0"
                    />
                    <span className="min-w-0 break-words">{loc.name} ({loc.code})</span>
                  </label>
                );
              })}
            </div>
          </div>

          </>}

          <div>
            <label htmlFor="people-view-field-5" className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú ca làm việc / Lịch trình</label>
            <input id="people-view-field-5"
              type="text"
              value={formData.availabilityNote}
              onChange={(e) => setFormData({ ...formData, availabilityNote: e.target.value })}
              placeholder="Ví dụ: Có mặt Thứ 2 - Thứ 5 tại Villa Pinecrest"
              className="min-h-11 w-full px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
            />
          </div>

          <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white/95 px-4 pb-1 pt-3 backdrop-blur-sm sm:static sm:mx-0 sm:flex-row sm:justify-end sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-4 sm:backdrop-blur-none">
            <button
              type="button"
              onClick={closeModal}
              className="min-h-11 w-full px-4 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50 sm:w-auto"
            >
              {vi.common.cancel}
            </button>
            <button
              disabled={mutationPending} type="submit"
              className="min-h-11 w-full px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs disabled:opacity-50 sm:w-auto"
            >
              {vi.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
