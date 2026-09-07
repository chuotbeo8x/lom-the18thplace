import { doc, setDoc } from 'firebase/firestore';
import { db, ensureAuthUser } from '../lib/firebase';
import { INITIAL_MEMBERSHIPS, INITIAL_PEOPLE } from '../data/seedData';
import { OrganizationMembership } from '../types';

/**
 * Maps current UAT persona to Firebase Auth user session & syncs active membership document.
 */
export async function syncAuthPersonaMembership(personId: string, orgId: string = 'org-nexus'): Promise<void> {
  const firebaseUser = await ensureAuthUser();
  if (!firebaseUser) return;

  const personaPerson = INITIAL_PEOPLE.find((p) => p.id === personId);
  const personaMembership = INITIAL_MEMBERSHIPS.find((m) => m.personId === personId);

  const roles = personaMembership?.roles || personaPerson?.roles || ['reception'];
  const assignedLocationIds = personaMembership?.assignedLocationIds || personaPerson?.assignedLocationIds || ['loc-saigon'];

  const membershipDoc: OrganizationMembership = {
    id: `${firebaseUser.uid}_${orgId}`,
    userId: firebaseUser.uid,
    organizationId: orgId,
    personId,
    roles,
    assignedLocationIds,
    status: 'active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'organizationMemberships', `${firebaseUser.uid}_${orgId}`), membershipDoc, { merge: true });
    await setDoc(doc(db, 'organizationMemberships', firebaseUser.uid), membershipDoc, { merge: true });
  } catch (err) {
    console.warn('Failed to sync UAT Auth Persona membership:', err);
  }
}
