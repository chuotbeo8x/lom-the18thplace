import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '..');
const root = resolve(src, '..');
const readSrc = (relativePath: string) => readFileSync(resolve(src, relativePath), 'utf8');
const readRoot = (relativePath: string) => readFileSync(resolve(root, relativePath), 'utf8');

describe('Supabase-only backend boundaries', () => {
  it('does not describe Firebase or demo reset in current product copy', () => {
    expect(readSrc('components/views/InventoryView.tsx')).not.toMatch(/Firestore|Firebase/i);
    expect(readSrc('locales/vi.ts')).not.toMatch(/resetDemo|resetConfirm/);
  });
  it('uses Supabase as the only application provider', () => {
    const app = readSrc('App.tsx');
    const pkg = readRoot('package.json');

    expect(app).toContain('<SupabaseAppProvider>');
    expect(app).not.toMatch(/firebase/i);
    expect(app).not.toContain('VITE_DATA_BACKEND');
    expect(pkg).not.toMatch(/"firebase"\s*:/);
  });

  it('keeps the shared AppContext persistence-neutral', () => {
    const context = readSrc('context/AppContext.tsx');
    const runtime = readSrc('context/AppContextRuntime.tsx');

    expect(context).not.toMatch(/firebase/i);
    expect(runtime).not.toMatch(/firebase/i);
    expect(context).toContain("from './AppContextRuntime'");
  });

  it('routes booking lifecycle mutations through trusted RPCs', () => {
    const repository = readSrc('repositories/supabase/SupabaseBookingRepository.ts');

    expect(repository).toContain("rpc('create_booking_with_spaces'");
    expect(repository).toContain("rpc('update_booking_with_spaces'");
    expect(repository).toContain("rpc('set_booking_status'");
    expect(repository).not.toMatch(/from\('bookings'\)\s*\.update\(/s);
    expect(repository).not.toMatch(/from\('space_reservations'\)\s*\.(insert|update|delete)\(/s);
  });

  it('routes canonical stock movement through the trusted RPC', () => {
    const service = readSrc('services/supabaseInventoryService.ts');

    expect(service).toMatch(/rpc(?:WithClientRequestId\(client, |\()'record_stock_movement'/);
    expect(service).not.toMatch(/from\('stock_balances'\)\s*\.(insert|update|upsert|delete)\(/s);
    expect(service).not.toMatch(/from\('stock_movements'\)\s*\.insert\(/s);
  });

  it('routes task lifecycle writes through trusted RPCs', () => {
    const completion = readSrc('services/supabaseTaskService.ts');
    const actions = readSrc('services/supabaseOperationalActions.ts');

    expect(completion).toContain("rpc('complete_task_with_operations'");
    expect(actions).toMatch(/rpc(?:WithClientRequestId\(client, |\()'create_task_with_checklist'/);
    expect(actions).toContain("rpc('update_task_core'");
    expect(actions).toContain("rpc('set_task_checklist_item_completed'");
    expect(actions).not.toMatch(/from\('tasks'\)\s*\.(insert|update|delete)\(/s);
    expect(actions).not.toMatch(/from\('task_checklist_items'\)\s*\.(insert|update|delete)\(/s);
  });

  it('routes maintenance lifecycle writes through trusted RPCs', () => {
    const actions = readSrc('services/supabaseOperationalActions.ts');

    expect(actions).toMatch(/rpc(?:WithClientRequestId\(client, |\()'create_maintenance_issue'/);
    expect(actions).toContain("rpc('set_maintenance_issue_status'");
    expect(actions).not.toMatch(/from\('maintenance_issues'\)\s*\.(insert|update|delete)\(/s);
  });
});
