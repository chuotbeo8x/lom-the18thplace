import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, History, Package, Search, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useMutation } from '../../hooks/useMutation';
import { canRecordStockMovementType } from '../../services/permissionService';
import { InventoryService } from '../../services/inventoryService';
import { formatOperationalDateTime } from '../../services/operationalPresentation';
import { getActiveInventoryItems } from '../../services/inventoryAggregatePresentation';

export const OperationalInventoryView: React.FC = () => {
  const {
    currentUser,
    locations,
    currentLocationId,
    inventoryItems,
    inventoryCategories,
    stockLocations,
    stockBalances,
    stockMovements,
    locationInventorySettings,
    recordStockMovement,
  } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();
  const [activeTab, setActiveTab] = useState<'overview' | 'history'>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [isConsumptionOpen, setIsConsumptionOpen] = useState(false);
  const [consumptionError, setConsumptionError] = useState<string | null>(null);
  const [form, setForm] = useState({
    locationId: currentLocationId || locations[0]?.id || '',
    inventoryItemId: '',
    stockLocationId: '',
    quantity: 1,
    reason: '',
  });

  const activeItems = useMemo(() => getActiveInventoryItems(inventoryItems), [inventoryItems]);
  const scopeLocations = currentLocationId
    ? locations.filter((location) => location.id === currentLocationId)
    : locations;
  const mayConsume = scopeLocations.some((location) =>
    canRecordStockMovementType(currentUser, location.id, 'consumption')
  );
  const scopedStockLocations = stockLocations.filter((stockLocation) =>
    stockLocation.active && scopeLocations.some((location) => location.id === stockLocation.locationId)
  );
  const scopedMovements = stockMovements.filter((movement) =>
    scopeLocations.some((location) => location.id === movement.locationId)
  );
  const query = searchQuery.trim().toLowerCase();

  const itemSummaries = activeItems
    .map((item) => ({
      item,
      summary: InventoryService.calculateItemStockSummary(
        item.id,
        currentLocationId || undefined,
        inventoryItems,
        stockBalances,
        stockLocations,
        locationInventorySettings
      ),
    }))
    .filter(({ item }) => !query || item.name.toLowerCase().includes(query) || item.code.toLowerCase().includes(query));

  const formLocationStockLocations = stockLocations.filter(
    (stockLocation) => stockLocation.active && stockLocation.locationId === form.locationId
  );
  const selectedItem = activeItems.find((item) => item.id === form.inventoryItemId);

  const openConsumption = () => {
    const locationId = currentLocationId && canRecordStockMovementType(currentUser, currentLocationId, 'consumption')
      ? currentLocationId
      : scopeLocations.find((location) => canRecordStockMovementType(currentUser, location.id, 'consumption'))?.id || '';
    const firstStockLocation = stockLocations.find((stockLocation) => stockLocation.active && stockLocation.locationId === locationId);
    setForm({
      locationId,
      inventoryItemId: activeItems[0]?.id || '',
      stockLocationId: firstStockLocation?.id || '',
      quantity: 1,
      reason: '',
    });
    setConsumptionError(null);
    setIsConsumptionOpen(true);
  };

  const submitConsumption = (event: React.FormEvent) => runMutation(async () => {
    event.preventDefault();
    setConsumptionError(null);
    const item = activeItems.find((candidate) => candidate.id === form.inventoryItemId);
    const stockLocation = stockLocations.find((candidate) => candidate.id === form.stockLocationId);
    if (!item || !stockLocation || stockLocation.locationId !== form.locationId) {
      setConsumptionError('Vui lòng chọn vật tư và kho nguồn hợp lệ.');
      return;
    }
    if (!canRecordStockMovementType(currentUser, form.locationId, 'consumption')) {
      setConsumptionError('Bạn không có quyền ghi nhận sử dụng vật tư tại cơ sở này.');
      return;
    }
    if (!Number.isFinite(form.quantity) || form.quantity <= 0) {
      setConsumptionError('Số lượng phải lớn hơn 0.');
      return;
    }

    const result = await recordStockMovement({
      locationId: form.locationId,
      inventoryItemId: item.id,
      type: 'consumption',
      fromStockLocationId: stockLocation.id,
      toStockLocationId: undefined,
      quantity: form.quantity,
      unit: item.baseUnit,
      reason: form.reason.trim() || undefined,
      note: undefined,
      referenceType: 'manual',
    });

    if (!result.success) {
      setConsumptionError(result.error || 'Không thể ghi nhận sử dụng vật tư.');
      return;
    }
    setIsConsumptionOpen(false);
  });

  return (
    <div className="space-y-6 pb-12 animate-in fade-in duration-200">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}

      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <Package className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="break-words text-xl font-bold tracking-tight text-slate-900">Vật tư tiêu hao</h1>
            <p className="mt-1 break-words text-xs text-slate-500">
              Tồn kho và lịch sử trong phạm vi cơ sở được phép{mayConsume ? '; chỉ thao tác sử dụng vật tư thông thường' : ''}
            </p>
          </div>
        </div>
        {mayConsume && (
          <button
            type="button"
            onClick={openConsumption}
            className="flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 sm:w-auto"
          >
            <ArrowDownLeft className="h-4 w-4" /> Ghi nhận sử dụng vật tư
          </button>
        )}
      </div>

      <div className="flex overflow-x-auto rounded-xl border border-slate-200 bg-white px-3 shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`min-h-11 whitespace-nowrap border-b-2 px-3 text-xs font-semibold ${activeTab === 'overview' ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-600'}`}
        >
          Tồn kho
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex min-h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-xs font-semibold ${activeTab === 'history' ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-600'}`}
        >
          <History className="h-3.5 w-3.5" /> Lịch sử biến động
        </button>
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Tìm vật tư theo tên hoặc mã..."
                className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-base outline-hidden focus:ring-2 focus:ring-blue-500 sm:text-xs"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div className="overflow-x-auto overscroll-x-contain">
              <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3">Vật tư</th>
                    <th className="px-4 py-3">Danh mục</th>
                    <th className="px-4 py-3 text-center">Tồn</th>
                    <th className="px-4 py-3 text-center">Định mức</th>
                    <th className="px-4 py-3">Theo kho</th>
                    <th className="px-4 py-3">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {itemSummaries.map(({ item, summary }) => {
                    const category = inventoryCategories.find((candidate) => candidate.id === item.categoryId);
                    const balances = stockBalances.filter((balance) => balance.inventoryItemId === item.id);
                    return (
                      <tr key={item.id}>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{item.name}</div>
                          <div className="font-mono text-[10px] text-slate-400">{item.code}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{category?.name || 'Khác'}</td>
                        <td className="px-4 py-3 text-center font-mono font-bold text-slate-900">{summary.totalQuantity} {item.baseUnit}</td>
                        <td className="px-4 py-3 text-center font-mono text-slate-600">{summary.minimumStock}</td>
                        <td className="px-4 py-3">
                          <div className="flex max-w-xs flex-wrap gap-1">
                            {scopedStockLocations.map((stockLocation) => {
                              const quantity = balances.find((balance) => balance.stockLocationId === stockLocation.id)?.quantity || 0;
                              return <span key={stockLocation.id} className="rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">{stockLocation.name}: {quantity}</span>;
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${summary.status === 'healthy' ? 'bg-emerald-50 text-emerald-700' : summary.status === 'low_stock' ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'}`}>
                            {summary.status === 'healthy' ? 'An toàn' : summary.status === 'low_stock' ? 'Sắp hết' : 'Hết hàng'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {itemSummaries.length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Không có vật tư phù hợp.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
          <div className="overflow-x-auto overscroll-x-contain">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Thời gian</th>
                  <th className="px-4 py-3">Vật tư</th>
                  <th className="px-4 py-3">Loại</th>
                  <th className="px-4 py-3">Số lượng</th>
                  <th className="px-4 py-3">Người thực hiện</th>
                  <th className="px-4 py-3">Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedMovements.map((movement) => {
                  const item = inventoryItems.find((candidate) => candidate.id === movement.inventoryItemId);
                  const location = locations.find((candidate) => candidate.id === movement.locationId);
                  return (
                    <tr key={movement.id}>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[10px] text-slate-500">{formatOperationalDateTime(movement.createdAt, location?.timezone)}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{item?.name || 'Vật tư'}</td>
                      <td className="px-4 py-3 text-slate-600">{movement.type}</td>
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">{movement.quantity} {movement.unit}</td>
                      <td className="px-4 py-3 text-slate-600">{movement.performedBy}</td>
                      <td className="max-w-xs truncate px-4 py-3 text-slate-500">{movement.reason || movement.note || '—'}</td>
                    </tr>
                  );
                })}
                {scopedMovements.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Chưa có biến động kho trong phạm vi hiện tại.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isConsumptionOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="relative w-full max-w-lg rounded-2xl border border-slate-100 bg-white p-6 shadow-2xl">
            <button type="button" aria-label="Đóng" onClick={() => setIsConsumptionOpen(false)} className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600">
              <X className="h-4 w-4" />
            </button>
            <h2 className="text-lg font-bold text-slate-900">Ghi nhận sử dụng vật tư</h2>
            <p className="mt-1 text-xs text-slate-500">Chỉ tạo biến động consumption tại cơ sở được phân quyền.</p>

            <form onSubmit={submitConsumption} className="mt-5 space-y-4">
              {(mutationError || consumptionError) && <p role="alert" className="text-sm text-red-600">{consumptionError || mutationError}</p>}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Cơ sở</label>
                <select
                  value={form.locationId}
                  disabled={Boolean(currentLocationId)}
                  onChange={(event) => {
                    const locationId = event.target.value;
                    const firstStockLocation = stockLocations.find((candidate) => candidate.active && candidate.locationId === locationId);
                    setForm((previous) => ({ ...previous, locationId, stockLocationId: firstStockLocation?.id || '' }));
                  }}
                  className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs"
                >
                  {scopeLocations.filter((location) => canRecordStockMovementType(currentUser, location.id, 'consumption')).map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Vật tư</label>
                <select value={form.inventoryItemId} onChange={(event) => setForm((previous) => ({ ...previous, inventoryItemId: event.target.value }))} className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs">
                  {activeItems.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.code})</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Kho nguồn</label>
                <select value={form.stockLocationId} onChange={(event) => setForm((previous) => ({ ...previous, stockLocationId: event.target.value }))} className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs">
                  {formLocationStockLocations.map((stockLocation) => <option key={stockLocation.id} value={stockLocation.id}>{stockLocation.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Số lượng ({selectedItem?.baseUnit || 'đơn vị'})</label>
                <input type="number" min={1} value={form.quantity} onChange={(event) => setForm((previous) => ({ ...previous, quantity: Number(event.target.value) }))} className="min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Lý do / ghi chú</label>
                <input type="text" value={form.reason} onChange={(event) => setForm((previous) => ({ ...previous, reason: event.target.value }))} className="min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-xs" />
              </div>
              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-3 min-[430px]:flex-row min-[430px]:justify-end">
                <button type="button" onClick={() => setIsConsumptionOpen(false)} className="min-h-11 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600">Hủy</button>
                <button type="submit" disabled={mutationPending} className="min-h-11 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Xác nhận sử dụng</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};