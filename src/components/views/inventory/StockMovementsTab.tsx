import React from 'react';
import type { InventoryItem, Location, StockLocation, StockMovement, StockMovementType } from '../../../types';
import { vi } from '../../../locales/vi';
import { formatOperationalDateTime } from '../../../services/operationalPresentation';
import { HistoryFooter } from '../../common/HistoryFooter';
import { EmptyState } from '../../common/EmptyState';

interface StockMovementsTabProps {
  stockMovements: StockMovement[];
  inventoryItems: InventoryItem[];
  stockLocations: StockLocation[];
  locations: Location[];
  hasMoreStockMovements: boolean | undefined;
  loadMoreStockMovements: (() => Promise<void>) | undefined;
}

/** Movement ledger with bounded history ("load more"). */
export function StockMovementsTab({ stockMovements, inventoryItems, stockLocations, locations, hasMoreStockMovements, loadMoreStockMovements }: StockMovementsTabProps) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
      <div className="p-4 border-b border-slate-200 flex items-center justify-between">
        <h2 className="font-bold text-slate-900">{vi.inventory.tabs.movements}</h2>
        <span className="text-xs font-mono tabular-nums text-slate-600">{stockMovements.length}{vi.screens.stockMovementsTab.giaoDich}</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
              <th className="py-3.5 px-4">{vi.common.createdAt}</th>
              <th className="py-3.5 px-4">{vi.inventory.fields.name}</th>
              <th className="py-3.5 px-4">{vi.common.type}</th>
              <th className="py-3.5 px-4">{vi.inventory.fields.sourceLocation}</th>
              <th className="py-3.5 px-4">{vi.inventory.fields.destinationLocation}</th>
              <th className="py-3.5 px-4 text-center">{vi.inventory.fields.quantity}</th>
              <th className="py-3.5 px-4">{vi.common.assignee}</th>
              <th className="py-3.5 px-4">{vi.inventory.fields.reason}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {stockMovements.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-4">
                  <EmptyState compact title={vi.inventory.empty.noMovements} />
                </td>
              </tr>
            ) : (
              stockMovements.map((mov) => {
                const item = inventoryItems.find((i) => i.id === mov.inventoryItemId);
                const fromLoc = stockLocations.find((sl) => sl.id === mov.fromStockLocationId);
                const toLoc = stockLocations.find((sl) => sl.id === mov.toStockLocationId);
                const movementLocation = locations.find((l) => l.id === mov.locationId);

                const movementLabels: Record<StockMovementType, { label: string; style: string }> = {
                  stock_in: { label: vi.statuses.stock_in, style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                  stock_out: { label: vi.statuses.stock_out, style: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
                  transfer: { label: vi.statuses.transfer, style: 'bg-purple-50 text-purple-700 border-purple-200' },
                  consumption: { label: vi.statuses.consumption, style: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
                  adjustment_in: { label: vi.statuses.adjustment_in, style: 'bg-teal-50 text-teal-700 border-teal-200' },
                  adjustment_out: { label: vi.statuses.adjustment_out, style: 'bg-amber-50 text-amber-700 border-amber-200' },
                  damaged: { label: vi.statuses.damaged, style: 'bg-rose-50 text-rose-700 border-rose-200' },
                  lost: { label: vi.statuses.lost, style: 'bg-slate-100 text-slate-700 border-slate-300' },
                };

                const meta = movementLabels[mov.type] || { label: mov.type, style: 'bg-slate-100 text-slate-700' };

                return (
                  <tr key={mov.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {formatOperationalDateTime(mov.createdAt, movementLocation?.timezone)}
                    </td>

                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{item?.name || vi.screens.stockMovementsTab.vatTu}</div>
                      <div className="text-xs font-mono text-slate-600">{item?.code}</div>
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.style}`}>
                        {meta.label}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-xs text-slate-600">
                      {fromLoc ? fromLoc.name : '—'}
                    </td>

                    <td className="py-3 px-4 text-xs text-slate-600">
                      {toLoc ? toLoc.name : '—'}
                    </td>

                    <td className="py-3 px-4 text-center font-bold font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {mov.quantity} {mov.unit}
                    </td>

                    <td className="py-3 px-4 text-xs text-slate-700 font-medium whitespace-nowrap">
                      {mov.performedBy}
                    </td>

                    <td
                      title={mov.reason || mov.note || ''}
                      className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate"
                    >
                      {mov.reason || mov.note || '—'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <div className="border-t border-slate-100">
        <HistoryFooter
          note={vi.history.stockMovementNote(stockMovements.length)}
          onLoadMore={hasMoreStockMovements ? loadMoreStockMovements : undefined}
        />
      </div>
    </div>
  );
}
