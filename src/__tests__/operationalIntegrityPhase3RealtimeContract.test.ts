import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Operational Integrity Phase 3 - Realtime convergence contract', () => {
  it('refreshes the provider for every canonical table mutated by terminal Booking convergence', () => {
    const source = readFileSync(resolve('src/context/SupabaseAppProvider.tsx'), 'utf8');
    for (const table of ['bookings', 'space_reservations', 'spaces', 'tasks']) {
      expect(source).toContain(`'${table}'`);
    }
    expect(source).toContain("channel.on('postgres_changes', { event: '*', schema: 'public', table }, scheduleRefresh)");
  });
});
