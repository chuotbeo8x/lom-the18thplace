import { doc, getDoc, writeBatch } from 'firebase/firestore';
import { db, ensureAuthUser } from '../lib/firebase';
import {
  INITIAL_ORG,
  INITIAL_LOCATIONS,
  INITIAL_SPACES,
  INITIAL_PEOPLE,
  INITIAL_BOOKINGS,
  INITIAL_TASKS,
  INITIAL_ASSETS,
  INITIAL_MAINTENANCE_ISSUES,
  INITIAL_ACTIVITY_LOGS,
  INITIAL_MEMBERSHIPS,
  INITIAL_INVENTORY_CATEGORIES,
  INITIAL_INVENTORY_ITEMS,
  INITIAL_STOCK_LOCATIONS,
  INITIAL_LOCATION_INVENTORY_SETTINGS,
  INITIAL_STOCK_BALANCES,
  INITIAL_STOCK_MOVEMENTS,
} from '../data/seedData';
import { SpaceLock, SpaceReservationInterval } from '../types';

/**
 * Seeds Firestore with deterministic UAT data if empty or when reset is requested.
 */
export async function seedFirestoreData(force = false): Promise<void> {
  try {
    await ensureAuthUser();

    const orgDocRef = doc(db, 'organizations', 'org-nexus');
    let exists = false;
    try {
      const orgSnap = await getDoc(orgDocRef);
      exists = orgSnap.exists();
    } catch {
      exists = false;
    }

    if (exists && !force) {
      console.log('Firestore already contains operational data. Skipping automatic seed.');
      return;
    }

    console.log('Seeding UAT demo data into Cloud Firestore...');

    const batch = writeBatch(db);

    // Organization
    batch.set(orgDocRef, INITIAL_ORG, { merge: true });

    // Locations
    INITIAL_LOCATIONS.forEach((loc) => {
      const ref = doc(db, 'locations', loc.id);
      batch.set(ref, loc, { merge: true });
    });

    // Spaces
    INITIAL_SPACES.forEach((sp) => {
      const ref = doc(db, 'spaces', sp.id);
      batch.set(ref, sp, { merge: true });
    });

    // Memberships
    INITIAL_MEMBERSHIPS.forEach((m) => {
      const ref = doc(db, 'organizationMemberships', m.id);
      batch.set(ref, m, { merge: true });
    });

    // People
    INITIAL_PEOPLE.forEach((p) => {
      const ref = doc(db, 'people', p.id);
      batch.set(ref, p, { merge: true });
    });

    // Bookings
    INITIAL_BOOKINGS.forEach((b) => {
      const ref = doc(db, 'bookings', b.id);
      batch.set(ref, b, { merge: true });
    });

    // Space Locks initialized from initial bookings
    INITIAL_SPACES.forEach((sp) => {
      const spaceBookings = INITIAL_BOOKINGS.filter(
        (b) => b.spaceIds.includes(sp.id) && b.bookingStatus !== 'cancelled'
      );
      const intervals: SpaceReservationInterval[] = spaceBookings.map((b) => ({
        bookingId: b.id,
        startDateTime: b.startDateTime,
        endDateTime: b.endDateTime,
        status: b.bookingStatus,
      }));

      const lockData: SpaceLock = {
        spaceId: sp.id,
        organizationId: sp.organizationId,
        locationId: sp.locationId,
        intervals,
        updatedAt: new Date().toISOString(),
      };

      const lockRef = doc(db, 'spaceLocks', sp.id);
      batch.set(lockRef, lockData, { merge: true });
    });

    // Tasks
    INITIAL_TASKS.forEach((t) => {
      const ref = doc(db, 'tasks', t.id);
      batch.set(ref, t, { merge: true });
    });

    // Assets
    INITIAL_ASSETS.forEach((a) => {
      const ref = doc(db, 'assets', a.id);
      batch.set(ref, a, { merge: true });
    });

    // Maintenance Issues
    INITIAL_MAINTENANCE_ISSUES.forEach((i) => {
      const ref = doc(db, 'maintenanceIssues', i.id);
      batch.set(ref, i, { merge: true });
    });

    // Activity Logs
    INITIAL_ACTIVITY_LOGS.forEach((act) => {
      const ref = doc(db, 'activities', act.id);
      batch.set(ref, act, { merge: true });
    });

    // Inventory Categories
    INITIAL_INVENTORY_CATEGORIES.forEach((cat) => {
      const ref = doc(db, 'inventoryCategories', cat.id);
      batch.set(ref, cat, { merge: true });
    });

    // Inventory Items
    INITIAL_INVENTORY_ITEMS.forEach((item) => {
      const ref = doc(db, 'inventoryItems', item.id);
      batch.set(ref, item, { merge: true });
    });

    // Stock Locations
    INITIAL_STOCK_LOCATIONS.forEach((sl) => {
      const ref = doc(db, 'stockLocations', sl.id);
      batch.set(ref, sl, { merge: true });
    });

    // Location Inventory Settings
    INITIAL_LOCATION_INVENTORY_SETTINGS.forEach((lis) => {
      const ref = doc(db, 'locationInventorySettings', lis.id);
      batch.set(ref, lis, { merge: true });
    });

    // Stock Balances
    INITIAL_STOCK_BALANCES.forEach((sb) => {
      const ref = doc(db, 'stockBalances', sb.id);
      batch.set(ref, sb, { merge: true });
    });

    // Stock Movements
    INITIAL_STOCK_MOVEMENTS.forEach((sm) => {
      const ref = doc(db, 'stockMovements', sm.id);
      batch.set(ref, sm, { merge: true });
    });

    await batch.commit();
    console.log('Cloud Firestore UAT seed completed successfully.');
  } catch (err) {
    console.error('Failed to seed Cloud Firestore data:', err);
  }
}
