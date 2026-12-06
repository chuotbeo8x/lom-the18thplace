import React from 'react';
import { Search, SlidersHorizontal, Layers } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useMutation } from '../../hooks/useMutation';
import { Badge } from '../common/Badge';
import { EmptyState } from '../common/EmptyState';
import { Notice, type NoticeMessage } from '../common/Notice';
import { SearchableSelect } from '../common/SearchableSelect';
import { getLocalizedStatus, vi } from '../../locales/vi';
import { sanitizeImageUrl } from '../../services/imageUrl';
import { canSetSpaceHousekeepingStatus } from '../../services/permissionService';
import { effectiveHousekeepingStatus, getPendingBookingTurnoverForSpace } from '../../services/bookingTurnoverPresentation';
import type { SpaceHousekeepingStatus } from '../../types';

/**
 * Operational Space presentation for roles that may need room/area context but
 * do not own structural Space administration. Housekeeping can change only the
 * housekeeping dimension; occupancy remains Booking-owned and operational
 * status remains manager-owned.
 */
export const OperationalSpacesView: React.FC = () => {
  const { currentUser, spaces, bookings, tasks, locations, currentLocationId, updateSpaceStatuses, closedTasksSince } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();
  const [searchQuery, setSearchQuery] = React.useState('');
  const [notice, setNotice] = React.useState<NoticeMessage | null>(null);

  const scopeSpaces = currentLocationId
    ? spaces.filter((space) => space.locationId === currentLocationId)
    : spaces;
  const query = searchQuery.trim().toLowerCase();
  const filteredSpaces = scopeSpaces.filter((space) =>
    !query || space.name.toLowerCase().includes(query) || space.code.toLowerCase().includes(query)
  );

  const updateHousekeeping = (spaceId: string, status: SpaceHousekeepingStatus) =>
    void (async () => {
      let submitted = false;
      const ok = await runMutation(async () => {
        const space = spaces.find((candidate) => candidate.id === spaceId);
        if (!space || !canSetSpaceHousekeepingStatus(currentUser, space.locationId)) return;
        await updateSpaceStatuses(space.id, undefined, undefined, status);
        submitted = true;
      });
      if (ok && submitted) setNotice({ tone: 'success', text: vi.messages.saveSuccess });
    })();

  return (
    <div className="space-y-6 pb-12">
      {mutationError && <p role="alert" className="break-words text-sm text-rose-700">{mutationError}</p>}
      <Notice notice={notice} onDismiss={() => setNotice(null)} />

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
            <Layers aria-hidden="true" className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">{vi.spaces.title}</h1>
            <p className="mt-0.5 text-xs tabular-nums text-slate-600">
              {vi.spaces.operationalSubtitle} ({filteredSpaces.length} {vi.spaces.spacesCountUnit})
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="relative w-full sm:w-80">
          <Search aria-hidden="true" className="absolute left-3 top-3.5 h-4 w-4 text-slate-600" />
          <input
            aria-label={vi.spaces.searchPlaceholder}
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={vi.spaces.searchPlaceholder}
            className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {filteredSpaces.map((space) => {
          const location = locations.find((candidate) => candidate.id === space.locationId);
          const mayUpdateHousekeeping = canSetSpaceHousekeepingStatus(currentUser, space.locationId);
          const pendingTurnover = getPendingBookingTurnoverForSpace(space.id, bookings, tasks, closedTasksSince);
          const housekeeping = effectiveHousekeepingStatus(space.housekeepingStatus, pendingTurnover);
          return (
            <article key={space.id} className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
              {/* Only rooms with a photo get the image strip; an empty grey block wasted ~120px per card on phones. */}
              {sanitizeImageUrl(space.images[0]) && (
                <div className="h-24 bg-slate-100 sm:h-32">
                  <img src={sanitizeImageUrl(space.images[0])} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                </div>
              )}

              <div className="space-y-3 p-3 sm:p-4">
                <div>
                  <h2 className="flex flex-wrap items-baseline gap-x-2 break-words text-sm font-bold text-slate-900">
                    {space.name}
                    <span className="font-mono text-xs font-medium text-slate-500">{space.code}</span>
                  </h2>
                  <p className="mt-0.5 break-words text-xs text-slate-500">
                    {location?.name} {space.floorZone ? `• ${space.floorZone}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <Badge status={space.operationalStatus} label={vi.screens.operationalSpaces.vanHanh(getLocalizedStatus(space.operationalStatus))} size="sm" />
                  <Badge status={space.occupancyStatus} label={vi.screens.operationalSpaces.hienTrang(getLocalizedStatus(space.occupancyStatus))} size="sm" />
                  {/* While the post-checkout cleaning task is open the room is not ready, whatever the stored flag says. */}
                  <Badge status={housekeeping.status} label={vi.screens.operationalSpaces.veSinh(housekeeping.awaitingTurnover ? vi.spaces.awaitingTurnover : getLocalizedStatus(housekeeping.status))} size="sm" />
                </div>

                {pendingTurnover && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
                    {vi.spaces.turnoverNotice}
                  </p>
                )}

                {mayUpdateHousekeeping && (
                  <div className="border-t border-slate-100 pt-3">
                    <label htmlFor={`housekeeping-status-${space.id}`} className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                      <SlidersHorizontal className="h-3.5 w-3.5" /> {vi.spaces.housekeepingStatus}
                    </label>
                    <SearchableSelect
                      id={`housekeeping-status-${space.id}`}
                      disabled={mutationPending}
                      value={housekeeping.status}
                      onChange={(nextStatus) => void updateHousekeeping(space.id, nextStatus as SpaceHousekeepingStatus)}
                      options={[
                        { value: 'clean', label: vi.statuses.clean, disabled: Boolean(pendingTurnover) },
                        { value: 'dirty', label: vi.statuses.dirty },
                        { value: 'inspecting', label: vi.statuses.inspecting },
                      ]}
                      className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 disabled:opacity-60 sm:text-xs"
                    />
                  </div>
                )}
              </div>
            </article>
          );
        })}

        {filteredSpaces.length === 0 && (
          <div className="md:col-span-2 lg:col-span-3 2xl:col-span-4">
            <EmptyState
              title={vi.empty.noSpaces}
              isFiltered={scopeSpaces.length > 0 && Boolean(query)}
              onClearFilters={() => setSearchQuery('')}
            />
          </div>
        )}
      </div>
    </div>
  );
};