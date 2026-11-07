import React, { useMemo, useState } from 'react';
import { Building2, Mail, Phone, Search, User, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { vi, getLocalizedStatus } from '../../locales/vi';

/**
 * Read-only operational directory for roles that may legitimately know local
 * coworkers but must not receive Person/access administration controls.
 * The provider payload is already RLS/RPC-minimized; this view never attempts
 * to infer or recover fields that were not delivered by the backend.
 */
export const PeopleDirectoryView: React.FC = () => {
  const { people, locations, currentLocationId } = useApp();
  const [searchQuery, setSearchQuery] = useState('');

  const scopedPeople = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return people.filter((person) => {
      if (currentLocationId && !(person.assignedLocationIds ?? []).includes(currentLocationId)) return false;
      if (!query) return true;
      return [person.name, person.email, person.phone].some(
        (value) => typeof value === 'string' && value.toLowerCase().includes(query)
      );
    });
  }, [people, currentLocationId, searchQuery]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0 font-bold">
            <Users className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">{vi.people.directoryTitle}</h1>
            <p className="mt-0.5 text-xs text-slate-500">
              {vi.people.directorySubtitle} ({scopedPeople.length}{vi.screens.peopleDirectory.nguoi}</p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
          <input
            aria-label={vi.people.searchPlaceholder}
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={vi.people.searchPlaceholder}
            className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {scopedPeople.map((person) => {
          const assignedLocationIds = person.assignedLocationIds ?? [];
          const assignedLocations = locations.filter((location) => assignedLocationIds.includes(location.id));
          return (
            <article key={person.id} className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex min-w-0 items-center gap-3">
                {person.avatar ? (
                  <img src={person.avatar} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-700">
                    <User className="h-4 w-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="break-words text-sm font-bold text-slate-900">{person.name}</h2>
                  {person.roles.length > 0 && (
                    <p className="mt-0.5 break-words text-xs text-slate-500">
                      {person.roles.map((role) => getLocalizedStatus(role)).join(', ')}
                    </p>
                  )}
                </div>
              </div>

              {(person.email || person.phone) && (
                <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  {person.email && (
                    <div className="flex min-w-0 items-start gap-2">
                      <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                      <span className="min-w-0 break-all">{person.email}</span>
                    </div>
                  )}
                  {person.phone && (
                    <div className="flex min-w-0 items-start gap-2">
                      <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                      <span className="min-w-0 break-all">{person.phone}</span>
                    </div>
                  )}
                </div>
              )}

              {assignedLocations.length > 0 && (
                <div className="flex min-w-0 items-start gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <span className="min-w-0 break-words">{assignedLocations.map((location) => location.name).join(', ')}</span>
                </div>
              )}
            </article>
          );
        })}

        {scopedPeople.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 md:col-span-2 lg:col-span-3">
            {vi.empty.noPeople}
          </div>
        )}
      </div>
    </div>
  );
};