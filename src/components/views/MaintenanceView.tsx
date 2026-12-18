import { useMutation } from '../../hooks/useMutation';
import {
  canAssignMaintenanceAtLocation,
  canCloseMaintenance,
  canEditMaintenanceCost,
  canReportMaintenanceAtLocation,
  canResolveMaintenance,
  canSelfAssignMaintenanceAtLocation,
  canStartMaintenance,
  canTriageMaintenance,
} from '../../services/permissionService';
import { assignMaintenanceIssue } from '../../services/maintenanceActionService';
import { assertEditSnapshotCurrent } from '../../services/editSnapshotGuard';
import { formatOperationalDate } from '../../services/operationalPresentation';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { EmptyState } from '../common/EmptyState';
import { Modal } from '../common/Modal';
import { Notice, type NoticeMessage } from '../common/Notice';
import { SearchableSelect } from '../common/SearchableSelect';
import { maintenanceIssueTitle, shortCode } from '../../services/displayCodes';
import { vi, formatCurrency } from '../../locales/vi';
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
    assignIssue,
    updateIssueStatus,
  } = useApp();
  const { runMutation, requestOptions, mutationPending, mutationError, clearError } = useMutation();

  const [notice, setNotice] = useState<NoticeMessage | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterSeverity, setFilterSeverity] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedIssueForResolve, setSelectedIssueForResolve] = useState<MaintenanceIssue | null>(null);
  const [resolutionText, setResolutionText] = useState('');
  const [resolutionCostText, setResolutionCostText] = useState('');
  const [selectedIssueForClose, setSelectedIssueForClose] = useState<MaintenanceIssue | null>(null);
  const [closeReasonText, setCloseReasonText] = useState('');
  const [closeCostText, setCloseCostText] = useState('');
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
  const isAssignableToMaintenance = (person: (typeof people)[number], locationId: string) =>
    person.status === 'active' &&
    person.roles.some((role) => role === 'maintenance' || role === 'owner' || role === 'admin' || role === 'location_manager') && (
      person.roles.includes('owner') ||
      person.roles.includes('admin') ||
      person.assignedLocationIds?.includes(locationId)
    );

  const maintenancePeopleForLocation = people.filter((person) =>
    isAssignableToMaintenance(person, formData.locationId)
  );
  const assignmentPeople = selectedIssueForAssign
    ? people.filter((person) => isAssignableToMaintenance(person, selectedIssueForAssign.locationId))
    : [];

  const preferredDefaultAssignee = (locationId: string) =>
    people.find((p) => p.roles.includes('maintenance') && isAssignableToMaintenance(p, locationId)) ||
    people.find((p) => isAssignableToMaintenance(p, locationId));

  const parseOptionalCost = (raw: string): number | undefined => {
    const trimmed = raw.trim();
    if (trimmed === '') return undefined;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error(vi.messages.invalidInputData);
    }
    return parsed;
  };

  const handleOpenCreateModal = () => {
    clearError();
    const locId = currentLocationId && canReportMaintenanceAtLocation(currentUser, currentLocationId)
      ? currentLocationId
      : reportableLocations[0]?.id || '';
    const manager = canAssignMaintenanceAtLocation(currentUser, locId);
    const selfAssign = !manager && canSelfAssignMaintenanceAtLocation(currentUser, locId);
    const firstTechnician = preferredDefaultAssignee(locId);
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void (async () => {
      let reported = false;
      const ok = await runMutation(async () => {
        if (!formData.description || !canReportMaintenanceAtLocation(currentUser, formData.locationId)) return;
        const manager = canAssignMaintenanceAtLocation(currentUser, formData.locationId);
        const selfAssign = !manager && canSelfAssignMaintenanceAtLocation(currentUser, formData.locationId);

        const issue = {
          organizationId: organization.id,
          locationId: formData.locationId,
          spaceId: formData.spaceId || undefined,
          assetId: formData.assetId || undefined,
          reportedBy: currentUser.name,
          assignedTo: manager ? (formData.assignedTo || undefined) : (selfAssign ? currentUser.id : undefined),
          severity: formData.severity,
          description: formData.description,
          status: 'reported' as const,
        };
        await addIssue(issue, requestOptions(issue));
        reported = true;
        setIsModalOpen(false);
      });
      if (ok && reported) setNotice({ tone: 'success', text: vi.screens.maintenance.daBaoCaoSuCo });
    })();
  };

  const asVersioned = (issue: MaintenanceIssue) => ({
    ...issue,
    updatedAt: issue.updatedAt ?? issue.reportedAt,
  });

  const handleResolveSubmit = () =>
    void (async () => {
      let resolved = false;
      const ok = await runMutation(async () => {
        if (selectedIssueForResolve && canResolveMaintenance(currentUser, selectedIssueForResolve)) {
          const current = maintenanceIssues.find((i) => i.id === selectedIssueForResolve.id);
          assertEditSnapshotCurrent(
            asVersioned(selectedIssueForResolve),
            current ? asVersioned(current) : undefined,
            vi.screens.maintenance.suCo,
          );
          const parsedCost = canEditMaintenanceCost(currentUser, selectedIssueForResolve.locationId, false)
            ? parseOptionalCost(resolutionCostText)
            : undefined;
          await updateIssueStatus(selectedIssueForResolve.id, 'resolved', resolutionText, parsedCost);
          resolved = true;
          setSelectedIssueForResolve(null);
          setResolutionText('');
          setResolutionCostText('');
        }
      });
      if (ok && resolved) setNotice({ tone: 'success', text: vi.screens.maintenance.daCapNhatTrangThaiSuCo });
    })();

  const handleCloseSubmit = () =>
    void (async () => {
      let closed = false;
      const ok = await runMutation(async () => {
        if (selectedIssueForClose && canCloseMaintenance(currentUser, selectedIssueForClose) && closeReasonText.trim()) {
          const current = maintenanceIssues.find((i) => i.id === selectedIssueForClose.id);
          assertEditSnapshotCurrent(
            asVersioned(selectedIssueForClose),
            current ? asVersioned(current) : undefined,
            vi.screens.maintenance.suCo,
          );
          const parsedCost = canEditMaintenanceCost(currentUser, selectedIssueForClose.locationId, false)
            ? parseOptionalCost(closeCostText)
            : undefined;
          await updateIssueStatus(selectedIssueForClose.id, 'closed', closeReasonText.trim(), parsedCost);
          closed = true;
          setSelectedIssueForClose(null);
          setCloseReasonText('');
          setCloseCostText('');
        }
      });
      if (ok && closed) setNotice({ tone: 'success', text: vi.screens.maintenance.daCapNhatTrangThaiSuCo });
    })();

  const handleAssignSubmit = () =>
    void (async () => {
      let assigned = false;
      const ok = await runMutation(async () => {
        if (!selectedIssueForAssign || !assignmentPersonId || !canAssignMaintenanceAtLocation(currentUser, selectedIssueForAssign.locationId)) return;
        const current = maintenanceIssues.find((i) => i.id === selectedIssueForAssign.id);
        assertEditSnapshotCurrent(
          asVersioned(selectedIssueForAssign),
          current ? asVersioned(current) : undefined,
          vi.screens.maintenance.suCo,
        );
        if (assignIssue) {
          await assignIssue(selectedIssueForAssign.id, assignmentPersonId);
        } else {
          await assignMaintenanceIssue(selectedIssueForAssign.id, assignmentPersonId);
        }
        assigned = true;
        setSelectedIssueForAssign(null);
        setAssignmentPersonId('');
      });
      if (ok && assigned) setNotice({ tone: 'success', text: vi.screens.maintenance.daPhanCongSuCo });
    })();

  const fieldClass = 'min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs';
  const hasOpenModal = isModalOpen || Boolean(selectedIssueForResolve || selectedIssueForClose || selectedIssueForAssign);
  const isFiltered = Boolean(searchQuery.trim() || filterSeverity !== 'all' || filterStatus !== 'all');

  return (
    <div className="space-y-6 pb-12">
      {mutationError && !hasOpenModal && <p role="alert" className="text-sm text-rose-700">{mutationError}</p>}
      <Notice notice={notice} onDismiss={() => setNotice(null)} />
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
            <Wrench aria-hidden="true" className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{vi.maintenance.title}</h1>
            <p className="text-xs tabular-nums text-slate-600 mt-0.5 break-words">{vi.screens.maintenance.baoCaoSuCoVan}{filteredIssues.length}{vi.screens.maintenance.suCo}</p>
          </div>
        </div>
        {reportableLocations.length > 0 && (
          <button type="button" disabled={mutationPending} onClick={handleOpenCreateModal} className="flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 disabled:opacity-50 sm:w-auto cursor-pointer">
            <Plus aria-hidden="true" className="w-4 h-4" /> {vi.maintenance.reportIssue}
          </button>
        )}
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-80"><Search aria-hidden="true" className="w-4 h-4 absolute left-3 top-3.5 text-slate-600" /><input aria-label={vi.maintenance.searchPlaceholder} type="text" placeholder={vi.maintenance.searchPlaceholder} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500" /></div>
          <div className="grid w-full grid-cols-1 gap-2 min-[430px]:grid-cols-2 sm:w-auto">
            <SearchableSelect
              aria-label={vi.screens.maintenance.locTheoMucDo}
              value={filterSeverity}
              onChange={(val) => setFilterSeverity(val)}
              options={[
                { value: 'all', label: vi.filters.allSeverities },
                { value: 'critical', label: vi.statuses.critical },
                { value: 'high', label: vi.statuses.high },
                { value: 'normal', label: vi.statuses.normal },
                { value: 'low', label: vi.statuses.low },
              ]}
              className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            />
            <SearchableSelect
              aria-label={vi.screens.maintenance.locTheoTrangThai}
              value={filterStatus}
              onChange={(val) => setFilterStatus(val)}
              options={[
                { value: 'all', label: vi.filters.allStatuses },
                { value: 'reported', label: vi.statuses.reported },
                { value: 'triaged', label: vi.statuses.triaged },
                { value: 'assigned', label: vi.statuses.assigned },
                { value: 'in_progress', label: vi.statuses.in_progress },
                { value: 'resolved', label: vi.statuses.resolved },
                { value: 'closed', label: vi.statuses.closed },
              ]}
              className="min-h-11 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            />
          </div>
        </div>
      </div>

      {filteredIssues.length === 0 ? (
        <EmptyState
          title={vi.empty.noIssues}
          isFiltered={scopeIssues.length > 0 && isFiltered}
          onClearFilters={() => {
            setSearchQuery('');
            setFilterSeverity('all');
            setFilterStatus('all');
          }}
          actionLabel={reportableLocations.length > 0 ? vi.maintenance.reportIssue : undefined}
          onAction={reportableLocations.length > 0 ? handleOpenCreateModal : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
          {filteredIssues.map((issue) => {
            const loc = locations.find((l) => l.id === issue.locationId);
            const space = spaces.find((s) => s.id === issue.spaceId);
            const asset = assets.find((a) => a.id === issue.assetId);
            const assignee = people.find((p) => p.id === issue.assignedTo);
            const mayAssign = ['reported', 'triaged', 'assigned', 'in_progress'].includes(issue.status) && canAssignMaintenanceAtLocation(currentUser, issue.locationId);
            return (
              <div key={issue.id} className={`min-w-0 p-4 bg-white rounded-xl border shadow-2xs space-y-3 hover:border-slate-300 transition-all ${issue.severity === 'critical' ? 'border-l-4 border-l-rose-700 border-slate-200' : 'border-slate-200'}`}>
                <div className="flex flex-wrap items-start justify-between gap-2"><span className="min-w-0 break-words font-bold text-slate-900 text-xs">{maintenanceIssueTitle(issue, spaces, assets)} <span className="font-mono font-normal text-slate-600" title={issue.id}>#{shortCode(issue.id)}</span></span><div className="flex flex-wrap items-center gap-1.5"><Badge status={issue.severity} size="sm" /><Badge status={issue.status} size="sm" /></div></div>
                <p className="break-words text-xs text-slate-800 font-medium leading-relaxed">{issue.description}</p>
                <div className="grid grid-cols-1 gap-2 border-t border-slate-100 pt-2 text-xs text-slate-600 min-[430px]:grid-cols-2">
                  <div className="min-w-0"><span className="font-semibold text-slate-600 block">{vi.screens.maintenance.diaDiemKhongGian}</span><span className="break-words text-slate-800">{loc?.name} {space ? `• ${space.name}` : ''}</span></div>
                  <div className="min-w-0"><span className="font-semibold text-slate-600 block">{vi.screens.maintenance.kyThuatVienPhuTrach}</span><span className="break-words text-slate-800">{assignee?.name || vi.common.unassigned}</span></div>
                </div>
                {asset && <div className="flex min-w-0 flex-wrap items-center gap-2 rounded border border-slate-200 bg-slate-50 p-2 text-xs"><Box aria-hidden="true" className="w-3.5 h-3.5 text-indigo-600 shrink-0" /><span className="min-w-0 break-words font-semibold text-slate-900">{asset.name}</span><span className="break-all font-mono text-slate-600 text-xs">({asset.code})</span></div>}
                {issue.resolution && <div className="break-words p-2 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-900"><strong>{vi.screens.maintenance.giaiPhap}</strong> {issue.resolution}</div>}
                {issue.cost != null && (
                  <div className="text-xs font-semibold tabular-nums text-slate-700">
                    {vi.screens.maintenance.chiPhiLabel(formatCurrency(issue.cost))}
                  </div>
                )}
                <div className="flex flex-col gap-2 border-t border-slate-100 pt-2 text-xs min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between">
                  <span className="text-xs tabular-nums text-slate-600">{vi.screens.maintenance.baoCaoNgay}{formatOperationalDate(issue.reportedAt, loc?.timezone)}</span>
                  <div className="flex w-full flex-wrap justify-end gap-2 min-[430px]:w-auto">
                    {canTriageMaintenance(currentUser, issue) && <button type="button" disabled={mutationPending} onClick={() => void runMutation(async () => { await updateIssueStatus(issue.id, 'triaged'); setNotice({ tone: 'success', text: vi.screens.maintenance.daCapNhatTrangThaiSuCo }); })} className="min-h-11 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{vi.statuses.triaged}</button>}
                    {mayAssign && <button type="button" disabled={mutationPending} onClick={() => { clearError(); setSelectedIssueForAssign(issue); setAssignmentPersonId(issue.assignedTo || ''); }} className="min-h-11 rounded-md border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50">{issue.assignedTo ? vi.screens.maintenance.phanCongLai : vi.screens.maintenance.phanCong}</button>}
                    {canStartMaintenance(currentUser, issue) && <button type="button" disabled={mutationPending} onClick={() => void runMutation(async () => { await updateIssueStatus(issue.id, 'in_progress'); setNotice({ tone: 'success', text: vi.screens.maintenance.daCapNhatTrangThaiSuCo }); })} className="min-h-11 rounded-md bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{vi.screens.maintenance.batDauXuLy}</button>}
                    {canResolveMaintenance(currentUser, issue) && <button type="button" disabled={mutationPending} onClick={() => { clearError(); setSelectedIssueForResolve(issue); setResolutionText(''); setResolutionCostText(issue.cost != null ? String(issue.cost) : ''); }} className="min-h-11 rounded-md bg-emerald-700 px-3 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-800 disabled:opacity-50">{vi.screens.maintenance.danhDauDaGiaiQuyet}</button>}
                    {canCloseMaintenance(currentUser, issue) && <button type="button" disabled={mutationPending} onClick={() => { clearError(); setSelectedIssueForClose(issue); setCloseReasonText(issue.resolution || ''); setCloseCostText(issue.cost != null ? String(issue.cost) : ''); }} className="min-h-11 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{vi.screens.maintenance.dongPhieu}</button>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedIssueForResolve && (
        <Modal isOpen={true} onClose={() => { clearError(); setSelectedIssueForResolve(null); }} title={vi.screens.maintenance.giaiQuyetSuCo(maintenanceIssueTitle(selectedIssueForResolve, spaces, assets), shortCode(selectedIssueForResolve.id))} error={mutationError} subtitle={vi.screens.maintenance.ghiNhanThongTinGiai}>
          <div className="space-y-4">
            <div><label htmlFor="maintenance-view-field-1" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.maintenance.tomTatGiaiPhap}</label><textarea id="maintenance-view-field-1" rows={3} required value={resolutionText} onChange={(e) => setResolutionText(e.target.value)} placeholder={vi.screens.maintenance.viDuThayTheGioang} className="min-h-28 w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500" /></div>
            {canEditMaintenanceCost(currentUser, selectedIssueForResolve.locationId, false) && (
              <div>
                <label htmlFor="maintenance-view-resolve-cost" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.maintenance.chiPhiSuaChuaTuyChon}</label>
                <input id="maintenance-view-resolve-cost" type="number" min={0} step="any" value={resolutionCostText} onChange={(e) => setResolutionCostText(e.target.value)} className={`${fieldClass} font-mono tabular-nums`} />
              </div>
            )}
            <div className="flex flex-col-reverse gap-2 pt-2 min-[430px]:flex-row min-[430px]:justify-end"><button type="button" disabled={mutationPending} onClick={() => { clearError(); setSelectedIssueForResolve(null); }} className="min-h-11 w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 min-[430px]:w-auto">{vi.common.cancel}</button><button type="button" disabled={mutationPending || !resolutionText.trim()} onClick={() => void handleResolveSubmit()} className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-50 min-[430px]:w-auto">{mutationPending ? vi.common.saving : vi.screens.maintenance.xacNhanGiaiQuyet}</button></div>
          </div>
        </Modal>
      )}

      {selectedIssueForClose && (
        <Modal isOpen={true} onClose={() => { clearError(); setSelectedIssueForClose(null); }} title={vi.screens.maintenance.dongPhieuTitle(maintenanceIssueTitle(selectedIssueForClose, spaces, assets), shortCode(selectedIssueForClose.id))} error={mutationError}>
          <div className="space-y-4">
            <div>
              <label htmlFor="maintenance-view-close-reason" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.maintenance.lyDoDongPhieu}</label>
              <textarea id="maintenance-view-close-reason" rows={3} required value={closeReasonText} onChange={(e) => setCloseReasonText(e.target.value)} placeholder={vi.screens.maintenance.viDuLyDoDongPhieu} className="min-h-28 w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500" />
            </div>
            {canEditMaintenanceCost(currentUser, selectedIssueForClose.locationId, false) && (
              <div>
                <label htmlFor="maintenance-view-close-cost" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.maintenance.chiPhiSuaChuaTuyChon}</label>
                <input id="maintenance-view-close-cost" type="number" min={0} step="any" value={closeCostText} onChange={(e) => setCloseCostText(e.target.value)} className={`${fieldClass} font-mono tabular-nums`} />
              </div>
            )}
            <div className="flex flex-col-reverse gap-2 pt-2 min-[430px]:flex-row min-[430px]:justify-end">
              <button type="button" disabled={mutationPending} onClick={() => { clearError(); setSelectedIssueForClose(null); }} className="min-h-11 w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 min-[430px]:w-auto">{vi.common.cancel}</button>
              <button type="button" disabled={mutationPending || !closeReasonText.trim()} onClick={() => void handleCloseSubmit()} className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 min-[430px]:w-auto">{mutationPending ? vi.common.saving : vi.screens.maintenance.xacNhanDongPhieu}</button>
            </div>
          </div>
        </Modal>
      )}

      {selectedIssueForAssign && (
        <Modal isOpen={true} onClose={() => { clearError(); setSelectedIssueForAssign(null); }} title={vi.screens.maintenance.phanCongSuCo(maintenanceIssueTitle(selectedIssueForAssign, spaces, assets), shortCode(selectedIssueForAssign.id))} subtitle={vi.screens.maintenance.baoGomQuanLyTaiCoSo} error={mutationError}>
          <div className="space-y-4">
            <div>
              <label htmlFor="maintenance-view-field-2" className="block text-xs font-semibold text-slate-700 mb-1">{vi.screens.maintenance.kyThuatVien}</label>
              <SearchableSelect
                id="maintenance-view-field-2"
                required
                value={assignmentPersonId}
                onChange={(val) => setAssignmentPersonId(val)}
                options={[
                  { value: '', label: vi.screens.maintenance.chonKyThuatVien },
                  ...assignmentPeople.map((person) => ({ value: person.id, label: person.name })),
                ]}
                className={fieldClass}
              />
            </div>
            <div className="flex flex-col-reverse gap-2 pt-2 min-[430px]:flex-row min-[430px]:justify-end"><button type="button" disabled={mutationPending} onClick={() => { clearError(); setSelectedIssueForAssign(null); }} className="min-h-11 w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 min-[430px]:w-auto">{vi.common.cancel}</button><button type="button" disabled={mutationPending || !assignmentPersonId} onClick={() => void handleAssignSubmit()} className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-50 min-[430px]:w-auto">{mutationPending ? vi.common.saving : vi.screens.maintenance.xacNhanPhanCong}</button></div>
          </div>
        </Modal>
      )}

      <Modal isOpen={isModalOpen} onClose={() => { clearError(); setIsModalOpen(false); }} title={vi.maintenance.reportIssue} subtitle={vi.screens.maintenance.mucDoNghiemTrongSe} maxWidth="lg" error={mutationError}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="maintenance-view-field-3" className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.location}</label>
              <SearchableSelect
                id="maintenance-view-field-3"
                required
                value={formData.locationId}
                onChange={(locationId) => {
                  const manager = canAssignMaintenanceAtLocation(currentUser, locationId);
                  const selfAssign = !manager && canSelfAssignMaintenanceAtLocation(currentUser, locationId);
                  const firstTechnician = preferredDefaultAssignee(locationId);
                  setFormData({ ...formData, locationId, spaceId: '', assetId: '', assignedTo: manager ? (firstTechnician?.id || '') : (selfAssign ? currentUser.id : '') });
                }}
                options={reportableLocations.map((loc) => ({
                  value: loc.id,
                  label: loc.name,
                  keywords: loc.code,
                }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="maintenance-view-field-4" className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.severity}</label>
              <SearchableSelect
                id="maintenance-view-field-4"
                required
                value={formData.severity}
                onChange={(val) => setFormData({ ...formData, severity: val as IssueSeverity })}
                options={[
                  { value: 'low', label: vi.screens.maintenance.thapLoiThamMyNho },
                  { value: 'normal', label: vi.screens.maintenance.binhThuongSuCoTieu },
                  { value: 'high', label: vi.screens.maintenance.caoAnhHuongKhaNang },
                  { value: 'critical', label: vi.screens.maintenance.nghiemTrongKhoaKhongGian },
                ]}
                className={fieldClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="maintenance-view-field-5" className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.space}</label>
              <SearchableSelect
                id="maintenance-view-field-5"
                value={formData.spaceId}
                onChange={(spaceId) => setFormData({ ...formData, spaceId })}
                options={[
                  { value: '', label: vi.screens.maintenance.toanBoCoSo },
                  ...availableSpaces.map((s) => ({
                    value: s.id,
                    label: `${s.name} (${s.code})`,
                    keywords: s.code,
                  })),
                ]}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="maintenance-view-field-6" className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.asset}</label>
              <SearchableSelect
                id="maintenance-view-field-6"
                value={formData.assetId}
                onChange={(assetId) => {
                  const selectedAsset = availableAssets.find((a) => a.id === assetId);
                  setFormData({ ...formData, assetId, spaceId: selectedAsset?.spaceId || formData.spaceId });
                }}
                options={[
                  { value: '', label: vi.screens.maintenance.khongLienQuanDenTai },
                  ...availableAssets.map((a) => ({
                    value: a.id,
                    label: `${a.name} (${a.code})`,
                    keywords: a.code,
                  })),
                ]}
                className={fieldClass}
              />
            </div>
          </div>
          {canAssignOnReport ? (
            <div>
              <label htmlFor="maintenance-view-field-7" className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.technician}</label>
              <SearchableSelect
                id="maintenance-view-field-7"
                value={formData.assignedTo}
                onChange={(assignedTo) => setFormData({ ...formData, assignedTo })}
                options={[
                  { value: '', label: vi.common.unassigned },
                  ...maintenancePeopleForLocation.map((p) => ({ value: p.id, label: p.name })),
                ]}
                className={fieldClass}
              />
            </div>
          ) : selfAssignOnReport ? (
            <div><label className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.technician}</label><div className={`${fieldClass} bg-slate-50 text-slate-600`}>{currentUser.name}{vi.screens.maintenance.tuNhanXuLy}</div></div>
          ) : null}
          <div><label htmlFor="maintenance-view-field-8" className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.description}</label><textarea id="maintenance-view-field-8" rows={3} required value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} placeholder={vi.screens.maintenance.moTaHienTuongVi} className="min-h-28 w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500" /></div>
          <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t border-slate-100 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:flex-row sm:justify-end sm:px-6"><button type="button" disabled={mutationPending} onClick={() => { clearError(); setIsModalOpen(false); }} className="min-h-11 w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:w-auto">{vi.common.cancel}</button><button disabled={mutationPending} type="submit" className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-50 sm:w-auto">{mutationPending ? vi.common.saving : vi.common.save}</button></div>
        </form>
      </Modal>
      <Notice notice={notice} onDismiss={() => setNotice(null)} />
    </div>
  );
};
