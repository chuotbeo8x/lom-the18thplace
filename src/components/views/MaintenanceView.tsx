import { useMutation } from '../../hooks/useMutation';
import { hasCapabilityWithLocation, hasCapability } from '../../services/permissionService';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../common/Badge';
import { Modal } from '../common/Modal';
import { vi, formatDate } from '../../locales/vi';
import {
  Wrench,
  Plus,
  Search,
  AlertTriangle,
  User,
  Clock,
  CheckCircle2,
  Layers,
  Box,
  ShieldAlert,
} from 'lucide-react';
import { MaintenanceIssue, IssueSeverity, IssueStatus } from '../../types';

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
    addTask,
  } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();


  const [searchQuery, setSearchQuery] = useState('');
  const [filterSeverity, setFilterSeverity] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedIssueForResolve, setSelectedIssueForResolve] = useState<MaintenanceIssue | null>(null);
  const [resolutionText, setResolutionText] = useState('');

  // Form State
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

  const handleOpenCreateModal = () => {
    const locId = currentLocationId || (locations[0]?.id || '');
    setFormData({
      locationId: locId,
      spaceId: '',
      assetId: '',
      assignedTo: people[0]?.id || '',
      severity: 'normal',
      description: '',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => runMutation(async () => {
    e.preventDefault();
    if (!formData.description) return;

    await addIssue({
      organizationId: organization.id,
      locationId: formData.locationId,
      spaceId: formData.spaceId || undefined,
      assetId: formData.assetId || undefined,
      reportedBy: currentUser.name,
      assignedTo: formData.assignedTo || undefined,
      severity: formData.severity,
      description: formData.description,
      status: 'reported',
    });

    setIsModalOpen(false);
  });

  const handleResolveSubmit = () => runMutation(async () => {
    if (selectedIssueForResolve) {
      await updateIssueStatus(selectedIssueForResolve.id, 'resolved', resolutionText);
      setSelectedIssueForResolve(null);
      setResolutionText('');
    }
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{vi.maintenance.title}</h1>
          <p className="text-xs text-slate-500 mt-1">
            Báo cáo sự cố vận hành, hỏng hóc cơ sở vật chất và phân loại kỹ thuật ({filteredIssues.length} sự cố)
          </p>
        </div>
        <button
          disabled={mutationPending || !(locations.some(l => hasCapabilityWithLocation(currentUser, 'manageMaintenance', l.id)))} onClick={handleOpenCreateModal}
          className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" /> {vi.maintenance.reportIssue}
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder={vi.maintenance.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-slate-50/50"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <select
              value={filterSeverity}
              onChange={(e) => setFilterSeverity(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-white"
            >
              <option value="all">Tất cả mức độ</option>
              <option value="critical">Nghiêm trọng</option>
              <option value="high">Cao</option>
              <option value="normal">Bình thường</option>
              <option value="low">Thấp</option>
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-white"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="reported">Đã báo cáo</option>
              <option value="triaged">Đã phân loại</option>
              <option value="assigned">Đã phân công</option>
              <option value="in_progress">Đang xử lý</option>
              <option value="resolved">Đã giải quyết</option>
              <option value="closed">Đã đóng</option>
            </select>
          </div>
        </div>
      </div>

      {/* Issues Cards List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredIssues.map((issue) => {
          const loc = locations.find((l) => l.id === issue.locationId);
          const space = spaces.find((s) => s.id === issue.spaceId);
          const asset = assets.find((a) => a.id === issue.assetId);
          const assignee = people.find((p) => p.id === issue.assignedTo);

          return (
            <div
              key={issue.id}
              className={`p-4 bg-white rounded-xl border shadow-2xs space-y-3 hover:border-slate-300 transition-all ${
                issue.severity === 'critical' ? 'border-l-4 border-l-rose-600 border-slate-200' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-slate-900 text-xs">{issue.id}</span>
                <div className="flex items-center gap-1.5">
                  <Badge status={issue.severity} size="sm" />
                  <Badge status={issue.status} size="sm" />
                </div>
              </div>

              <p className="text-xs text-slate-800 font-medium leading-relaxed">{issue.description}</p>

              <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                <div>
                  <span className="font-semibold text-slate-400 block">Địa điểm & Không gian:</span>
                  <span className="text-slate-800">
                    {loc?.name} {space ? `• ${space.name}` : ''}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-400 block">Kỹ thuật viên phụ trách:</span>
                  <span className="text-slate-800">{assignee?.name || 'Chưa phân công'}</span>
                </div>
              </div>

              {asset && (
                <div className="text-[11px] bg-slate-50 p-2 rounded border border-slate-200 flex items-center gap-2">
                  <Box className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="font-semibold text-slate-900">{asset.name}</span>
                  <span className="font-mono text-slate-400 text-[10px]">({asset.code})</span>
                </div>
              )}

              {issue.resolution && (
                <div className="p-2 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-900">
                  <strong>Giải pháp:</strong> {issue.resolution}
                </div>
              )}

              <div className="pt-2 flex items-center justify-between text-xs">
                <span className="text-[11px] text-slate-400">
                  Báo cáo ngày {formatDate(issue.reportedAt)}
                </span>

                {issue.status !== 'resolved' && issue.status !== 'closed' && (
                  <button
                    disabled={mutationPending || !hasCapabilityWithLocation(currentUser, 'manageMaintenance', issue.locationId)} onClick={() => {
                      setSelectedIssueForResolve(issue);
                      setResolutionText('');
                    }}
                    className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-semibold text-xs shadow-2xs"
                  >
                    Đánh dấu đã giải quyết
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Resolve Modal */}
      {selectedIssueForResolve && (
        <Modal
          isOpen={true}
          onClose={() => setSelectedIssueForResolve(null)}
          title={`Giải quyết sự cố: ${selectedIssueForResolve.id}`}
          subtitle="Ghi nhận thông tin giải quyết để hoàn tất phiếu sự cố"
        >
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tóm tắt giải pháp *</label>
              <textarea
                rows={3}
                required
                value={resolutionText}
                onChange={(e) => setResolutionText(e.target.value)}
                placeholder="Ví dụ: Thay thế gioăng cao su van xả, khởi động lại cảm biến áp suất, đã kiểm tra hoạt động ổn định."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setSelectedIssueForResolve(null)}
                className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                {vi.common.cancel}
              </button>
              <button
                onClick={handleResolveSubmit}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-2xs"
              >
                Xác nhận giải quyết
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Report New Issue */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={vi.maintenance.reportIssue}
        subtitle="Mức độ nghiêm trọng sẽ tự động đánh dấu không gian cần bảo trì"
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.location}</label>
              <select
                required
                value={formData.locationId}
                onChange={(e) => setFormData({ ...formData, locationId: e.target.value, spaceId: '', assetId: '' })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.severity}</label>
              <select
                required
                value={formData.severity}
                onChange={(e) => setFormData({ ...formData, severity: e.target.value as any })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="low">Thấp (Lỗi thẩm mỹ nhỏ / định kỳ)</option>
                <option value="normal">Bình thường (Sự cố tiêu chuẩn)</option>
                <option value="high">Cao (Ảnh hưởng khả năng sử dụng)</option>
                <option value="critical">Nghiêm trọng (Khóa không gian & nguy cơ mất an toàn)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.space}</label>
              <select
                value={formData.spaceId}
                onChange={(e) => setFormData({ ...formData, spaceId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="">Toàn bộ cơ sở</option>
                {availableSpaces.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.asset}</label>
              <select
                value={formData.assetId}
                onChange={(e) => setFormData({ ...formData, assetId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              >
                <option value="">Không liên quan đến tài sản cụ thể</option>
                {availableAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kỹ thuật viên phụ trách</label>
            <select
              value={formData.assignedTo}
              onChange={(e) => setFormData({ ...formData, assignedTo: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
            >
              <option value="">Chưa phân công</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.roles.join(', ')})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.maintenance.modal.description}</label>
            <textarea
              rows={3}
              required
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Mô tả hiện tượng, vị trí sự cố và thiết bị bị ảnh hưởng..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
            />
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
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

