import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  query,
  where,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { OrganizationMembership } from '../../types';
import { IOrganizationMembershipRepository } from '../types';

export class FirebaseOrganizationMembershipRepository implements IOrganizationMembershipRepository {
  private collectionName = 'organizationMemberships';

  async getByUserIdAndOrgId(userId: string, orgId: string): Promise<OrganizationMembership | null> {
    const docRef = doc(db, this.collectionName, `${userId}_${orgId}`);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return snap.data() as OrganizationMembership;
    }
    // Fallback: check doc with id = userId
    const fallbackRef = doc(db, this.collectionName, userId);
    const fallbackSnap = await getDoc(fallbackRef);
    return fallbackSnap.exists() ? (fallbackSnap.data() as OrganizationMembership) : null;
  }

  async getByUserId(userId: string): Promise<OrganizationMembership[]> {
    const q = query(collection(db, this.collectionName), where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as OrganizationMembership);
  }

  async save(membership: OrganizationMembership): Promise<void> {
    const docRef = doc(db, this.collectionName, membership.id);
    await setDoc(docRef, membership, { merge: true });
  }

  async saveAll(memberships: OrganizationMembership[]): Promise<void> {
    const batch = writeBatch(db);
    memberships.forEach((m) => {
      const ref = doc(db, this.collectionName, m.id);
      batch.set(ref, m, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (memberships: OrganizationMembership[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(q, (snap) => {
      const memberships = snap.docs.map((doc) => doc.data() as OrganizationMembership);
      onData(memberships);
    }, (error) => {
      console.warn('Organization Memberships subscription error:', error);
    });
  }
}
