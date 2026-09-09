import { useMutation } from '../../hooks/useMutation';
import { hasCapabilityWithLocation, hasCapability } from '../../services/permissionService';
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
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{vi.people.title}</h1>
          <p className="text-xs text-slate-500 mt-1">
            Quản lý đội ngũ nhân sự, phân công địa điểm và vai trò vận hành ({filteredPeople.length} nhân sự)
          </p>
        </div>
        <button
          disabled={mutationPending || !(hasCapability(currentUser, 'managePeople'))} onClick={handleOpenCreateModal}
          className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" /> {vi.people.addPerson}
        </button>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder={vi.people.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-slate-50/50"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <select
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-white"
            >
              <option value="all">Tất cả vai trò</option>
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
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredPeople.map((person) => {
          const assignedLocs = locations.filter((l) => person.assignedLocationIds.includes(l.id));

          return (
            <div
              key={person.id}
              className="bg-white rounded-xl border border-slate-200 shadow-2xs p-5 flex flex-col justify-between hover:border-slate-300 transition-all space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    {person.avatar ? (
                      <img src={person.avatar} className="w-10 h-10 rounded-full object-cover border border-slate-200" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center">
                        {person.name[0]}
                      </div>
                    )}
                    <div>
                      <h3 className="font-bold text-slate-900 text-sm leading-tight">{person.name}</h3>
                      <p className="text-[11px] text-slate-400 mt-0.5">{person.email}</p>
                    </div>
                  </div>
                  <Badge status={person.status} size="sm" />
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
                <div className="text-xs text-slate-600 space-y-1 pt-1">
                  <div className="flex items-center gap-1.5 text-slate-500">
                    <Phone className="w-3.5 h-3.5 text-slate-400" /> {person.phone}
                  </div>
                  {person.availabilityNote && (
                    <div className="text-[11px] text-slate-500 italic bg-slate-50 p-2 rounded">
                      "{person.availabilityNote}"
                    </div>
                  )}
                </div>

                {/* Assigned Locations */}
                <div className="pt-2 border-t border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Địa điểm quản lý ({assignedLocs.length})
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {assignedLocs.map((loc) => (
                      <span key={loc.id} className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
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
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
                >
                  <Edit2 className="w-3.5 h-3.5" /> Chỉnh sửa hồ sơ & vai trò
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
        title={editingPerson ? 'Chỉnh sửa hồ sơ nhân sự' : vi.people.addPerson}
        subtitle="Thiết lập thông tin liên hệ, vai trò và quyền truy cập địa điểm"
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.people.modal.fullName}</label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Ví dụ: Nguyễn Văn A"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{loginEnabled ? 'Email đăng nhập' : vi.people.modal.email}</label>
              <input
                type="email"
                required={loginEnabled}
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="nguyenvana@nexusops.com"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.people.modal.phone}</label>
              <input
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="0901 234 567"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.people.modal.status}</label>
              <select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="active">Đang hoạt động</option>
                <option value="inactive">Tạm ngưng</option>
                <option value="on_leave">Đang nghỉ phép</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 border border-slate-200 rounded-lg p-3">
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={loginEnabled} disabled={mutationPending} onChange={e => {setLoginEnabled(e.target.checked); setTemporaryPassword('');}} />
              Cho phép đăng nhập {editingPerson ? '(cấp mới / khôi phục quyền)' : ''}
            </label>
            {(loginEnabled || editingPerson) && <>
              <label htmlFor="staff-password" className="block text-xs">Mật khẩu tạm{!loginEnabled ? ' (chỉ nhập khi đặt lại)' : ''}</label>
              <input id="staff-password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required={loginEnabled} value={temporaryPassword} onChange={e => setTemporaryPassword(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg" />
              <p className="text-xs text-slate-500">Từ 12 ký tự. Bạn tự giao email và mật khẩu cho nhân sự; không cần email kích hoạt.</p>
            </>}
            {editingPerson && <button type="button" disabled={mutationPending || temporaryPassword.length < 12} onClick={() => runMutation(async () => { await resetStaffPassword(editingPerson, temporaryPassword); setTemporaryPassword(''); setIsModalOpen(false); })} className="text-xs font-semibold text-indigo-700 disabled:opacity-50">Đặt lại mật khẩu tài khoản đã liên kết</button>}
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
                    className={`px-2.5 py-1 text-xs rounded-md font-semibold border transition-all ${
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
            <div className="space-y-1.5 p-2 border border-slate-200 rounded-lg max-h-32 overflow-y-auto bg-slate-50/50">
              {locations.map((loc) => {
                const isAssigned = formData.assignedLocationIds.includes(loc.id);
                return (
                  <label key={loc.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isAssigned}
                      onChange={() => handleLocationToggle(loc.id)}
                      className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                    />
                    <span>{loc.name} ({loc.code})</span>
                  </label>
                );
              })}
            </div>
          </div>

          </>}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú ca làm việc / Lịch trình</label>
            <input
              type="text"
              value={formData.availabilityNote}
              onChange={(e) => setFormData({ ...formData, availabilityNote: e.target.value })}
              placeholder="Ví dụ: Có mặt Thứ 2 - Thứ 5 tại Villa Pinecrest"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
            />
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={closeModal}
              className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              {vi.common.cancel}
            </button>
            <button
              disabled={mutationPending} type="submit"
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs"
            >
              {vi.common.save}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

