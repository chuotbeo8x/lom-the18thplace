import React from 'react';
import { AlertTriangle, Boxes, CheckCircle2, TrendingDown } from 'lucide-react';
import type { InventoryCategory } from '../../../types';
import type { InventoryMetricsSummary } from './types';
import { vi } from '../../../locales/vi';

interface InventoryMetricsProps {
  metrics: InventoryMetricsSummary;
  activeInventoryCategories: InventoryCategory[];
}

/** Stock health summary cards. */
export function InventoryMetrics({ metrics, activeInventoryCategories }: InventoryMetricsProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs flex items-center justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">{vi.screens.inventoryMetrics.tongMatHangTieuHao}</span>
          <div className="text-2xl font-bold tabular-nums text-slate-900 mt-1">{metrics.total}</div>
          <div className="text-xs tabular-nums text-slate-600 mt-0.5">{activeInventoryCategories.length}{vi.screens.inventoryMetrics.danhMucQuanLy}</div>
        </div>
        <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center">
          <Boxes aria-hidden="true" className="w-5 h-5" />
        </div>
      </div>

      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs flex items-center justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            {vi.inventory.levels.optimal}
          </span>
          <div className="text-2xl font-bold tabular-nums text-emerald-700 mt-1">{metrics.healthy}</div>
          <div className="text-xs text-emerald-700 mt-0.5">{vi.screens.inventoryMetrics.trenDinhMucToiThieu}</div>
        </div>
        <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
          <CheckCircle2 aria-hidden="true" className="w-5 h-5" />
        </div>
      </div>

      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs flex items-center justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-amber-700">
            {vi.inventory.levels.low}
          </span>
          <div className="text-2xl font-bold tabular-nums text-amber-700 mt-1">{metrics.lowStock}</div>
          <div className="text-xs text-amber-700 mt-0.5">{vi.screens.inventoryMetrics.canBoSungKhoSom}</div>
        </div>
        <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
          <TrendingDown aria-hidden="true" className="w-5 h-5" />
        </div>
      </div>

      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs flex items-center justify-between">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-rose-700">
            {vi.inventory.levels.out_of_stock}
          </span>
          <div className="text-2xl font-bold tabular-nums text-rose-700 mt-1">{metrics.outOfStock}</div>
          <div className="text-xs text-rose-700 mt-0.5">{vi.screens.inventoryMetrics.khanCapCanNhapHang}</div>
        </div>
        <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center">
          <AlertTriangle aria-hidden="true" className="w-5 h-5" />
        </div>
      </div>
    </div>
  );
}
