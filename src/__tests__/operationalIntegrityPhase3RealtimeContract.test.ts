import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { REALTIME_TABLES, refreshScopeForTable } from '../services/dataSlices';

describe('Operational Integrity Phase 3 - Realtime convergence contract', () => {
  it('refreshes the provider for every canonical table mutated by terminal Booking convergence', () => {
    const expected: Record<string, string> = {
      bookings: 'bookings',
      space_reservations: 'bookings',
      spaces: 'spaces',
      tasks: 'tasks',
    };
    for (const [table, slice] of Object.entries(expected)) {
      expect(REALTIME_TABLES).toContain(table);
      const scope = refreshScopeForTable(table);
      expect(scope === 'all' || scope.includes(slice as never)).toBe(true);
    }

    const source = readFileSync(resolve('src/context/SupabaseAppProvider.tsx'), 'utf8');
    expect(source).toContain('for (const table of REALTIME_TABLES)');
    expect(source).toContain("channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => scheduleRefresh(table))");
  });
});
