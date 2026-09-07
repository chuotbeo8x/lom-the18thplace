import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  SupabaseBookingRepository,
  SupabaseLocationRepository,
  SupabaseSpaceRepository,
  SupabaseTaskRepository,
  SupabaseAssetRepository,
  SupabaseMaintenanceRepository,
} from '../repositories/supabase';

const read = (relativePath: string) => fs.readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');

describe('Supabase repository foundation', () => {
  it('instantiates core repository implementations', () => {
    expect(new SupabaseBookingRepository()).toBeDefined();
    expect(new SupabaseLocationRepository()).toBeDefined();
    expect(new SupabaseSpaceRepository()).toBeDefined();
    expect(new SupabaseTaskRepository()).toBeDefined();
    expect(new SupabaseAssetRepository()).toBeDefined();
    expect(new SupabaseMaintenanceRepository()).toBeDefined();
  });

  it('routes booking mutations through trusted RPCs', () => {
    const source = read('src/repositories/supabase/SupabaseBookingRepository.ts');
    expect(source).toContain("rpc('create_booking_with_spaces'");
    expect(source).toContain("rpc('update_booking_with_spaces'");
    expect(source).toContain("rpc('set_booking_status'");
    expect(source).not.toContain("from('bookings').insert");
    expect(source).not.toContain("from('bookings').update");
    expect(source).not.toContain("from('space_reservations').insert");
    expect(source).not.toContain('spaceLocks');
    expect(source).not.toContain('runTransaction');
  });

  it('keeps browser Supabase config publishable-only', () => {
    const source = read('src/lib/supabase.ts');
    expect(source).toContain('VITE_SUPABASE_PUBLISHABLE_KEY');
    expect(source).not.toContain('service_role');
    expect(source).not.toContain('SUPABASE_SECRET');
  });

  it('routes inventory mutations through the trusted stock movement RPC', () => {
    const source = read('src/services/supabaseInventoryService.ts');
    expect(source).toContain("rpc('record_stock_movement'");
    expect(source).not.toContain("from('stock_balances').update");
    expect(source).not.toContain("from('stock_movements').insert");
  });

  it('routes maintenance blocking and release through trusted RPCs', () => {
    const source = read('src/repositories/supabase/SupabaseMaintenanceRepository.ts');
    expect(source).toContain("rpc('create_maintenance_issue'");
    expect(source).toContain("rpc('set_maintenance_issue_status'");
  });

  it('routes task completion and housekeeping readiness through one trusted RPC', () => {
    const source = read('src/repositories/supabase/SupabaseTaskRepository.ts');
    expect(source).toContain("rpc('complete_task_with_operations'");
  });

  it('routes activity creation through a trusted append-only RPC', () => {
    const source = read('src/repositories/supabase/SupabaseActivityRepository.ts');
    expect(source).toContain("rpc('log_activity'");
    expect(source).not.toContain("from('activity_logs').insert");
  });

  it('persists people access through trusted membership lifecycle RPCs', () => {
    const personSource = read('src/repositories/supabase/SupabasePersonRepository.ts');
    const authSource = read('src/services/supabaseAuthService.ts');
    const runtimeSource = read('src/components/auth/RuntimeGate.tsx');
    expect(personSource).toContain("rpc('set_person_access'");
    expect(authSource).toContain("rpc('claim_membership_invitation'");
    expect(authSource).toContain("rpc('can_bootstrap_organization'");
    expect(runtimeSource).toContain('claimMembershipInvitation');
    expect(runtimeSource).toContain('bootstrapAllowed');
  });

  it('frontend location authorization fails closed like RLS', () => {
    const source = read('src/services/permissionService.ts');
    expect(source).toContain('!person.assignedLocationIds.includes(targetLocationId)');
    expect(source).not.toContain('person.assignedLocationIds.length > 0');
    expect(source).not.toContain('person.capabilities.forEach');
  });

  it('runtime context no longer depends on Firestore seeding or Firebase repositories', () => {
    const source = read('src/context/SupabaseAppContext.tsx');
    expect(source).not.toContain('seedFirestoreData');
    expect(source).not.toContain('Firebase');
    expect(source).not.toContain('INITIAL_');
    expect(source).not.toContain('generateOperationalTasksForBooking');
    expect(source).not.toContain('resetToDemoData');
    expect(source).not.toContain('setCurrentUserId');
  });

  it('does not expose demo persona switching or demo reset in the application shell', () => {
    const source = read('src/components/layout/AppShell.tsx');
    expect(source).not.toContain('setCurrentUserId');
    expect(source).not.toContain('resetToDemoData');
    expect(source).not.toContain('Persona Switcher');
    expect(source).toContain('supabaseAuthService.signOut');
  });

  it('keeps the full remote Supabase migration history under version control', () => {
    const migrationDir = path.resolve(process.cwd(), 'supabase/migrations');
    const migrations = fs.readdirSync(migrationDir).filter((name) => name.endsWith('.sql')).sort();
    expect(migrations).toEqual([
      '20260907075012_lom_core_data_model_v1.sql',
      '20260907075022_harden_rls_auto_enable_function.sql',
      '20260907075032_add_core_foreign_key_indexes.sql',
      '20260907081747_lom_trusted_mutations_v1.sql',
      '20260907081757_lom_trusted_mutations_security_invoker.sql',
      '20260907082401_lom_update_booking_with_spaces_v1.sql',
      '20260907082716_lom_auth_bootstrap_and_core_crud_v1.sql',
      '20260907083810_lom_operational_crud_policies_v1.sql',
      '20260907090236_lock_canonical_booking_inventory_mutations.sql',
      '20260907093918_lom_operational_lifecycle_integrity_v1.sql',
      '20260907094037_lom_task_completion_integrity_v1.sql',
      '20260907094233_lom_people_insert_policy_consolidation.sql',
      '20260907094658_lom_activity_trust_boundary_v1.sql',
      '20260907094829_lom_membership_invitation_lifecycle_v1.sql',
      '20260907094841_lom_bootstrap_availability_v1.sql',
      '20260907095201_lom_membership_invitation_fk_indexes.sql',
    ]);

    const hardening = read('supabase/migrations/20260907090236_lock_canonical_booking_inventory_mutations.sql');
    expect(hardening).toContain('revoke all on public.bookings from authenticated');
    expect(hardening).toContain('revoke all on public.stock_balances from authenticated');

    const lifecycle = read('supabase/migrations/20260907093918_lom_operational_lifecycle_integrity_v1.sql');
    expect(lifecycle).toContain('tasks_booking_system_key_uidx');
    expect(lifecycle).toContain('create_maintenance_issue');
    expect(lifecycle).toContain('set_booking_status_with_operations');

    const completion = read('supabase/migrations/20260907094037_lom_task_completion_integrity_v1.sql');
    expect(completion).toContain('complete_task_with_operations');

    const peoplePolicy = read('supabase/migrations/20260907094233_lom_people_insert_policy_consolidation.sql');
    expect(peoplePolicy).toContain('drop policy if exists people_bootstrap_insert');

    const activity = read('supabase/migrations/20260907094658_lom_activity_trust_boundary_v1.sql');
    expect(activity).toContain('revoke insert on public.activity_logs from authenticated');

    const invitations = read('supabase/migrations/20260907094829_lom_membership_invitation_lifecycle_v1.sql');
    expect(invitations).toContain('only owner can grant owner/admin roles');
    expect(invitations).toContain('claim_membership_invitation');
  });
});
