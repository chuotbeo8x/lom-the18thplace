import { useMutation } from '../../hooks/useMutation';
import {
  canAssignMaintenanceAtLocation,
  canCloseMaintenance,
  canReportMaintenanceAtLocation,
  canResolveMaintenance,
  canSelfAssignMaintenanceAtLocation,
  canStartMaintenance,
  canTriageMaintenance,
} from '../../services/permissionService';
import { assignMaintenanceIssue } from '../../services/maintenanceActionService';
import { formatOperationalDate } from '../../services/operationalPresentation';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { Modal } from '../common/Modal';
import { maintenanceIssueTitle, shortCode } from '../../services/displayCodes';
import { vi } from '../../locales/vi';
import { Plus, Search, Box, Wrench } from 'lucide-react';
import { MaintenanceIssue, IssueSeverity } from '../../types';

export const MaintenanceView: React.FC = () => {
  const { organization, currentUser,
    maintenanceIssues,
    locations,
    spaces,
    assets,
    people,
    currentLocationId,
    addIssue,
    updateIssueStatus,
  } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterSeverity, setFilterSeverity] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedIssueForResolve, setSelectedIssueForResolve] = useState<MaintenanceIssue | null>(null);
  const [resolutionText, setResolutionText] = useState('');
  const [selectedIssueForAssign, setSelectedIssueForAssign] = useState<MaintenanceIssue | null>(null);
  const [assignmentPersonId, setAssignmentPersonId] = useState('');

  const [formData, setFormData] = useState({
    locationId: currentLocationId || (locations[0]?.id || ''),
    spaceId: '',
    assetId: '',
    assignedTo: '',
    severity: 'normal' as IssueSeverity,
    description: '',
  });

  const scopeIssues = currentLocationId
    ? maintenanceIssues.filter((i) => i.locationId === currentLocationId)
    : maintenanceIssues;

  const filteredIssues = scopeIssues.filter((i) => {
    const matchesSearch = i.description.toLowerCase().includes(searchQuery.toLowerCase()) || i.id.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesSev = filterSeverity === 'all' || i.severity === filterSeverity;
    const matchesStat = filterStatus === 'all' || i.status === filterStatus;
    return matchesSearch && matchesSev && matchesStat;
  });

  const availableSpaces = spaces.filter((s) => s.locationId === formData.locationId);
  const availableAssets = assets.filter((a) => a.locationId === formData.locationId);
  const reportableLocations = locations.filter((location) => canReportMaintenanceAtLocation(currentUser, location.id));
  const canAssignOnReport = canAssignMaintenanceAtLocation(currentUser, formData.locationId);
  const selfAssignOnReport = !canAssignOnReport && canSelfAssignMaintenanceAtLocation(currentUser, formData.locationId);
  const maintenancePeopleForLocation = people.filter((person) =>
    person.roles.includes('maintenance') && (
      person.roles.includes('owner') ||
      person.roles.includes('admin') ||
      person.assignedLocationIds?.includes(formData.locationId)
    )
  );
  const assignmentPeople = selectedIssueForAssign
    ? people.filter((person) => person.roles.includes('maintenance') && (
        person.roles.includes('owner') ||
        person.roles.includes('admin') ||
        person.assignedLocationIds?.includes(selectedIssueForAssign.locationId)
      ))
    : [];

  const handleOpenCreateModal = () => {
    const locId = currentLocationId && canReportMaintenanceAtLocation(currentUser, currentLocationId)
      ? currentLocationId
      : reportableLocations[0]?.id || '';
    const manager = canAssignMaintenanceAtLocation(currentUser, locId);
    const selfAssign = !manager && canSelfAssignMaintenanceAtLocation(currentUser, locId);
    const firstTechnician = people.find((person) => person.roles.includes('maintenance') && (
      person.roles.includes('owner') || person.roles.includes('admin') || person.assignedLocationIds?.includes(locId)
    ));
    setFormData({
      locationId: locId,
      spaceId: '',
      assetId: '',
      assignedTo: manager ? (firstTechnician?.id || '') : (selfAssign ? currentUser.id : ''),
      severity: 'normal',
      description: '',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => runMutation(async () => {
    e.preventDefault();
    if (!formData.description || !canReportMaintenanceAtLocation(currentUser, formData.locationId)) return;
    const manager = canAssignMaintenanceAtLocation(currentUser, formData.locationId);
    const selfAssign = !manager && canSelfAssignMaintenanceAtLocation(currentUser, formData.locationId);

    await addIssue({
      organizationId: organization.id,
      locationId: formData.locationId,
      spaceId: formData.spaceId || undefined,
      assetId: formData.assetId || undefined,
      reportedBy: currentUser.name,
      assignedTo: manager ? (formData.assignedTo || undefined) : (selfAssign ? currentUser.id : undefined),
      severity: formData.severity,
      description: formData.description,
      status: 'reported',
    });
    setIsModalOpen(false);
  });

  const handleResolveSubmit = () => runMutation(async () => {
    if (selectedIssueForResolve && canResolveMaintenance(currentUser, selectedIssueForResolve)) {
      await updateIssueStatus(selectedIssueForResolve.id, 'resolved', resolutionText);
      setSelectedIssueForResolve(null);
      setResolutionText('');
    }
  });

  const handleAssignSubmit = () => runMutation(async () => {
    if (!selectedIssueForAssign || !assignmentPersonId || !canAssignMaintenanceAtLocation(currentUser, selectedIssueForAssign.locationId)) return;
    await assignMaintenanceIssue(selectedIssueForAssign.id, assignmentPersonId);
    // The assignment RPC is canonical. This idempotent status call uses the
    // existing provider action solely to refresh the shared snapshot immediately.
    await updateIssueStatus(selectedIssueForAssign.id, 'assigned');
    setSelectedIssueForAssign(null);
    setAssignmentPersonId('');
  });

  const fieldClass = 'min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500';

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center shrink-0 font-bold">
            <Wrench className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{vi.maintenance.title}</h1>
            <p className="text-xs text-slate-500 mt-0.5 break-words">{vi.screens.maintenance.baoCaoSuCoVan}{filteredIssues.length}{vi.screens.maintenance.suCo}</p>
          </div>
        </div>
        {reportableLocations.length > 0 && (
          <button disabled={mutationPending} onClick={handleOpenCreateModal} className="flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 sm:w-auto">
            <Plus className="w-4 h-4" /> {vi.maintenance.reportIssue}
          </button>
        )}
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-80"><Search className="w-4 h-4 absolute left-3 top-3.5 text-slate-500" /><input aria-label={vi.maintenance.searchPlaceholder} type="text" placeholder={vi.maintenance.searchPlaceholder} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500" /></div>
          <div className="grid w-full grid-cols-1 gap-2 min-[430px]:grid-cols-2 sm:w-auto">
            <select aria-label={vi.screens.maintenance.locTheoMucDo} value={filterSeverity} onChange={(e) => setFilterSeverity(e.target.value)} className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500">
              <option value="all">{vi.filters.allSeverities}</option>
              <option value="critical">{vi.statuses.critical}</option>
              <option value="high">{vi.statuses.high}</option>
              <option value="normal">{vi.statuses.normal}</option>
              <option value="low">{vi.statuses.low}</option>
            </select>
            <select aria-label={vi.screens.maintenance.locTheoTrangThai} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500">
              <option value="all">{vi.filters.allStatuses}</option>
              <option value="reported">{vi.statuses.reported}</option>
              <option value="triaged">{vi.statuses.triaged}</option>
              <option value="assigned">{vi.statuses.assigned}</option>
              <option value="in_progress">{vi.statuses.in_progress}</option>
              <option value="resolved">{vi.statuses.resolved}</option>
              <option value="closed">{vi.statuses.closed}</option>
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredIssues.map((issue) => {
          const loc = locations.find((l) => l.id === issue.locationId);
          const space = spaces.find((s) => s.id === issue.spaceId);
          const asset = assets.find((a) => a.id === issue.assetId);
          const assignee = people.find((p) => p.id === issue.assignedTo);
          const mayAssign = ['reported', 'triaged', 'assigned'].includes(issue.status) && canAssignMaintenanceAtLocation(currentUser, issue.locationId);
          return (
            <div key={issue.id} className={`min-w-0 p-4 bg-white rounded-xl border shadow-2xs space-y-3 hover:border-slate-300 transition-all ${issue.severity === 'critical' ? 'border-l-4 border-l-rose-600 border-slate-200' : 'border-slate-200'}`}>
              <div className="flex flex-wrap items-start justify-between gap-2"><span className="min-w-0 break-words font-bold text-slate-900 text-xs">{maintenanceIssueTitle(issue, spaces, assets)} <span className="font-mono font-normal text-slate-500" title={issue.id}>#{shortCode(issue.id)}</span></span><div className="flex flex-wrap items-center gap-1.5"><Badge status={issue.severity} size="sm" /><Badge status={issue.status} size="sm" /></div></div>
              <p className="break-words text-xs text-slate-800 font-medium leading-relaxed">{issue.description}</p>
              <div className="grid grid-cols-1 gap-2 border-t border-slate-100 pt-2 text-xs text-slate-500 min-[430px]:grid-cols-2">
                <div className="min-w-0"><span className="font-semibold text-slate-500 block">{vi.screens.maintenance.diaDiemKhongGian}</span><span className="break-words text-slate-800">{loc?.name} {space ? `• ${space.name}` : ''}</span></div>
                <div className="min-w-0"><span className="font-semibold text-slate-500 block">{vi.screens.maintenance.kyThuatVienPhuTrach}</span><span className="break-words text-slate-800">{assignee?.name || vi.common.unassigned}</span></div>
              </div>
              {asset && <div className="flex min-w-0 flex-wrap items-center gap-2 rounded border border-slate-200 bg-slate-50 p-2 text-xs"><Box className="w-3.5 h-3.5 text-indigo-600 shrink-0" /><span className="min-w-0 break-words font-semibold text-slate-900">{asset.name}</span><span className="break-all font-mono text-slate-500 text-xs">({asset.code})</span></div>}
              {issue.resolution && <div className="break-words p-2 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-900"><strong>{vi.screens.maintenance.giaiPhap}</strong> {issue.resolution}</div>}
              <div className="flex flex-col gap-2 border-t border-slate-100 pt-2 text-xs min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between">
                <span className="text-xs text-slate-500">{vi.screens.maintenance.baoCaoNgay}{formatOperationalDate(issue.reportedAt, loc?.timezone)}</span>
                <div className="flex w-full flex-wrap justify-end gap-2 min-[430px]:w-auto">
                  {canTriageMaintenance(currentUser, issue) && <button type="button" disabled={mutationPending} onClick={() => void runMutation(() => updateIssueStatus(issue.id, 'triaged'))} className="min-h-11 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">{vi.statuses.triaged}</button>}
                  {mayAssign && <button type="button" disabled={mutationPending} onClick={() => { setSelectedIssueForAssign(issue); setAssignmentPersonId(issue.assignedTo || ''); }} className="min-h-11 rounded-md border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">{issue.assignedTo ? vi.screens.maintenance.phanCongLai : vi.screens.maintenance.phanCong}</button>}
                  {canStartMaintenance(currentUser, issue) && <button type="button" disabled={mutationPending} onClick={() => void runMutation(() => updateIssueStatus(issue.id, 'in_progress'))} className="min-h-11 rounded-md bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700">{vi.screens.maintenance.batDauXuLy}</button>}
                  {canResolveMaintenance(currentUser, issue) && <button type="button" disabled={mutationPending} onClick={() => { setSelectedIssueForResolve(issue); setResolutionText(''); }} className="min-h-11 rounded-md bg-emerald-700 px-3 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-800">{vi.screens.maintenance.danhDauDaGiaiQuyet}</button>}
                  {canCloseMaintenance(currentUser, issue) && <button type="button" disabled={mutationPending} onClick={() => void runMutation(() => updateIssueStatus(issue.id, 'closed'))} className="min-h-11 rounded-md bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800">{vi.screens.maintenance.dongPhieu}</button>}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {selectedIssueForResolve && (
        <Modal isOpen={true} onClose={() => setSelectedIssueForResolve(null)} title={vi.screens.maintenance.giaiQuyetSuCo(maintenanceIssueTitle(selectedIssueForResolve, spaces, assets), shortCode(selectedIssueForResolve.id))} error={mutationError} subtitle={vi.screens.maintenance.ghiNhanThongTinGiai}>
          <div className="space-y-4">
            <div><label htmlFor="maintenance-view-field-1" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.maintenance.tomTatGiaiPhap}</label><textarea id="maintenance-view-field-1" rows={3} required value={resolutionText} onChange={(e) => setResolutionText(e.target.value)} placeholder={vi.screens.maintenance.viDuThayTheGioang} className="min-h-28 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500" /></div>
            <div className="flex flex-col-reverse gap-2 pt-2 min-[430px]:flex-row min-[430px]:justify-end"><button type="button" onClick={() => setSelectedIssueForResolve(null)} className="min-h-11 w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 min-[430px]:w-auto">{vi.common.cancel}</button><button type="button" disabled={mutationPending || !resolutionText.trim()} onClick={handleResolveSubmit} className="min-h-11 w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-800 min-[430px]:w-auto">{vi.screens.maintenance.xacNhanGiaiQuyet}</button></div>
          </div>
        </Modal>
      )}

      {selectedIssueForAssign && (
        <Modal isOpen={true} onClose={() => setSelectedIssueForAssign(null)} title={vi.screens.maintenance.phanCongSuCo(maintenanceIssueTitle(selectedIssueForAssign, spaces, assets), shortCode(selectedIssueForAssign.id))} subtitle={vi.screens.maintenance.chiKyThuatVienBao} error={mutationError}>
          <div className="space-y-4">
            <div><label htmlFor="maintenance-view-field-2" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.maintenance.kyThuatVien}</label><select id="maintenance-view-field-2" required value={assignmentPersonId} onChange={(e) => setAssignmentPersonId(e.target.value)} className={fieldClass}><option value="">{vi.screens.maintenance.chonKyThuatVien}</option>{assignmentPeople.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></div>
            <div className="flex flex-col-reverse gap-2 pt-2 min-[430px]:flex-row min-[430px]:justify-end"><button type="button" onClick={() => setSelectedIssueForAssign(null)} className="min-h-11 w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 min-[430px]:w-auto">{vi.common.cancel}</button><button type="button" disabled={mutationPending || !assignmentPersonId} onClick={handleAssignSubmit} className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 min-[430px]:w-auto">{vi.screens.maintenance.xacNhanPhanCong}</button></div>
          </div>
        </Modal>
      )}

      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={vi.maintenance.reportIssue} subtitle={vi.screens.maintenance.mucDoNghiemTrongSe} maxWidth="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label htmlFor="maintenance-view-field-3" className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.location}</label><select id="maintenance-view-field-3" required value={formData.locationId} onChange={(e) => {
              const locationId = e.target.value;
              const manager = canAssignMaintenanceAtLocation(currentUser, locationId);
              const selfAssign = !manager && canSelfAssignMaintenanceAtLocation(currentUser, locationId);
              const firstTechnician = people.find((person) => person.roles.includes('maintenance') && (person.roles.includes('owner') || person.roles.includes('admin') || person.assignedLocationIds?.includes(locationId)));
              setFormData({ ...formData, locationId, spaceId: '', assetId: '', assignedTo: manager ? (firstTechnician?.id || '') : (selfAssign ? currentUser.id : '') });
            }} className={fieldClass}>{reportableLocations.map((loc) => <option key={loc.id} value={loc.id}>{loc.name}</option>)}</select></div>
            <div><label htmlFor="maintenance-view-field-4" className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.severity}</label><select id="maintenance-view-field-4" required value={formData.severity} onChange={(e) => setFormData({ ...formData, severity: e.target.value as IssueSeverity })} className={fieldClass}><option value="low">{vi.screens.maintenance.thapLoiThamMyNho}</option><option value="normal">{vi.screens.maintenance.binhThuongSuCoTieu}</option><option value="high">{vi.screens.maintenance.caoAnhHuongKhaNang}</option><option value="critical">{vi.screens.maintenance.nghiemTrongKhoaKhongGian}</option></select></div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label htmlFor="maintenance-view-field-5" className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.space}</label><select id="maintenance-view-field-5" value={formData.spaceId} onChange={(e) => setFormData({ ...formData, spaceId: e.target.value })} className={fieldClass}><option value="">{vi.screens.maintenance.toanBoCoSo}</option>{availableSpaces.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}</select></div>
            <div><label htmlFor="maintenance-view-field-6" className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.asset}</label><select id="maintenance-view-field-6" value={formData.assetId} onChange={(e) => setFormData({ ...formData, assetId: e.target.value })} className={fieldClass}><option value="">{vi.screens.maintenance.khongLienQuanDenTai}</option>{availableAssets.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.code})</option>)}</select></div>
          </div>
          {canAssignOnReport ? (
            <div><label htmlFor="maintenance-view-field-7" className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.technician}</label><select id="maintenance-view-field-7" value={formData.assignedTo} onChange={(e) => setFormData({ ...formData, assignedTo: e.target.value })} className={fieldClass}><option value="">{vi.common.unassigned}</option>{maintenancePeopleForLocation.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          ) : selfAssignOnReport ? (
            <div><label className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.technician}</label><div className={`${fieldClass} bg-slate-50 text-slate-600`}>{currentUser.name}{vi.screens.maintenance.tuNhanXuLy}</div></div>
          ) : null}
          <div><label htmlFor="maintenance-view-field-8" className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.description}</label><textarea id="maintenance-view-field-8" rows={3} required value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} placeholder={vi.screens.maintenance.moTaHienTuongVi} className="min-h-28 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-hidden focus:ring-2 focus:ring-indigo-500" /></div>
          <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:flex-row sm:justify-end sm:px-6"><button type="button" onClick={() => setIsModalOpen(false)} className="min-h-11 w-full rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 sm:w-auto">{vi.common.cancel}</button><button disabled={mutationPending} type="submit" className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 sm:w-auto">{vi.common.save}</button></div>
        </form>
      </Modal>
    </div>
  );
};
