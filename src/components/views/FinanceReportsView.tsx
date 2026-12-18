import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Package,
  Receipt,
  Search,
  Wallet,
  Wrench,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useMutation } from '../../hooks/useMutation';
import { formatCurrency, getLocalizedStatus, vi } from '../../locales/vi';
import { downloadCsv } from '../../services/csvExport';
import { shortCode } from '../../services/displayCodes';
import { formatOperationalDate, formatOperationalDateTime } from '../../services/operationalPresentation';
import { canEditMaintenanceCost, canRecordBookingPayment } from '../../services/permissionService';
import type { Booking, BookingPayment, BookingPaymentType, MaintenanceIssue, PaymentMethod } from '../../types';
import { Badge } from '../common/Badge';
import { EmptyState } from '../common/EmptyState';
import { Modal } from '../common/Modal';
import { Notice, type NoticeMessage } from '../common/Notice';
import { SearchableSelect } from '../common/SearchableSelect';
import { StatCard } from '../common/StatCard';

type DatePreset = 'this_month' | 'last_month' | 'quarter' | 'all';
type FinanceTab = 'bookings_ar' | 'ledger' | 'costs_assets' | 'inventory';

const EXCLUDED_REVENUE_STATUSES = new Set(['draft', 'inquiry', 'cancelled', 'no_show']);
const EXCLUDED_REVENUE_TYPES = new Set(['internal', 'maintenance_block']);

function getPresetBounds(preset: DatePreset): { fromMs: number; toMs: number } {
  if (preset === 'all') return { fromMs: -Infinity, toMs: Infinity };
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  if (preset === 'this_month') {
    return {
      fromMs: new Date(y, m, 1, 0, 0, 0, 0).getTime(),
      toMs: new Date(y, m + 1, 0, 23, 59, 59, 999).getTime(),
    };
  }
  if (preset === 'last_month') {
    return {
      fromMs: new Date(y, m - 1, 1, 0, 0, 0, 0).getTime(),
      toMs: new Date(y, m, 0, 23, 59, 59, 999).getTime(),
    };
  }
  const quarterStartMonth = Math.floor(m / 3) * 3;
  return {
    fromMs: new Date(y, quarterStartMonth, 1, 0, 0, 0, 0).getTime(),
    toMs: new Date(y, quarterStartMonth + 3, 0, 23, 59, 59, 999).getTime(),
  };
}

function inRange(iso: string | undefined, bounds: { fromMs: number; toMs: number }): boolean {
  if (!iso) return bounds.fromMs === -Infinity;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) && ms >= bounds.fromMs && ms <= bounds.toMs;
}

export const FinanceReportsView: React.FC = () => {
  const {
    currentUser,
    currentLocationId,
    locations,
    bookings,
    bookingPayments,
    maintenanceIssues,
    assets,
    inventoryItems,
    stockMovements,
    bookingRange,
    ensureBookingRange,
    recordBookingPayment,
    updateMaintenanceCost,
  } = useApp();
  const { runMutation, requestOptions, mutationPending, mutationError, clearError } = useMutation();

  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<FinanceTab>('bookings_ar');
  const [arSearch, setArSearch] = useState('');
  const [onlyDue, setOnlyDue] = useState(false);
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [rangeLoading, setRangeLoading] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);

  const [paymentModalBooking, setPaymentModalBooking] = useState<Booking | null>(null);
  const [paymentForm, setPaymentForm] = useState<{
    type: BookingPaymentType;
    amount: string;
    method: PaymentMethod;
    referenceNo: string;
    note: string;
  }>({
    type: 'payment',
    amount: '',
    method: 'bank_transfer',
    referenceNo: '',
    note: '',
  });

  const [costModalIssue, setCostModalIssue] = useState<MaintenanceIssue | null>(null);
  const [costForm, setCostForm] = useState<{ cost: string; note: string }>({ cost: '', note: '' });

  const loadPresetRange = useCallback(async (targetPreset: DatePreset) => {
    if (!ensureBookingRange || targetPreset === 'this_month') {
      setRangeError(null);
      return;
    }
    const targetBounds = getPresetBounds(targetPreset);
    const nowIso = new Date().toISOString();
    const fromIso = Number.isFinite(targetBounds.fromMs)
      ? new Date(targetBounds.fromMs).toISOString()
      : new Date(Date.now() - 365 * 86_400_000).toISOString();
    const toIso = Number.isFinite(targetBounds.toMs) ? new Date(targetBounds.toMs).toISOString() : nowIso;
    setRangeLoading(true);
    setRangeError(null);
    try {
      await ensureBookingRange(fromIso, toIso);
    } catch (err) {
      setRangeError(err instanceof Error && err.message ? err.message : vi.screens.finance.taiDuLieuKyThatBai);
    } finally {
      setRangeLoading(false);
    }
  }, [ensureBookingRange]);

  useEffect(() => {
    void loadPresetRange(preset);
  }, [preset, loadPresetRange]);

  const effectiveLocationId = currentLocationId || (locationFilter !== 'all' ? locationFilter : null);
  const bounds = useMemo(() => getPresetBounds(preset), [preset]);
  const locationMap = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations]);
  const itemMap = useMemo(() => new Map(inventoryItems.map((i) => [i.id, i])), [inventoryItems]);

  const paymentStatsByBooking = useMemo(() => {
    const map = new Map<string, { grossIn: number; refunded: number; netPaid: number; count: number }>();
    for (const p of bookingPayments) {
      const prev = map.get(p.bookingId) ?? { grossIn: 0, refunded: 0, netPaid: 0, count: 0 };
      if (p.type === 'refund') {
        prev.refunded += p.amount;
        prev.netPaid -= p.amount;
      } else {
        prev.grossIn += p.amount;
        prev.netPaid += p.amount;
      }
      prev.count += 1;
      map.set(p.bookingId, prev);
    }
    return map;
  }, [bookingPayments]);

  const paidForBooking = (booking: Booking): { netPaid: number; refunded: number } => {
    const stats = paymentStatsByBooking.get(booking.id);
    if (stats && stats.count > 0) {
      return { netPaid: Math.max(0, stats.netPaid), refunded: stats.refunded };
    }
    if (booking.paymentStatus === 'paid') return { netPaid: booking.pricing.totalAmount, refunded: 0 };
    if (booking.paymentStatus === 'partial') return { netPaid: booking.depositAmount ?? 0, refunded: 0 };
    return { netPaid: 0, refunded: 0 };
  };

  const scopedBookings = useMemo(
    () =>
      bookings.filter(
        (b) => (!effectiveLocationId || b.locationId === effectiveLocationId) && inRange(b.startDateTime, bounds)
      ),
    [bookings, effectiveLocationId, bounds]
  );

  const scopedPayments = useMemo(
    () =>
      bookingPayments.filter(
        (p) => (!effectiveLocationId || p.locationId === effectiveLocationId) && inRange(p.receivedAt, bounds)
      ),
    [bookingPayments, effectiveLocationId, bounds]
  );

  const scopedIssues = useMemo(
    () =>
      maintenanceIssues.filter(
        (i) => (!effectiveLocationId || i.locationId === effectiveLocationId) && inRange(i.reportedAt, bounds)
      ),
    [maintenanceIssues, effectiveLocationId, bounds]
  );

  const scopedAssets = useMemo(
    () => assets.filter((a) => !effectiveLocationId || a.locationId === effectiveLocationId),
    [assets, effectiveLocationId]
  );

  const scopedReconciliationMovements = useMemo(
    () =>
      stockMovements.filter(
        (m) =>
          (!effectiveLocationId || m.locationId === effectiveLocationId) &&
          ['adjustment_in', 'adjustment_out', 'damaged', 'lost'].includes(m.type) &&
          inRange(m.createdAt, bounds)
      ),
    [stockMovements, effectiveLocationId, bounds]
  );

  const kpis = useMemo(() => {
    let recognizedRevenue = 0;
    let totalReceivable = 0;
    let arBookingCount = 0;

    for (const b of scopedBookings) {
      const { netPaid } = paidForBooking(b);
      if (!EXCLUDED_REVENUE_STATUSES.has(b.bookingStatus) && !EXCLUDED_REVENUE_TYPES.has(b.type)) {
        recognizedRevenue += b.pricing.totalAmount;
        const due = Math.max(0, b.pricing.totalAmount - netPaid);
        if (due > 0) {
          totalReceivable += due;
          arBookingCount += 1;
        }
      } else if ((b.bookingStatus === 'cancelled' || b.bookingStatus === 'no_show') && netPaid > 0) {
        arBookingCount += 1;
      }
    }

    const netCollected = scopedPayments.reduce(
      (sum, p) => (p.type === 'refund' ? sum - p.amount : sum + p.amount),
      0
    );
    const totalMaintenanceCost = scopedIssues.reduce((sum, i) => sum + (i.cost ?? 0), 0);
    const activeAssetValue = scopedAssets
      .filter((a) => a.condition !== 'lost' && a.condition !== 'disposed')
      .reduce((sum, a) => sum + (a.purchasePrice ?? 0), 0);

    return {
      recognizedRevenue,
      netCollected,
      totalReceivable,
      arBookingCount,
      totalMaintenanceCost,
      activeAssetValue,
    };
  }, [scopedBookings, scopedPayments, scopedIssues, scopedAssets, paymentStatsByBooking]);

  const paymentTypeLabel = (type: BookingPaymentType) => {
    if (type === 'deposit') return vi.screens.bookings.thuTienCoc;
    if (type === 'refund') return vi.screens.bookings.hoanTien;
    if (type === 'adjustment') return vi.screens.bookings.dieuChinhCongNo;
    return vi.screens.bookings.thuTienThanhToan;
  };

  const paymentMethodLabel = (method: PaymentMethod) => {
    if (method === 'cash') return vi.screens.bookings.tienMat;
    if (method === 'bank_transfer') return vi.screens.bookings.chuyenKhoan;
    if (method === 'card') return vi.screens.bookings.theNganHang;
    if (method === 'ota') return vi.screens.bookings.kenhOta;
    return vi.screens.bookings.phuongThucKhac;
  };

  const arFilteredBookings = useMemo(() => {
    const q = arSearch.trim().toLowerCase();
    return scopedBookings.filter((b) => {
      const { netPaid } = paidForBooking(b);
      const isCancelled = b.bookingStatus === 'cancelled' || b.bookingStatus === 'no_show';
      const due = isCancelled ? 0 : Math.max(0, b.pricing.totalAmount - netPaid);
      if (onlyDue && !(due > 0 || (isCancelled && netPaid > 0))) return false;
      if (!q) return true;
      const locName = (locationMap.get(b.locationId)?.name ?? '').toLowerCase();
      return (
        b.customer.name.toLowerCase().includes(q) ||
        shortCode(b.id).toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q) ||
        locName.includes(q)
      );
    });
  }, [scopedBookings, arSearch, onlyDue, locationMap, paymentStatsByBooking]);

  const hasMultiCurrency = useMemo(() => {
    const set = new Set<string>();
    for (const b of scopedBookings) set.add((b.pricing.currency || 'VND').toUpperCase());
    for (const p of scopedPayments) set.add((p.currency || 'VND').toUpperCase());
    return set.size > 1;
  }, [scopedBookings, scopedPayments]);

  const openPaymentModal = (booking: Booking) => {
    clearError();
    const { netPaid } = paidForBooking(booking);
    const remaining = Math.max(0, booking.pricing.totalAmount - netPaid);
    const isCancelledWithPaid = (booking.bookingStatus === 'cancelled' || booking.bookingStatus === 'no_show') && netPaid > 0;
    setPaymentModalBooking(booking);
    setPaymentForm({
      type: isCancelledWithPaid ? 'refund' : 'payment',
      amount: String(isCancelledWithPaid ? netPaid : remaining || booking.pricing.totalAmount || 0),
      method: 'bank_transfer',
      referenceNo: '',
      note: '',
    });
  };

  const handlePaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalBooking || !recordBookingPayment) return;
    void (async () => {
      const ok = await runMutation(async () => {
        const amount = Number(paymentForm.amount);
        if (!Number.isFinite(amount) || amount <= 0) {
          throw new Error(vi.screens.operationalInventory.soLuongPhaiLonHon);
        }
        const payment = {
          bookingId: paymentModalBooking.id,
          type: paymentForm.type,
          amount,
          method: paymentForm.method,
          referenceNo: paymentForm.referenceNo || undefined,
          note: paymentForm.note || undefined,
        };
        await recordBookingPayment(payment, requestOptions(payment));
        setPaymentModalBooking(null);
      });
      if (ok) setNotice({ tone: 'success', text: vi.screens.finance.daGhiNhanGiaoDich });
    })();
  };

  const openCostModal = (issue: MaintenanceIssue) => {
    clearError();
    setCostModalIssue(issue);
    setCostForm({ cost: issue.cost != null ? String(issue.cost) : '', note: '' });
  };

  const handleCostSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!costModalIssue || !updateMaintenanceCost) return;
    void (async () => {
      const ok = await runMutation(async () => {
        const parsedCost = Number(costForm.cost);
        if (!Number.isFinite(parsedCost) || parsedCost < 0) {
          throw new Error(vi.screens.finance.chiPhiSuaChua);
        }
        await updateMaintenanceCost(costModalIssue.id, parsedCost, costForm.note || undefined);
        setCostModalIssue(null);
      });
      if (ok) setNotice({ tone: 'success', text: vi.screens.finance.daCapNhatChiPhi });
    })();
  };

  const currentTabRowCount =
    activeTab === 'bookings_ar'
      ? arFilteredBookings.length
      : activeTab === 'ledger'
        ? scopedPayments.length
        : activeTab === 'costs_assets'
          ? scopedIssues.length
          : scopedReconciliationMovements.length;

  const handleExportCurrentTab = () => {
    if (currentTabRowCount === 0) return;
    if (activeTab === 'bookings_ar') {
      downloadCsv(
        'bookings-ar.csv',
        [
          vi.bookings.table.id,
          vi.common.location,
          vi.bookings.table.customer,
          vi.bookings.table.status,
          vi.bookings.table.payment,
          vi.screens.finance.tongTienDon,
          vi.screens.finance.daThu,
          vi.screens.finance.conNo,
        ],
        arFilteredBookings.map((b) => {
          const { netPaid } = paidForBooking(b);
          const due = Math.max(0, b.pricing.totalAmount - netPaid);
          return [
            b.id,
            locationMap.get(b.locationId)?.name ?? b.locationId,
            b.customer.name,
            getLocalizedStatus(b.bookingStatus),
            getLocalizedStatus(b.paymentStatus),
            b.pricing.totalAmount,
            netPaid,
            due,
          ];
        })
      );
      setNotice({ tone: 'success', text: vi.screens.finance.daXuatCsv(arFilteredBookings.length) });
      return;
    }
    if (activeTab === 'ledger') {
      downloadCsv(
        'payment-ledger.csv',
        [
          vi.screens.finance.ngayGiaoDich,
          vi.common.location,
          vi.bookings.table.id,
          vi.screens.bookings.loaiGiaoDich,
          vi.screens.finance.phuongThuc,
          vi.screens.bookings.soTien,
          vi.screens.finance.maThamChieu,
          vi.screens.finance.nguoiGhiNhan,
          vi.common.notes,
        ],
        scopedPayments.map((p: BookingPayment) => [
          p.receivedAt,
          locationMap.get(p.locationId)?.name ?? p.locationId,
          p.bookingId,
          paymentTypeLabel(p.type),
          paymentMethodLabel(p.method),
          p.type === 'refund' ? -p.amount : p.amount,
          p.referenceNo ?? '',
          p.recordedByName,
          p.note ?? '',
        ])
      );
      setNotice({ tone: 'success', text: vi.screens.finance.daXuatCsv(scopedPayments.length) });
      return;
    }
    if (activeTab === 'costs_assets') {
      downloadCsv(
        'maintenance-costs.csv',
        [
          vi.screens.finance.ngayBaoCao,
          vi.common.location,
          vi.common.description,
          vi.screens.finance.mucDoCsvHeader,
          vi.screens.finance.trangThaiSuCo,
          vi.screens.finance.chiPhiSuaChua,
        ],
        scopedIssues.map((i) => [
          i.reportedAt,
          locationMap.get(i.locationId)?.name ?? i.locationId,
          i.description,
          getLocalizedStatus(i.severity),
          getLocalizedStatus(i.status),
          i.cost ?? 0,
        ])
      );
      setNotice({ tone: 'success', text: vi.screens.finance.daXuatCsv(scopedIssues.length) });
      return;
    }
    downloadCsv(
      'inventory-reconciliation.csv',
      [
        vi.screens.finance.ngayGiaoDich,
        vi.common.location,
        vi.screens.stockMovementsTab.vatTu,
        vi.common.type,
        vi.inventory.fields.quantity,
        vi.inventory.fields.unit,
        vi.inventory.fields.reason,
        vi.screens.finance.nguoiGhiNhan,
      ],
      scopedReconciliationMovements.map((m) => [
        m.createdAt,
        locationMap.get(m.locationId)?.name ?? m.locationId,
        itemMap.get(m.inventoryItemId)?.name ?? m.inventoryItemId,
        getLocalizedStatus(m.type),
        m.quantity,
        m.unit,
        m.reason ?? '',
        m.performedBy,
      ])
    );
    setNotice({ tone: 'success', text: vi.screens.finance.daXuatCsv(scopedReconciliationMovements.length) });
  };

  const activeTimeZone = effectiveLocationId ? locationMap.get(effectiveLocationId)?.timezone : undefined;

  return (
    <div className="space-y-6 pb-12">
      <Notice notice={notice} onDismiss={() => setNotice(null)} />
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:p-6">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">{vi.screens.finance.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{vi.screens.finance.subtitle}</p>
          {bookingRange && (
            <p className="mt-1 text-xs tabular-nums text-slate-600">
              {vi.screens.finance.phamViDuLieuDaTai(
                formatOperationalDate(bookingRange.from, activeTimeZone),
                formatOperationalDate(bookingRange.to, activeTimeZone),
              )}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SearchableSelect
            aria-label={vi.screens.finance.khoangThoiGian}
            value={preset}
            onChange={(val) => setPreset(val as DatePreset)}
            options={[
              { value: 'this_month', label: vi.screens.finance.thangNay },
              { value: 'last_month', label: vi.screens.finance.thangTruoc },
              { value: 'quarter', label: vi.screens.finance.quyNay },
              { value: 'all', label: vi.screens.finance.tatCaDaTai },
            ]}
            className="min-h-11 lg:min-h-10 w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs font-medium text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          />

          {!currentLocationId && locations.length > 1 && (
            <SearchableSelect
              aria-label={vi.common.location}
              value={locationFilter}
              onChange={(val) => setLocationFilter(val)}
              options={[
                { value: 'all', label: vi.common.all },
                ...locations.map((l) => ({
                  value: l.id,
                  label: l.name,
                  keywords: l.code,
                })),
              ]}
              className="min-h-11 lg:min-h-10 w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs font-medium text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            />
          )}

          <button
            type="button"
            disabled={currentTabRowCount === 0}
            onClick={handleExportCurrentTab}
            className="inline-flex min-h-11 lg:min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4 text-slate-600" aria-hidden="true" />
            {vi.screens.finance.xuatCsv}
          </button>
        </div>
      </div>

      {rangeLoading && (
        <div role="status" className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-medium text-indigo-800">
          {vi.screens.finance.dangTaiDuLieuKy}
        </div>
      )}

      {rangeError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          <span>{rangeError}</span>
          <button
            type="button"
            onClick={() => void loadPresetRange(preset)}
            className="min-h-10 rounded-lg border border-rose-300 bg-white px-3 py-1 font-semibold text-rose-700 hover:bg-rose-100"
          >
            {vi.errors.retry}
          </button>
        </div>
      )}

      {hasMultiCurrency && (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          {vi.screens.finance.canhBaoDaTienTe}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title={vi.screens.finance.doanhThuGhiNhan}
          value={formatCurrency(kpis.recognizedRevenue)}
          subtitle={vi.screens.finance.donKhongTinhDoanhThu}
          icon={Wallet}
          color="indigo"
        />
        <StatCard
          title={vi.screens.finance.thucThuRong}
          value={formatCurrency(kpis.netCollected)}
          subtitle={vi.screens.finance.tongGiaoDichThuChi(scopedPayments.length)}
          icon={Receipt}
          color="emerald"
        />
        <StatCard
          title={vi.screens.finance.congNoPhaiThu}
          value={formatCurrency(kpis.totalReceivable)}
          subtitle={vi.screens.finance.donConNo(kpis.arBookingCount)}
          icon={AlertTriangle}
          color="amber"
        />
        <StatCard
          title={vi.screens.finance.chiPhiBaoTriVaTaiSan}
          value={formatCurrency(kpis.totalMaintenanceCost)}
          subtitle={vi.screens.finance.tongNguyenGiaTaiSan(formatCurrency(kpis.activeAssetValue))}
          icon={Wrench}
          color="slate"
        />
      </div>

      <div role="tablist" className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {(
          [
            { id: 'bookings_ar', label: vi.screens.finance.tabCongNo, icon: Wallet },
            { id: 'ledger', label: vi.screens.finance.tabSoThuChi, icon: Receipt },
            { id: 'costs_assets', label: vi.screens.finance.tabBaoTriTaiSan, icon: Wrench },
            { id: 'inventory', label: vi.screens.finance.tabDoiSoatKho, icon: Package },
          ] as Array<{ id: FinanceTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-11 lg:min-h-10 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'bookings_ar' && (
        <div className="space-y-3">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:w-80">
              <Search aria-hidden="true" className="absolute left-3 top-3.5 h-4 w-4 text-slate-600" />
              <input
                aria-label={vi.screens.finance.timKiemTheoKhachMa}
                type="text"
                value={arSearch}
                onChange={(e) => setArSearch(e.target.value)}
                placeholder={vi.screens.finance.timKiemTheoKhachMa}
                className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-base sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              />
            </div>
            <label className="inline-flex min-h-11 items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyDue}
                onChange={(e) => setOnlyDue(e.target.checked)}
                className="h-6 w-6 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              {vi.screens.finance.chiXemConNoHoacHoan}
            </label>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
            {arFilteredBookings.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  compact
                  title={vi.screens.finance.chuaCoDuLieuPhuHop}
                  isFiltered={scopedBookings.length > 0 && Boolean(arSearch.trim() || onlyDue)}
                  onClearFilters={() => {
                    setArSearch('');
                    setOnlyDue(false);
                  }}
                />
              </div>
            ) : (
              <>
                <ul className="divide-y divide-slate-100 md:hidden" aria-label={vi.screens.finance.tabCongNo}>
                  {arFilteredBookings.map((b) => {
                    const loc = locationMap.get(b.locationId);
                    const { netPaid } = paidForBooking(b);
                    const isCancelled = b.bookingStatus === 'cancelled' || b.bookingStatus === 'no_show';
                    const due = isCancelled ? 0 : Math.max(0, b.pricing.totalAmount - netPaid);
                    const canPay = Boolean(recordBookingPayment) && canRecordBookingPayment(currentUser, b.locationId, 'payment', b.bookingStatus);
                    const canRefund = Boolean(recordBookingPayment) && canRecordBookingPayment(currentUser, b.locationId, 'refund', b.bookingStatus);
                    return (
                      <li key={b.id} className="space-y-2 p-4 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900">{b.customer.name}</div>
                            <div className="font-mono text-slate-600">#{shortCode(b.id)} · {loc?.name ?? b.locationId}</div>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <Badge status={b.bookingStatus} size="sm" />
                            <Badge status={b.paymentStatus} size="sm" />
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 tabular-nums">
                          <div>
                            <div className="text-slate-600">{vi.screens.finance.tongTienDon}</div>
                            <div className="font-bold text-slate-900">{formatCurrency(b.pricing.totalAmount, b.pricing.currency)}</div>
                          </div>
                          <div>
                            <div className="text-slate-600">{vi.screens.finance.daThu}</div>
                            <div className="font-bold text-emerald-700">{formatCurrency(netPaid, b.pricing.currency)}</div>
                          </div>
                          <div>
                            <div className="text-slate-600">{vi.screens.finance.conNo}</div>
                            <div className={`font-bold ${due > 0 ? 'text-amber-700' : 'text-slate-600'}`}>{formatCurrency(due, b.pricing.currency)}</div>
                          </div>
                        </div>
                        {(canPay || canRefund) && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              disabled={mutationPending}
                              onClick={() => openPaymentModal(b)}
                              className="min-h-11 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                            >
                              {vi.screens.bookings.chiTietThanhToan}
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <div className="hidden overflow-x-auto md:block">
                  <table className="min-w-[820px] w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">{vi.bookings.table.customer}</th>
                        <th className="px-4 py-3">{vi.common.location}</th>
                        <th className="px-4 py-3">{vi.bookings.table.status}</th>
                        <th className="px-4 py-3">{vi.bookings.table.payment}</th>
                        <th className="px-4 py-3 text-right">{vi.screens.finance.tongTienDon}</th>
                        <th className="px-4 py-3 text-right">{vi.screens.finance.daThu}</th>
                        <th className="px-4 py-3 text-right">{vi.screens.finance.conNo}</th>
                        <th className="px-4 py-3 text-right">{vi.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {arFilteredBookings.map((b) => {
                        const loc = locationMap.get(b.locationId);
                        const { netPaid } = paidForBooking(b);
                        const isCancelled = b.bookingStatus === 'cancelled' || b.bookingStatus === 'no_show';
                        const due = isCancelled ? 0 : Math.max(0, b.pricing.totalAmount - netPaid);
                        const canPay = Boolean(recordBookingPayment) && canRecordBookingPayment(currentUser, b.locationId, 'payment', b.bookingStatus);
                        const canRefund = Boolean(recordBookingPayment) && canRecordBookingPayment(currentUser, b.locationId, 'refund', b.bookingStatus);
                        const unpaidClosed = b.bookingStatus === 'checked_out' && due > 0;
                        const cancelledUnrefunded = isCancelled && netPaid > 0;

                        return (
                          <tr key={b.id} className="hover:bg-slate-50/60">
                            <td className="px-4 py-3 font-medium text-slate-900">
                              <div>{b.customer.name}</div>
                              <div className="font-mono text-xs text-slate-600">{b.id.slice(0, 8)}</div>
                              {unpaidClosed && (
                                <div className="mt-1 text-xs font-semibold text-amber-700">{vi.screens.finance.canhBaoDonDongConNo}</div>
                              )}
                              {cancelledUnrefunded && (
                                <div className="mt-1 text-xs font-semibold text-rose-700">{vi.screens.finance.canhBaoHuyConTien}</div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-slate-600">{loc?.name ?? b.locationId}</td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <Badge status={b.bookingStatus} size="sm" />
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <Badge status={b.paymentStatus} size="sm" />
                            </td>
                            <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap text-slate-900">
                              {formatCurrency(b.pricing.totalAmount, b.pricing.currency)}
                            </td>
                            <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap text-emerald-700">
                              {formatCurrency(netPaid, b.pricing.currency)}
                            </td>
                            <td className={`px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap ${due > 0 ? 'text-amber-700' : 'text-slate-600'}`}>
                              {formatCurrency(due, b.pricing.currency)}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              {(canPay || canRefund) && (
                                <button
                                  type="button"
                                  disabled={mutationPending}
                                  onClick={() => openPaymentModal(b)}
                                  className="min-h-9 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                                >
                                  {vi.screens.bookings.chiTietThanhToan}
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {activeTab === 'ledger' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
          {scopedPayments.length === 0 ? (
            <div className="p-4">
              <EmptyState compact title={vi.screens.finance.chuaCoGiaoDich} />
            </div>
          ) : (
            <>
              <ul className="divide-y divide-slate-100 md:hidden" aria-label={vi.screens.finance.tabSoThuChi}>
                {scopedPayments.map((p) => {
                  const loc = locationMap.get(p.locationId);
                  const isRefund = p.type === 'refund';
                  return (
                    <li key={p.id} className="space-y-1.5 p-4 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900">{paymentTypeLabel(p.type)}</span>
                          <span className="text-slate-600"> · {paymentMethodLabel(p.method)}</span>
                          <div className="text-slate-600">{loc?.name ?? p.locationId} · #{shortCode(p.bookingId)}</div>
                        </div>
                        <span className={`font-mono font-bold tabular-nums shrink-0 ${isRefund ? 'text-rose-700' : 'text-emerald-700'}`}>
                          {isRefund ? '-' : '+'}{formatCurrency(p.amount, p.currency)}
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2 text-slate-600 tabular-nums">
                        <span>{formatOperationalDateTime(p.receivedAt, loc?.timezone)}</span>
                        <span>{p.recordedByName || '—'}{p.referenceNo ? ` · ${p.referenceNo}` : ''}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="hidden overflow-x-auto md:block">
                <table className="min-w-[840px] w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">{vi.screens.finance.ngayGiaoDich}</th>
                      <th className="px-4 py-3">{vi.common.location}</th>
                      <th className="px-4 py-3">{vi.bookings.table.id}</th>
                      <th className="px-4 py-3">{vi.screens.bookings.loaiGiaoDich}</th>
                      <th className="px-4 py-3">{vi.screens.finance.phuongThuc}</th>
                      <th className="px-4 py-3">{vi.screens.finance.maThamChieu}</th>
                      <th className="px-4 py-3">{vi.screens.finance.nguoiGhiNhan}</th>
                      <th className="px-4 py-3 text-right">{vi.screens.bookings.soTien}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {scopedPayments.map((p) => {
                      const loc = locationMap.get(p.locationId);
                      const isRefund = p.type === 'refund';
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-600">
                            {formatOperationalDateTime(p.receivedAt, loc?.timezone)}
                          </td>
                          <td className="px-4 py-3 text-slate-700">{loc?.name ?? p.locationId}</td>
                          <td className="px-4 py-3 font-mono text-slate-600">{p.bookingId.slice(0, 8)}</td>
                          <td className="px-4 py-3 font-medium text-slate-900">
                            <span className="inline-flex items-center gap-1">
                              {isRefund ? (
                                <ArrowUpRight className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                              ) : (
                                <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                              )}
                              {paymentTypeLabel(p.type)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-600">{paymentMethodLabel(p.method)}</td>
                          <td className="px-4 py-3 font-mono text-slate-600">{p.referenceNo || '—'}</td>
                          <td className="px-4 py-3 text-slate-600">{p.recordedByName || '—'}</td>
                          <td className={`px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap ${isRefund ? 'text-rose-700' : 'text-emerald-700'}`}>
                            {isRefund ? '-' : '+'}
                            {formatCurrency(p.amount, p.currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === 'costs_assets' && (
        <div className="space-y-6">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div className="border-b border-slate-100 px-4 py-3 font-semibold text-sm text-slate-900">
              {vi.nav.maintenance}
            </div>
            {scopedIssues.length === 0 ? (
              <div className="p-4">
                <EmptyState compact title={vi.screens.finance.chuaCoSuCoBaoTri} />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-[720px] w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">{vi.screens.finance.ngayBaoCao}</th>
                      <th className="px-4 py-3">{vi.common.location}</th>
                      <th className="px-4 py-3">{vi.common.description}</th>
                      <th className="px-4 py-3">{vi.screens.finance.trangThaiSuCo}</th>
                      <th className="px-4 py-3 text-right">{vi.screens.finance.chiPhiSuaChua}</th>
                      <th className="px-4 py-3 text-right">{vi.common.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {scopedIssues.map((issue) => {
                      const loc = locationMap.get(issue.locationId);
                      const canEditCost = Boolean(updateMaintenanceCost) &&
                        canEditMaintenanceCost(currentUser, issue.locationId, issue.status === 'closed');
                      return (
                        <tr key={issue.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-600">
                            {formatOperationalDateTime(issue.reportedAt, loc?.timezone)}
                          </td>
                          <td className="px-4 py-3 text-slate-700">{loc?.name ?? issue.locationId}</td>
                          <td className="px-4 py-3 text-slate-900">{issue.description}</td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge status={issue.status} size="sm" />
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap text-slate-900">
                            {issue.cost != null ? formatCurrency(issue.cost) : '—'}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {canEditCost && (
                              <button
                                type="button"
                                disabled={mutationPending}
                                onClick={() => openCostModal(issue)}
                                className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                              >
                                {vi.screens.finance.capNhatChiPhi}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div className="border-b border-slate-100 px-4 py-3 font-semibold text-sm text-slate-900">
              {vi.screens.finance.giaTriTaiSanTheoCoSo}
            </div>
            {scopedAssets.length === 0 ? (
              <div className="p-4">
                <EmptyState compact title={vi.screens.finance.chuaCoTaiSanCoSo} />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-[720px] w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">{vi.common.location}</th>
                      <th className="px-4 py-3">{vi.assets.modal.name}</th>
                      <th className="px-4 py-3">{vi.common.status}</th>
                      <th className="px-4 py-3">{vi.screens.assets.ngayMua}</th>
                      <th className="px-4 py-3">{vi.screens.assets.nhaCungCap}</th>
                      <th className="px-4 py-3 text-right">{vi.assets.modal.price}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {scopedAssets.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 text-slate-600">{locationMap.get(a.locationId)?.name ?? a.locationId}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {a.name} <span className="font-mono text-slate-600">({a.code})</span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge status={a.condition} size="sm" />
                        </td>
                        <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-600">{a.purchaseDate || '—'}</td>
                        <td className="px-4 py-3 text-slate-600">{a.supplier || '—'}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap text-slate-900">
                          {a.purchasePrice != null ? formatCurrency(a.purchasePrice) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'inventory' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
          <div className="border-b border-slate-100 px-4 py-3 font-semibold text-sm text-slate-900">
            {vi.screens.finance.dieuChinhVaHaoHutKho}
          </div>
          {scopedReconciliationMovements.length === 0 ? (
            <div className="p-4">
              <EmptyState compact title={vi.screens.finance.chuaCoDuLieuKhoDoiSoat} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-[760px] w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">{vi.screens.finance.ngayGiaoDich}</th>
                    <th className="px-4 py-3">{vi.common.location}</th>
                    <th className="px-4 py-3">{vi.screens.stockMovementsTab.vatTu}</th>
                    <th className="px-4 py-3">{vi.common.type}</th>
                    <th className="px-4 py-3 text-right">{vi.inventory.fields.quantity}</th>
                    <th className="px-4 py-3">{vi.inventory.fields.reason}</th>
                    <th className="px-4 py-3">{vi.screens.finance.nguoiGhiNhan}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scopedReconciliationMovements.map((m) => {
                    const loc = locationMap.get(m.locationId);
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-600">{formatOperationalDateTime(m.createdAt, loc?.timezone)}</td>
                        <td className="px-4 py-3 text-slate-700">{loc?.name ?? m.locationId}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">{itemMap.get(m.inventoryItemId)?.name ?? m.inventoryItemId}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge status={m.type} size="sm" />
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap text-slate-900">
                          {m.quantity} {m.unit}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{m.reason || '—'}</td>
                        <td className="px-4 py-3 text-slate-600">{m.performedBy || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Modal
        isOpen={Boolean(paymentModalBooking)}
        onClose={() => {
          clearError();
          setPaymentModalBooking(null);
        }}
        title={vi.screens.bookings.chiTietThanhToan}
        subtitle={paymentModalBooking ? `${paymentModalBooking.customer.name} · ${formatCurrency(paymentModalBooking.pricing.totalAmount, paymentModalBooking.pricing.currency)}` : undefined}
        error={mutationError}
      >
        {paymentModalBooking && (
          <form onSubmit={handlePaymentSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="finance-payment-field-1" className="mb-1 block text-xs font-semibold text-slate-700">{vi.screens.bookings.loaiGiaoDich}</label>
                <SearchableSelect
                  id="finance-payment-field-1"
                  value={paymentForm.type}
                  onChange={(val) => setPaymentForm({ ...paymentForm, type: val as BookingPaymentType })}
                  options={[
                    ...(canRecordBookingPayment(currentUser, paymentModalBooking.locationId, 'deposit', paymentModalBooking.bookingStatus)
                      ? [{ value: 'deposit', label: vi.screens.bookings.thuTienCoc }]
                      : []),
                    ...(canRecordBookingPayment(currentUser, paymentModalBooking.locationId, 'payment', paymentModalBooking.bookingStatus)
                      ? [{ value: 'payment', label: vi.screens.bookings.thuTienThanhToan }]
                      : []),
                    ...(canRecordBookingPayment(currentUser, paymentModalBooking.locationId, 'refund', paymentModalBooking.bookingStatus)
                      ? [{ value: 'refund', label: vi.screens.bookings.hoanTien }]
                      : []),
                    ...(canRecordBookingPayment(currentUser, paymentModalBooking.locationId, 'adjustment', paymentModalBooking.bookingStatus)
                      ? [{ value: 'adjustment', label: vi.screens.bookings.dieuChinhCongNo }]
                      : []),
                  ]}
                  className="min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                />
              </div>
              <div>
                <label htmlFor="finance-payment-field-2" className="mb-1 block text-xs font-semibold text-slate-700">{vi.screens.bookings.phuongThucThanhToan}</label>
                <SearchableSelect
                  id="finance-payment-field-2"
                  value={paymentForm.method}
                  onChange={(val) => setPaymentForm({ ...paymentForm, method: val as PaymentMethod })}
                  options={[
                    { value: 'bank_transfer', label: vi.screens.bookings.chuyenKhoan },
                    { value: 'cash', label: vi.screens.bookings.tienMat },
                    { value: 'card', label: vi.screens.bookings.theNganHang },
                    { value: 'ota', label: vi.screens.bookings.kenhOta },
                    { value: 'other', label: vi.screens.bookings.phuongThucKhac },
                  ]}
                  className="min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="finance-payment-field-3" className="mb-1 block text-xs font-semibold text-slate-700">{vi.screens.bookings.soTien}</label>
                <input
                  id="finance-payment-field-3"
                  type="number"
                  min={1}
                  required
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                  className="min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base font-mono tabular-nums sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                />
                {Number(paymentForm.amount) > 0 && (
                  <p className="mt-1 text-xs font-medium tabular-nums text-indigo-700">
                    {vi.screens.bookings.xemTruocSoTien(formatCurrency(Number(paymentForm.amount), paymentModalBooking.pricing.currency))}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="finance-payment-field-4" className="mb-1 block text-xs font-semibold text-slate-700">{vi.screens.bookings.soChungTuThamChieu}</label>
                <input
                  id="finance-payment-field-4"
                  type="text"
                  value={paymentForm.referenceNo}
                  onChange={(e) => setPaymentForm({ ...paymentForm, referenceNo: e.target.value })}
                  className="min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                />
              </div>
            </div>

            <div>
              <label htmlFor="finance-payment-field-5" className="mb-1 block text-xs font-semibold text-slate-700">{vi.screens.bookings.ghiChuGiaoDich}</label>
              <input
                id="finance-payment-field-5"
                type="text"
                value={paymentForm.note}
                onChange={(e) => setPaymentForm({ ...paymentForm, note: e.target.value })}
                className="min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={mutationPending}
                onClick={() => {
                  clearError();
                  setPaymentModalBooking(null);
                }}
                className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {vi.common.cancel}
              </button>
              <button
                type="submit"
                disabled={mutationPending}
                className="min-h-11 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {mutationPending ? vi.common.saving : vi.common.confirm}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        isOpen={Boolean(costModalIssue)}
        onClose={() => {
          clearError();
          setCostModalIssue(null);
        }}
        title={vi.screens.finance.capNhatChiPhi}
        subtitle={costModalIssue?.description}
        error={mutationError}
      >
        {costModalIssue && (
          <form onSubmit={handleCostSubmit} className="space-y-4">
            <div>
              <label htmlFor="finance-cost-field-1" className="mb-1 block text-xs font-semibold text-slate-700">{vi.screens.finance.chiPhiSuaChua}</label>
              <input
                id="finance-cost-field-1"
                type="number"
                min={0}
                required
                value={costForm.cost}
                onChange={(e) => setCostForm({ ...costForm, cost: e.target.value })}
                className="min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base font-mono tabular-nums sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              />
              {Number(costForm.cost) > 0 && (
                <p className="mt-1 text-xs font-medium tabular-nums text-indigo-700">
                  {vi.screens.bookings.xemTruocSoTien(formatCurrency(Number(costForm.cost)))}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="finance-cost-field-2" className="mb-1 block text-xs font-semibold text-slate-700">{vi.screens.finance.ghiChuChiPhi}</label>
              <input
                id="finance-cost-field-2"
                type="text"
                value={costForm.note}
                onChange={(e) => setCostForm({ ...costForm, note: e.target.value })}
                className="min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              />
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={mutationPending}
                onClick={() => {
                  clearError();
                  setCostModalIssue(null);
                }}
                className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {vi.common.cancel}
              </button>
              <button
                type="submit"
                disabled={mutationPending}
                className="min-h-11 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {mutationPending ? vi.common.saving : vi.common.save}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
