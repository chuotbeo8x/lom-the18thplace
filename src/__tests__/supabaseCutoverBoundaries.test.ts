import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '..');
const read = (relativePath: string) => readFileSync(resolve(src, relativePath), 'utf8');

describe('Supabase cutover boundaries', () => {
  it('keeps the shared AppContext backend-neutral', () => {
    const context = read('context/AppContext.tsx');
    const runtime = read('context/AppContextRuntime.tsx');

    expect(context).not.toMatch(/firebase/i);
    expect(runtime).not.toMatch(/firebase/i);
    expect(context).toContain("from './AppContextRuntime'");
  });

  it('lazy-loads the legacy Firebase backend instead of statically importing it', () => {
    const app = read('App.tsx');

    expect(app).toContain('lazy(() =>');
    expect(app).toContain("import('./context/FirebaseBackendProvider')");
    expect(app).not.toMatch(/import\s+\{[^}]*FirebaseBackendProvider[^}]*\}\s+from/);
  });

  it('routes booking lifecycle mutations through trusted RPCs', () => {
    const repository = read('repositories/supabase/SupabaseBookingRepository.ts');

    expect(repository).toContain("rpc('create_booking_with_spaces'");
    expect(repository).toContain("rpc('update_booking_with_spaces'");
    expect(repository).toContain("rpc('set_booking_status'");
    expect(repository).not.toMatch(/from\('bookings'\)\s*\.update\(/s);
    expect(repository).not.toMatch(/from\('space_reservations'\)\s*\.(insert|update|delete)\(/s);
  });

  it('routes canonical stock movement through the trusted RPC', () => {
    const service = read('services/supabaseInventoryService.ts');

    expect(service).toContain("rpc('record_stock_movement'");
    expect(service).not.toMatch(/from\('stock_balances'\)\s*\.(insert|update|upsert|delete)\(/s);
    expect(service).not.toMatch(/from\('stock_movements'\)\s*\.insert\(/s);
  });

  it('routes task completion and task writes through trusted RPCs', () => {
    const completion = read('services/supabaseTaskService.ts');
    const actions = read('services/supabaseOperationalActions.ts');

    expect(completion).toContain("rpc('complete_task_with_operations'");
    expect(actions).toContain("rpc('create_task_with_checklist'");
    expect(actions).toContain("rpc('update_task_core'");
    expect(actions).toContain("rpc('set_task_checklist_item_completed'");
    expect(actions).not.toMatch(/from\('tasks'\)\s*\.(insert|update|delete)\(/s);
    expect(actions).not.toMatch(/from\('task_checklist_items'\)\s*\.(insert|update|delete)\(/s);
  });

  it('routes maintenance lifecycle writes through trusted RPCs', () => {
    const actions = read('services/supabaseOperationalActions.ts');

    expect(actions).toContain("rpc('create_maintenance_issue'");
    expect(actions).toContain("rpc('set_maintenance_issue_status'");
    expect(actions).not.toMatch(/from\('maintenance_issues'\)\s*\.(insert|update|delete)\(/s);
  });
});
