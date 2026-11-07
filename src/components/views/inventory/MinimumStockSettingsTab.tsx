import { vi } from '../../../locales/vi';
import React from 'react';
import type { InventoryItem, Location, LocationInventorySetting, Person } from '../../../types';
import type { MinimumStockDrafts, Setter } from './types';
import { canConfigureInventoryAtLocation } from '../../../services/permissionService';

interface MinimumStockSettingsTabProps {
  activeInventoryItems: InventoryItem[];
  activeLocationsList: Location[];
  locationInventorySettings: LocationInventorySetting[];
  minimumStockDrafts: MinimumStockDrafts;
  setMinimumStockDrafts: Setter<MinimumStockDrafts>;
  mutationPending: boolean;
  currentUser: Person;
  commitMinimumStockDraft: (key: string, locationId: string, inventoryItemId: string, canonicalValue: number) => void;
}

/** Per-location minimum stock (par level) editor; edits are drafts committed on blur. */
export function MinimumStockSettingsTab({ activeInventoryItems, activeLocationsList, locationInventorySettings, minimumStockDrafts, setMinimumStockDrafts, mutationPending, currentUser, commitMinimumStockDraft }: MinimumStockSettingsTabProps) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-6 space-y-4">
      <div>
        <h2 className="font-bold text-slate-900 text-lg">{vi.screens.minimumStockSettingsTab.dinhMucTonKhoToi}</h2>
        <p className="text-sm text-slate-500">{vi.screens.minimumStockSettingsTab.thietLapNguongCanhBao}</p>
      </div>

      <div className="space-y-3">
        {activeInventoryItems.map((item) => {
          return (
            <div key={item.id} className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <span className="text-xs font-mono text-slate-500">{item.code}</span>
                <h3 className="font-bold text-slate-900 text-sm">{item.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{vi.screens.minimumStockSettingsTab.macDinhHeThong}{item.minimumStock} {item.baseUnit}</p>
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                {activeLocationsList.map((loc) => {
                  const setting = locationInventorySettings.find(
                    (s) => s.locationId === loc.id && s.inventoryItemId === item.id
                  );
                  const minVal = setting?.minimumStock ?? item.minimumStock;
                  const draftKey = `${loc.id}:${item.id}`;
                  const draft = minimumStockDrafts[draftKey];

                  return (
                    <div key={loc.id} className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200">
                      <span className="text-xs font-medium text-slate-600">{loc.name.split(' ')[0]}:</span>
                      <input
                        type="number"
                        min="0"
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
                        className="w-16 px-2 py-0.5 text-center font-mono text-xs font-bold border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                      <span className="text-xs text-slate-500">{item.baseUnit}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
