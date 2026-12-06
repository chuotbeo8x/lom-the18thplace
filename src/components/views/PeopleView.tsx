import { useMutation } from '../../hooks/useMutation';
import { hasCapabilityWithLocation, hasCapability } from '../../services/permissionService';
import { assertEditSnapshotCurrent } from '../../services/editSnapshotGuard';
import { sanitizeImageUrl } from '../../services/imageUrl';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { EmptyState } from '../common/EmptyState';
import { Modal } from '../common/Modal';
import { Notice, type NoticeMessage } from '../common/Notice';
import { SearchableSelect } from '../common/SearchableSelect';
import { vi } from '../../locales/vi';
import {
  Users,
  Plus,
  Search,
  Phone,
  Edit2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { Person, PersonRole } from '../../types';

export const PeopleView: React.FC = () => {
  const { organization, currentUser, people, locations, currentLocationId, addPerson, updatePerson, provisionStaff, resetStaffPassword, deactivateStaff } = useApp();
  const { runMutation, mutationPending, mutationError, clearError } = useMutation();

  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [loginEnabled, setLoginEnabled] = useState(false);
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<'deactivate' | 'reset_password' | null>(null);
  const closeModal = () => {
    if (!mutationPending) {
      clearError();
      setIsModalOpen(false);
      setTemporaryPassword('');
      setShowPassword(false);
    }
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [filterRole, setFilterRole] = useState<string>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);

  // Form State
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
    owner: vi.roles.owner,
    admin: vi.roles.admin,
    location_manager: vi.screens.people.quanLyDiaDiem,
    reception: vi.roles.reception,
    housekeeping: vi.screens.people.veSinhBuongPhong,
    maintenance: vi.screens.people.kyThuatBaoTri,
    security: vi.roles.security,
    accountant: vi.roles.accountant,
    collaborator: vi.roles.collaborator,
  };

  const scopePeople = currentLocationId
    ? people.filter((p) =>
        p.roles.includes('owner') ||
        p.roles.includes('admin') ||
        p.assignedLocationIds.includes(currentLocationId)
      )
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
    clearError();
    setLoginEnabled(false);
    setTemporaryPassword('');
    setShowPassword(false);
    setEditingPerson(null);
    setFormData({
      name: '',
      email: '',
      phone: '',
      avatar: '',
      status: 'active',
      roles: ['housekeeping'],
      assignedLocationIds: currentLocationId ? [currentLocationId] : (locations[0]?.id ? [locations[0].id] : []),
      availabilityNote: vi.screens.people.sanSangTheoCaChuan,
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (p: Person) => {
    clearError();
    setLoginEnabled(false);
    setTemporaryPassword('');
    setShowPassword(false);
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

  const executeSave = async () => {
    let message = vi.screens.people.daCapNhatNhanSu;
    let saved = false;
    const ok = await runMutation(async () => {
      if (!formData.name || (loginEnabled && !formData.email)) return;
      if (loginEnabled && new TextEncoder().encode(temporaryPassword).length > 72) {
        throw new Error(vi.screens.auth.matKhauToiDa72Byte);
      }

      const cleanLocationIds = formData.assignedLocationIds.filter(Boolean);
      const safeAvatar = sanitizeImageUrl(formData.avatar) || '';

      if (editingPerson) {
        assertEditSnapshotCurrent(editingPerson, people.find((person) => person.id === editingPerson.id), vi.screens.people.hoSoNhanSu);
      }

      if (loginEnabled) {
        const effectiveRoles = formData.roles.length > 0 ? formData.roles : (['housekeeping'] as PersonRole[]);
        await provisionStaff(
          {
            organizationId: organization.id,
            ...formData,
            avatar: safeAvatar,
            roles: effectiveRoles,
            assignedLocationIds: cleanLocationIds,
            ...(editingPerson ? { id: editingPerson.id } : {}),
          },
          temporaryPassword
        );
        message = vi.screens.people.daCapTaiKhoan;
      } else if (editingPerson) {
        const isDeactivating = formData.status === 'inactive' && editingPerson.status !== 'inactive';
        if (isDeactivating && editingPerson.id === currentUser.id) {
          throw new Error(vi.screens.people.tuNgungTaiKhoanKhongDuoc);
        }
        if (isDeactivating && editingPerson.roles.length > 0 && deactivateStaff) {
          const profileChanged =
            formData.name !== editingPerson.name ||
            formData.email !== editingPerson.email ||
            formData.phone !== editingPerson.phone ||
            safeAvatar !== (editingPerson.avatar || '') ||
            formData.availabilityNote !== (editingPerson.availabilityNote || '');
          if (profileChanged) {
            await updatePerson({
              ...editingPerson,
              ...formData,
              status: editingPerson.status,
              avatar: safeAvatar,
              assignedLocationIds: cleanLocationIds,
            });
          }
          await deactivateStaff(editingPerson);
          message = vi.screens.people.daKhoaTaiKhoan;
        } else {
          await updatePerson({
            ...editingPerson,
            ...formData,
            avatar: safeAvatar,
            assignedLocationIds: cleanLocationIds,
          });
          message = vi.screens.people.daCapNhatNhanSu;
        }
      } else {
        await addPerson({
          organizationId: organization.id,
          ...formData,
          avatar: safeAvatar,
          assignedLocationIds: cleanLocationIds,
          roles: [], // Profile only: do not silently create an invitation.
        });
        message = vi.screens.people.daThemNhanSu;
      }
      saved = true;
      setPendingConfirm(null);
      setTemporaryPassword('');
      setShowPassword(false);
      setIsModalOpen(false);
    });
    if (ok && saved) {
      setNotice({ tone: 'success', text: message });
    } else if (!ok) {
      setPendingConfirm(null);
    }
  };

  const executeResetPassword = async () => {
    if (!editingPerson) return;
    let saved = false;
    const ok = await runMutation(async () => {
      assertEditSnapshotCurrent(
        editingPerson,
        people.find((person) => person.id === editingPerson.id),
        vi.screens.people.hoSoNhanSu,
      );
      await resetStaffPassword(editingPerson, temporaryPassword);
      saved = true;
      setPendingConfirm(null);
      setTemporaryPassword('');
      setShowPassword(false);
      setIsModalOpen(false);
    });
    if (ok && saved) {
      setNotice({ tone: 'success', text: vi.screens.people.daDatLaiMatKhau });
    } else if (!ok) {
      setPendingConfirm(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || (loginEnabled && !formData.email)) return;
    if (loginEnabled && new TextEncoder().encode(temporaryPassword).length > 72) {
      void runMutation(async () => {
        throw new Error(vi.screens.auth.matKhauToiDa72Byte);
      });
      return;
    }

    const isDeactivating =
      !loginEnabled &&
      Boolean(editingPerson) &&
      formData.status === 'inactive' &&
      editingPerson?.status !== 'inactive' &&
      (editingPerson?.roles.length ?? 0) > 0;

    if (isDeactivating) {
      if (editingPerson?.id === currentUser.id) {
        void runMutation(async () => {
          throw new Error(vi.screens.people.tuNgungTaiKhoanKhongDuoc);
        });
        return;
      }
      clearError();
      setPendingConfirm('deactivate');
      return;
    }

    void executeSave();
  };

  const hasOpenModal = isModalOpen || Boolean(pendingConfirm);
  const canManagePeople = hasCapability(currentUser, 'managePeople');
  const isFiltered = Boolean(searchQuery.trim() || filterRole !== 'all');
  const requiresLocation = !formData.roles.some((r) => r === 'owner' || r === 'admin');

  return (
    <div className="space-y-6 pb-12">
      {mutationError && !hasOpenModal && <p role="alert" className="text-sm text-rose-700 break-words">{mutationError}</p>}
      <Notice notice={notice} onDismiss={() => setNotice(null)} />
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
            <Users aria-hidden="true" className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{vi.people.title}</h1>
            <p className="text-xs tabular-nums text-slate-600 mt-0.5 break-words">{vi.screens.people.quanLyDoiNguNhan}{filteredPeople.length}{vi.screens.people.nhanSu}</p>
          </div>
        </div>
        <button
          type="button"
          disabled={mutationPending || !canManagePeople} onClick={handleOpenCreateModal}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors shrink-0 disabled:opacity-50 sm:w-auto cursor-pointer"
        >
          <Plus aria-hidden="true" className="w-4 h-4" /> {vi.people.addPerson}
        </button>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search aria-hidden="true" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" />
            <input aria-label={vi.people.searchPlaceholder}
              type="text"
              placeholder={vi.people.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-11 w-full pl-9 pr-3 py-2 text-base sm:text-xs border border-slate-200 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 bg-slate-50/50"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <SearchableSelect
              aria-label={vi.screens.people.locTheoVaiTro}
              value={filterRole}
              onChange={(val) => setFilterRole(val)}
              options={[
                { value: 'all', label: vi.filters.allRoles },
                ...allRoles.map((r) => ({ value: r, label: roleLabels[r] })),
              ]}
              className="min-h-11 w-full px-3 py-2 text-base sm:w-auto sm:text-xs border border-slate-200 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 bg-white"
            />
          </div>
        </div>
      </div>

      {/* People Cards Grid */}
      {filteredPeople.length === 0 ? (
        <EmptyState
          title={vi.empty.noPeople}
          isFiltered={scopePeople.length > 0 && isFiltered}
          onClearFilters={() => {
            setSearchQuery('');
            setFilterRole('all');
          }}
          actionLabel={canManagePeople ? vi.people.addPerson : undefined}
          onAction={canManagePeople ? handleOpenCreateModal : undefined}
        />
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4 sm:gap-6">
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
                    {sanitizeImageUrl(person.avatar) ? (
                      <img src={sanitizeImageUrl(person.avatar)} alt="" referrerPolicy="no-referrer" className="w-10 h-10 shrink-0 rounded-full object-cover border border-slate-200" />
                    ) : (
                      <div className="w-10 h-10 shrink-0 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center">
                        {person.name[0]}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h2 className="font-bold text-slate-900 text-sm leading-tight break-words">{person.name}</h2>
                      <p className="text-xs text-slate-600 mt-0.5 break-all">{person.email}</p>
                    </div>
                  </div>
                  <div className="shrink-0"><Badge status={person.status} size="sm" /></div>
                </div>

                {/* Roles Tags */}
                <div className="flex flex-wrap gap-1">
                  {person.roles.map((r) => (
                    <span
                      key={r}
                      className="text-xs uppercase font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-100"
                    >
                      {roleLabels[r] || r}
                    </span>
                  ))}
                </div>

                {/* Contact & Availability */}
                <div className="min-w-0 text-xs text-slate-600 space-y-1 pt-1">
                  <div className="flex min-w-0 items-start gap-1.5 text-slate-600">
                    <Phone aria-hidden="true" className="w-3.5 h-3.5 shrink-0 mt-px text-slate-600" /> <span className="min-w-0 break-all">{person.phone}</span>
                  </div>
                  {person.availabilityNote && (
                    <div className="text-xs text-slate-600 italic bg-slate-50 p-2 rounded break-words">
                      "{person.availabilityNote}"
                    </div>
                  )}
                </div>

                {/* Assigned Locations */}
                <div className="pt-2 border-t border-slate-100">
                  <span className="text-xs font-bold tabular-nums text-slate-600 uppercase tracking-wider block mb-1">
                    {vi.people.assignedLocations} ({assignedLocs.length})
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {assignedLocs.map((loc) => (
                      <span key={loc.id} className="max-w-full break-words text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                        {loc.name}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Action Footer */}
              {(canManagePeople && (currentUser.roles.includes('owner') || !person.roles.some(r => r === 'owner' || r === 'admin'))) && (
                <div className="pt-3 border-t border-slate-100 flex items-center justify-end">
                  <button
                    type="button"
                    disabled={mutationPending} onClick={() => handleOpenEditModal(person)}
                    className="min-h-11 w-full px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-colors sm:w-auto cursor-pointer"
                  >
                    <Edit2 aria-hidden="true" className="w-3.5 h-3.5 shrink-0" /> <span>{vi.people.editProfile}</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      )}

      {/* Modal: Add or Edit Personnel */}
      <Modal
        isOpen={isModalOpen}
        onClose={closeModal}
        title={editingPerson ? vi.people.modal.editTitle : vi.people.addPerson}
        subtitle={vi.screens.people.thietLapThongTinLien}
        maxWidth="lg"
        error={mutationError}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="people-view-field-1" className="block text-xs font-semibold text-slate-700 mb-1">{vi.people.modal.fullName}</label>
              <input id="people-view-field-1"
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder={vi.screens.people.viDuNguyenVanA}
                className="min-h-11 w-full px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              />
            </div>

            <div>
              <label htmlFor="people-view-field-2" className="block text-xs font-semibold text-slate-700 mb-1">{loginEnabled ? vi.screens.people.emailBatBuocKhiDangNhap : vi.screens.people.emailKhongBatBuoc}</label>
              <input id="people-view-field-2"
                type="email"
                required={loginEnabled}
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder={vi.screens.people.emailNhanVienPlaceholder}
                className="min-h-11 w-full px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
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
              <SearchableSelect
                id="people-view-field-4"
                value={formData.status}
                onChange={(val) => setFormData({ ...formData, status: val as Person['status'] })}
                options={[
                  { value: 'active', label: vi.statuses.active },
                  { value: 'inactive', label: vi.statuses.inactive, disabled: editingPerson?.id === currentUser.id },
                  { value: 'on_leave', label: vi.screens.people.dangNghiPhep },
                ]}
                className="min-h-11 w-full px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
              {editingPerson?.id === currentUser.id && (
                <p className="mt-1 text-xs text-slate-600">{vi.screens.people.tuNgungTaiKhoanKhongDuoc}</p>
              )}
            </div>
          </div>

          {editingPerson?.status === 'inactive' && formData.status === 'active' && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              {vi.screens.people.kichHoatLaiGoiY}
            </div>
          )}

          <div className="space-y-2 border border-slate-200 rounded-lg p-3">
            <label className="flex min-h-10 items-center gap-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={loginEnabled} disabled={mutationPending} onChange={e => {
                const checked = e.target.checked;
                setLoginEnabled(checked);
                setTemporaryPassword('');
                setShowPassword(false);
                if (checked && formData.roles.length === 0) {
                  setFormData((prev) => ({
                    ...prev,
                    roles: ['housekeeping'],
                    assignedLocationIds: prev.assignedLocationIds.length > 0
                      ? prev.assignedLocationIds
                      : (currentLocationId ? [currentLocationId] : (locations[0]?.id ? [locations[0].id] : [])),
                  }));
                }
              }} className="h-6 w-6 shrink-0" />
              <span className="break-words">{vi.screens.people.choPhepDangNhap}{editingPerson ? vi.screens.people.capMoiKhoiPhucQuyen : ''}</span>
            </label>
            {(loginEnabled || editingPerson) && <>
              <label htmlFor="staff-password" className="block text-xs font-semibold text-slate-700">{vi.screens.people.matKhauTam}{!loginEnabled ? vi.screens.people.chiNhapKhiDatLai : ''}</label>
              <div className="relative">
                <input
                  id="staff-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  required={loginEnabled}
                  value={temporaryPassword}
                  onChange={e => setTemporaryPassword(e.target.value)}
                  className="min-h-11 w-full pl-3 pr-11 py-2 text-base sm:text-xs border border-slate-200 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? vi.screens.auth.anMatKhau : vi.screens.auth.hienMatKhau}
                  className="absolute right-1 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  {showPassword ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
                </button>
              </div>
              <p className="text-xs text-slate-600 break-words">{vi.screens.people.tu12KyTuBan}</p>
              {new TextEncoder().encode(temporaryPassword).length > 72 && (
                <p role="alert" className="text-xs text-rose-700">{vi.screens.auth.matKhauToiDa72Byte}</p>
              )}
            </>}
            {editingPerson && (
              <button
                type="button"
                disabled={mutationPending || temporaryPassword.length < 12 || new TextEncoder().encode(temporaryPassword).length > 72}
                onClick={() => {
                  clearError();
                  setPendingConfirm('reset_password');
                }}
                className="min-h-11 w-full rounded-lg px-2 py-2 text-left text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 sm:w-auto cursor-pointer"
              >
                {vi.screens.people.datLaiMatKhauTai}
              </button>
            )}
          </div>

          {(editingPerson || loginEnabled) && <>
          {/* Roles Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {vi.people.modal.roles}{vi.screens.people.coTheChonNhieu}</label>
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
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {requiresLocation ? vi.screens.people.coSoPhuTrachBatBuoc : vi.screens.people.coSoPhuTrachTuyChon}
            </label>
            <div className="space-y-1.5 p-2 border border-slate-200 rounded-lg max-h-40 overflow-y-auto overscroll-contain bg-slate-50/50">
              {locations.map((loc) => {
                const isAssigned = formData.assignedLocationIds.includes(loc.id);
                return (
                  <label key={loc.id} className="flex min-h-10 items-center gap-2 rounded px-2 text-xs text-slate-700 cursor-pointer hover:bg-white">
                    <input
                      type="checkbox"
                      checked={isAssigned}
                      onChange={() => handleLocationToggle(loc.id)}
                      className="h-6 w-6 shrink-0 rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="min-w-0 break-words">{loc.name} ({loc.code})</span>
                  </label>
                );
              })}
            </div>
          </div>

          </>}

          <div>
            <label htmlFor="people-view-field-5" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.people.ghiChuCaLamViec}</label>
            <input id="people-view-field-5"
              type="text"
              value={formData.availabilityNote}
              onChange={(e) => setFormData({ ...formData, availabilityNote: e.target.value })}
              placeholder={vi.screens.people.viDuCoMatThu}
              className="min-h-11 w-full px-3 py-2 text-base sm:text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
            />
          </div>

          <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white/95 px-4 pb-1 pt-3 backdrop-blur-sm sm:static sm:mx-0 sm:flex-row sm:justify-end sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-4 sm:backdrop-blur-none">
            <button
              type="button"
              disabled={mutationPending}
              onClick={closeModal}
              className="min-h-11 w-full px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:w-auto"
            >
              {vi.common.cancel}
            </button>
            <button
              disabled={mutationPending || (loginEnabled && new TextEncoder().encode(temporaryPassword).length > 72)} type="submit"
              className="min-h-11 w-full px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs disabled:opacity-50 sm:w-auto"
            >
              {mutationPending ? vi.common.saving : vi.common.save}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(pendingConfirm)}
        onClose={() => {
          if (!mutationPending) {
            clearError();
            setPendingConfirm(null);
          }
        }}
        onConfirm={async () => {
          if (pendingConfirm === 'reset_password') {
            await executeResetPassword();
          } else if (pendingConfirm === 'deactivate') {
            await executeSave();
          }
        }}
        title={
          pendingConfirm === 'reset_password'
            ? vi.confirmActions.resetPasswordTitle
            : vi.confirmActions.deactivateStaffTitle
        }
        message={
          editingPerson
            ? pendingConfirm === 'reset_password'
              ? vi.confirmActions.resetPasswordMessage(editingPerson.name)
              : vi.confirmActions.deactivateStaffMessage(editingPerson.name)
            : ''
        }
        tone={pendingConfirm === 'reset_password' ? 'warning' : 'danger'}
        pending={mutationPending}
        error={mutationError}
      />

      <Notice notice={notice} onDismiss={() => setNotice(null)} />
    </div>
  );
};
