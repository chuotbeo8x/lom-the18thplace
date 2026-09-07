import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { Modal } from '../common/Modal';
import { vi } from '../../locales/vi';
import { Plus, Search, Phone, Edit2 } from 'lucide-react';
import { Person, PersonRole } from '../../types';
import { hasCapability } from '../../services/permissionService';

export const PeopleView: React.FC = () => {
  const { organization, people, locations, currentLocationId, currentUser, addPerson, updatePerson } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [filterRole, setFilterRole] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    avatar: '',
    status: 'active' as Person['status'],
    roles: ['housekeeping'] as PersonRole[],
    assignedLocationIds: [] as string[],
    availabilityNote: '',
  });

  const isOwner = currentUser.roles.includes('owner');
  const canManagePeople = hasCapability(currentUser, 'managePeople');

  const allRoles: PersonRole[] = [
    'owner', 'admin', 'location_manager', 'reception', 'housekeeping',
    'maintenance', 'security', 'accountant', 'collaborator',
  ];
  const assignableRoles = isOwner ? allRoles : allRoles.filter((role) => role !== 'owner' && role !== 'admin');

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
    ? people.filter((person) => person.assignedLocationIds.includes(currentLocationId))
    : people;

  const filteredPeople = scopePeople.filter((person) => {
    const query = searchQuery.toLowerCase();
    const matchesSearch = person.name.toLowerCase().includes(query)
      || person.email.toLowerCase().includes(query)
      || person.phone.includes(searchQuery);
    const matchesRole = filterRole === 'all' || person.roles.includes(filterRole as PersonRole);
    return matchesSearch && matchesRole;
  });

  const canEditPerson = (person: Person) => {
    if (!canManagePeople) return false;
    if (isOwner) return true;
    return !person.roles.some((role) => role === 'owner' || role === 'admin');
  };

  const handleOpenCreateModal = () => {
    if (!canManagePeople) return;
    setSubmitError(null);
    setEditingPerson(null);
    setFormData({
      name: '',
      email: '',
      phone: '',
      avatar: '',
      status: 'active',
      roles: ['housekeeping'],
      assignedLocationIds: currentLocationId
        ? [currentLocationId]
        : (locations[0]?.id ? [locations[0].id] : []),
      availabilityNote: '',
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (person: Person) => {
    if (!canEditPerson(person)) return;
    setSubmitError(null);
    setEditingPerson(person);
    setFormData({
      name: person.name,
      email: person.email,
      phone: person.phone,
      avatar: person.avatar || '',
      status: person.status,
      roles: person.roles.length > 0 ? person.roles : ['housekeeping'],
      assignedLocationIds: person.assignedLocationIds,
      availabilityNote: person.availabilityNote || '',
    });
    setIsModalOpen(true);
  };

  const handleRoleToggle = (role: PersonRole) => {
    if (!assignableRoles.includes(role)) return;
    setFormData((previous) => {
      if (previous.roles.includes(role)) {
        if (previous.roles.length === 1) return previous;
        return { ...previous, roles: previous.roles.filter((item) => item !== role) };
      }
      return { ...previous, roles: [...previous.roles, role] };
    });
  };

  const handleLocationToggle = (locationId: string) => {
    setFormData((previous) => ({
      ...previous,
      assignedLocationIds: previous.assignedLocationIds.includes(locationId)
        ? previous.assignedLocationIds.filter((id) => id !== locationId)
        : [...previous.assignedLocationIds, locationId],
    }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManagePeople || !formData.name.trim() || !formData.email.trim()) return;
    setSaving(true);
    setSubmitError(null);
    try {
      if (editingPerson) {
        await updatePerson({ ...editingPerson, ...formData });
      } else {
        await addPerson({ organizationId: organization.id, ...formData });
      }
      setIsModalOpen(false);
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : 'Không thể lưu nhân sự và quyền truy cập.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{vi.people.title}</h1>
          <p className="text-xs text-slate-500 mt-1">
            Quản lý hồ sơ nhân sự, vai trò và phạm vi địa điểm ({filteredPeople.length} nhân sự)
          </p>
        </div>
        {canManagePeople && (
          <button
            onClick={handleOpenCreateModal}
            className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" /> {vi.people.addPerson}
          </button>
        )}
      </div>

      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder={vi.people.searchPlaceholder}
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-slate-50/50"
            />
          </div>
          <select
            value={filterRole}
            onChange={(event) => setFilterRole(event.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-white"
          >
            <option value="all">Tất cả vai trò</option>
            {allRoles.map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredPeople.map((person) => {
          const assignedLocations = locations.filter((location) => person.assignedLocationIds.includes(location.id));
          return (
            <div key={person.id} className="bg-white rounded-xl border border-slate-200 shadow-2xs p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    {person.avatar ? (
                      <img src={person.avatar} alt={person.name} className="w-10 h-10 rounded-full object-cover border border-slate-200" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center">{person.name[0]}</div>
                    )}
                    <div>
                      <h3 className="font-bold text-slate-900 text-sm leading-tight">{person.name}</h3>
                      <p className="text-[11px] text-slate-400 mt-0.5">{person.email}</p>
                    </div>
                  </div>
                  <Badge status={person.status} size="sm" />
                </div>

                <div className="flex flex-wrap gap-1">
                  {person.roles.length === 0 ? (
                    <span className="text-[10px] bg-amber-50 text-amber-700 px-2 py-0.5 rounded border border-amber-100">Chờ kích hoạt quyền truy cập</span>
                  ) : person.roles.map((role) => (
                    <span key={role} className="text-[10px] uppercase font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-100">{roleLabels[role]}</span>
                  ))}
                </div>

                <div className="text-xs text-slate-600 space-y-1 pt-1">
                  <div className="flex items-center gap-1.5 text-slate-500"><Phone className="w-3.5 h-3.5 text-slate-400" /> {person.phone || '—'}</div>
                  {person.availabilityNote && <div className="text-[11px] text-slate-500 italic bg-slate-50 p-2 rounded">{person.availabilityNote}</div>}
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Địa điểm được gán ({assignedLocations.length})</span>
                  <div className="flex flex-wrap gap-1">
                    {assignedLocations.map((location) => (
                      <span key={location.id} className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded">{location.name}</span>
                    ))}
                  </div>
                </div>
              </div>

              {canEditPerson(person) && (
                <div className="pt-3 border-t border-slate-100 flex items-center justify-end">
                  <button onClick={() => handleOpenEditModal(person)} className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors">
                    <Edit2 className="w-3.5 h-3.5" /> Chỉnh sửa hồ sơ & quyền
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingPerson ? 'Chỉnh sửa hồ sơ nhân sự' : vi.people.addPerson}
        subtitle="Vai trò và địa điểm sẽ được lưu vào membership; người chưa có tài khoản sẽ nhận quyền khi đăng nhập đúng email."
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.people.modal.fullName}</label>
              <input type="text" required value={formData.name} onChange={(event) => setFormData({ ...formData, name: event.target.value })} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.people.modal.email}</label>
              <input type="email" required value={formData.email} onChange={(event) => setFormData({ ...formData, email: event.target.value })} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.people.modal.phone}</label>
              <input type="tel" value={formData.phone} onChange={(event) => setFormData({ ...formData, phone: event.target.value })} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.people.modal.status}</label>
              <select value={formData.status} onChange={(event) => setFormData({ ...formData, status: event.target.value as Person['status'] })} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden">
                <option value="active">Đang hoạt động</option>
                <option value="inactive">Tạm ngưng</option>
                <option value="on_leave">Đang nghỉ phép</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.people.modal.roles} (Có thể chọn nhiều)</label>
            <div className="flex flex-wrap gap-2 p-2 border border-slate-200 rounded-lg bg-slate-50/50">
              {assignableRoles.map((role) => {
                const selected = formData.roles.includes(role);
                return (
                  <button key={role} type="button" onClick={() => handleRoleToggle(role)} className={`px-2.5 py-1 text-xs rounded-md font-semibold border transition-all ${selected ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200'}`}>
                    {roleLabels[role]}
                  </button>
                );
              })}
            </div>
            {!isOwner && <p className="text-[11px] text-slate-500 mt-1">Chỉ Owner có thể cấp vai trò Owner hoặc Admin.</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.people.modal.assignedLocations}</label>
            <div className="space-y-1.5 p-2 border border-slate-200 rounded-lg max-h-36 overflow-y-auto bg-slate-50/50">
              {locations.map((location) => (
                <label key={location.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={formData.assignedLocationIds.includes(location.id)} onChange={() => handleLocationToggle(location.id)} className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4" />
                  <span>{location.name} ({location.code})</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú ca làm việc / Lịch trình</label>
            <input type="text" value={formData.availabilityNote} onChange={(event) => setFormData({ ...formData, availabilityNote: event.target.value })} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden" />
          </div>

          {submitError && <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg p-2">{submitError}</p>}

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
            <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50">{vi.common.cancel}</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold shadow-2xs">{saving ? 'Đang lưu…' : vi.common.save}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
