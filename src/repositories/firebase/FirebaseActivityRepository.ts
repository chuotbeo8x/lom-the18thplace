import {
  collection,
  doc,
  getDocs,
  setDoc,
  query,
  where,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { ActivityLog } from '../../types';
import { IActivityRepository } from '../types';

export class FirebaseActivityRepository implements IActivityRepository {
  private collectionName = 'activities';

  async getAll(orgId: string): Promise<ActivityLog[]> {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as ActivityLog);
  }

  async getByLocation(locationId: string): Promise<ActivityLog[]> {
    const q = query(collection(db, this.collectionName), where('locationId', '==', locationId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as ActivityLog);
  }

  async create(log: ActivityLog): Promise<void> {
    const docRef = doc(db, this.collectionName, log.id);
    await setDoc(docRef, log, { merge: true });
  }

  async saveAll(logs: ActivityLog[]): Promise<void> {
    const batch = writeBatch(db);
    logs.forEach((l) => {
      const ref = doc(db, this.collectionName, l.id);
      batch.set(ref, l, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (logs: ActivityLog[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(q, (snap) => {
      const logs = snap.docs.map((doc) => doc.data() as ActivityLog);
      // Sort newest first
      logs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(logs);
    }, (error) => {
      console.warn('Activities subscription error:', error);
    });
  }
}
