import { vi } from '../../../locales/vi';
import React from 'react';
import type { InventoryItem, Location, LocationInventorySetting, Person } from '../../../types';
import type { MinimumStockDrafts, Setter } from './types';
import { canConfigureInventoryAtLocation } from '../../../services/permissionService';
import { EmptyState } from '../../common/EmptyState';

interface MinimumStockSettingsTabProps {
  activeInventoryItems: InventoryItem[];
  activeLocationsList: Location[];
  locationInventorySettings: LocationInventorySetting[];
  minimumStockDrafts: MinimumStockDrafts;
  setMinimumStockDrafts: Setter<MinimumStockDrafts>;
  mutationPending: boolean;
  savedSettingKey?: string | null;
  currentUser: Person;
  commitMinimumStockDraft: (key: string, locationId: string, inventoryItemId: string, canonicalValue: number) => void;
}

/** Per-location minimum stock (par level) editor; edits are drafts committed on blur. */
export function MinimumStockSettingsTab({ activeInventoryItems, activeLocationsList, locationInventorySettings, minimumStockDrafts, setMinimumStockDrafts, mutationPending, savedSettingKey = null, currentUser, commitMinimumStockDraft }: MinimumStockSettingsTabProps) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 sm:p-6 space-y-4">
      <div>
        <h2 className="font-bold text-slate-900 text-lg">{vi.screens.minimumStockSettingsTab.dinhMucTonKhoToi}</h2>
        <p className="text-sm text-slate-600">{vi.screens.minimumStockSettingsTab.thietLapNguongCanhBao}</p>
      </div>

      {activeInventoryItems.length === 0 ? (
        <EmptyState compact title={vi.screens.minimumStockSettingsTab.chuaCoVatTuDinhMuc} />
      ) : (
        <div className="grid grid-cols-1 2xl:grid-cols-2 gap-3">
          {activeInventoryItems.map((item) => {
            return (
              <div key={item.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="min-w-0">
                  <span className="text-xs font-mono text-slate-600">{item.code}</span>
                  <h3 className="font-bold text-slate-900 text-sm break-words">{item.name}</h3>
                  <p className="text-xs tabular-nums text-slate-600 mt-0.5">{vi.screens.minimumStockSettingsTab.macDinhHeThong}{item.minimumStock} {item.baseUnit}</p>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  {activeLocationsList.map((loc) => {
                    const setting = locationInventorySettings.find(
                      (s) => s.locationId === loc.id && s.inventoryItemId === item.id
                    );
                    const minVal = setting?.minimumStock ?? item.minimumStock;
                    const draftKey = `${loc.id}:${item.id}`;
                    const draft = minimumStockDrafts[draftKey];
                    const isJustSaved = savedSettingKey === draftKey;

                    return (
                      <div key={loc.id} className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200">
                        <span title={loc.name} className="text-xs font-semibold text-slate-700">{loc.code}:</span>
                        <input
                          type="number"
                          min="0"
                          aria-label={`${item.name} — ${loc.name} (${item.baseUnit})`}
                          disabled={mutationPending || !canConfigureInventoryAtLocation(currentUser, loc.id)}
                          value={draft?.value ?? minVal}
                          onChange={(e) => {
                            const value = e.target.value;
                            setMinimumStockDrafts((previous) => ({
                              ...previous,
                              [draftKey]: {
                                value,
                                base: previous[draftKey]?.base ?? minVal,
                              },
                            }));
                          }}
                          onBlur={() => commitMinimumStockDraft(draftKey, loc.id, item.id, minVal)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') e.currentTarget.blur();
                          }}
                          className="w-18 min-h-11 lg:min-h-9 px-2 py-1 text-center font-mono tabular-nums text-base sm:text-xs font-bold border border-slate-300 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:border-indigo-600"
                        />
                        <span className="text-xs text-slate-600">{item.baseUnit}</span>
                        {isJustSaved && (
                          <span className="text-xs font-semibold text-emerald-700">{vi.screens.minimumStockSettingsTab.daLuuDinhMucNgan}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
